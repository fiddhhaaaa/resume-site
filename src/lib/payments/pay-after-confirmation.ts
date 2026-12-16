
import "server-only";

import { db } from "@/lib/db";

import {
  resolveOrderPaymentMode,
  matchesStripeSessionMode,
  type PaymentMode,
} from "@/lib/payments/payment-mode";

import {
  convertPaidReport,
} from "@/lib/payments/report-conversion";

import {
  isRazorpaySandboxEnabled,
  isRazorpayLiveEnabled,
} from "@/lib/payments/razorpay";

import {
  isStripeSandboxEnabled,
  isStripeLiveEnabled,
  isStripePaymentIntentId,
} from "@/lib/payments/stripe";

type PayAfterConfirmation = {
  orderId: string;
  provider: "razorpay" | "stripe";
  providerOrderId: string;
  providerRef: string;
  amount: number;
  paymentMode?: PaymentMode;
};

type ConfirmedRow = {
  id: string;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RAZORPAY_ORDER_RE =
  /^order_[A-Za-z0-9]{1,64}$/;

const RAZORPAY_PAYMENT_RE =
  /^pay_[A-Za-z0-9]{1,64}$/;

function assertProviderAvailable(
  provider: PayAfterConfirmation["provider"],
  mode: PaymentMode
): void {
  if (
    provider === "razorpay" &&
    (
      mode === "test"
        ? isRazorpaySandboxEnabled()
        : isRazorpayLiveEnabled()
    )
  ) {
    return;
  }

  if (
    provider === "stripe" &&
    (
      mode === "test"
        ? isStripeSandboxEnabled()
        : isStripeLiveEnabled()
    )
  ) {
    return;
  }

  throw new Error(
    "Payment confirmation is unavailable."
  );
}

function validateConfirmation(
  input: PayAfterConfirmation,
  mode: PaymentMode
): void {
  if (
    typeof input.orderId !== "string" ||
    !UUID_RE.test(input.orderId) ||
    !Number.isSafeInteger(input.amount) ||
    input.amount <= 0 ||
    input.amount > 2147483647
  ) {
    throw new Error(
      "Invalid payment confirmation."
    );
  }

  if (input.provider === "razorpay") {
    if (
      !RAZORPAY_ORDER_RE.test(
        input.providerOrderId
      ) ||
      !RAZORPAY_PAYMENT_RE.test(
        input.providerRef
      )
    ) {
      throw new Error(
        "Invalid Razorpay confirmation identifiers."
      );
    }

    return;
  }

  if (input.provider === "stripe") {
    if (
      !matchesStripeSessionMode(
        input.providerOrderId,
        mode
      ) ||
      !isStripePaymentIntentId(
        input.providerRef
      )
    ) {
      throw new Error(
        "Invalid Stripe confirmation identifiers."
      );
    }

    return;
  }

  throw new Error(
    "Unsupported payment provider."
  );
}

// Only call after remote payment verification.
// No gateway calls or new payments are created.
// Confirmation is independent of launch flags.

export async function markPayAfterOrderPaid(
  input: PayAfterConfirmation
): Promise<boolean> {
  const mode = input.paymentMode ?? "test";

  if (mode !== "test" && mode !== "live") {
    throw new Error("Invalid payment confirmation mode.");
  }

  validateConfirmation(input, mode);

  if (mode !== resolveOrderPaymentMode(input.provider)) {
    throw new Error("Payment confirmation mode mismatch.");
  }

  assertProviderAvailable(input.provider, mode);

  const country =
    input.provider === "razorpay"
      ? "IN"
      : "AE";

  const currency =
    input.provider === "razorpay"
      ? "INR"
      : "AED";

  const sql = db();

  return sql.begin(
    async (tx): Promise<boolean> => {

      // PAY_AFTER_TRANSACTION_LOCK_ORDER
      //
      // Match the relative table lock order
      // used by privacy deletion.

      await tx`
        SET LOCAL lock_timeout = '5s'
      `;

      await tx`
        SET LOCAL statement_timeout = '15s'
      `;

      await tx`
        LOCK TABLE
          public.reports,
          public.report_requests,
          public.leads,
          public.orders
        IN ROW EXCLUSIVE MODE
      `;

      await tx`
        LOCK TABLE public.service_requests
        IN ROW EXCLUSIVE MODE
      `;

      assertProviderAvailable(input.provider, mode);

      // Lock report associations before
      // locking the linked service request.

      await tx`
        SELECT r.id
        FROM public.reports r
        INNER JOIN public.orders o
          ON o.report_id = r.id
        WHERE o.id = ${input.orderId}::uuid
        FOR UPDATE OF r
      `;

      await tx`
        SELECT rr.id
        FROM public.report_requests rr
        INNER JOIN public.orders o
          ON o.report_request_id = rr.id
        WHERE o.id = ${input.orderId}::uuid
        FOR UPDATE OF rr
      `;

      // Lock the linked service request.

      const requests = await tx<
        ConfirmedRow[]
      >`
        select id

        from public.service_requests

        where order_id =
          ${input.orderId}::uuid

        for update
      `;

      if (requests.length > 1) {
        throw new Error(
          "Duplicate service request association."
        );
      }

      // Record the verified payment.
      // Preserve privacy-deleted service status.

      const orders = await tx<
        ConfirmedRow[]
      >`
        update public.orders

        set
          status = case

            when lower(coalesce(email, ''))
              like '%@deleted.invalid'

            then status

            else 'paid'

          end,

          paid_at = now(),

          provider_ref =
            ${input.providerRef}

        where id =
          ${input.orderId}::uuid

          and provider =
            ${input.provider}

          and payment_mode = ${mode}

          and provider_order_id =
            ${input.providerOrderId}

          and country = ${country}

          and currency = ${currency}

          and amount = ${input.amount}

          and payment_option =
            'pay_after'

          and status = 'pending'

          and paid_at is null

          and provider_ref is null

        returning id
      `;

      if (orders.length === 0) {
        return false;
      }

      if (
        orders.length !== 1 ||
        orders[0].id !== input.orderId
      ) {
        throw new Error(
          "Unexpected payment confirmation result."
        );
      }

      // Convert the eligible service request.

      const converted = await tx<
        ConfirmedRow[]
      >`
        update public.service_requests sr

        set
          status = 'converted',

          updated_at = now()

        where sr.order_id =
          ${input.orderId}::uuid

          and sr.payment_option =
            'pay_after'

          and sr.status =
            'awaiting_payment'

          and sr.checkout_creation_status =
            'created'

          and sr.checkout_attempt_id
            is not null

          and sr.checkout_started_at
            is not null

          and sr.checkout_completed_at
            is not null

          and sr.checkout_completed_at >=
            sr.checkout_started_at

          and sr.country = ${country}

          and sr.currency = ${currency}

          and sr.amount = ${input.amount}

          and sr.terms_accepted_at
            is not null

          and exists (
            select 1

            from public.orders o

            where o.id = sr.order_id

              and o.provider =
                ${input.provider}

              and o.payment_mode = ${mode}

              and o.provider_order_id =
                ${input.providerOrderId}

              and o.provider_ref =
                ${input.providerRef}

              and o.payment_option =
                'pay_after'

              and o.country = sr.country

              and o.currency = sr.currency

              and o.amount = sr.amount

              and o.lead_id is not distinct from
                sr.lead_id

              and o.report_id is not distinct from
                sr.report_id

              and o.report_request_id
                is not distinct from
                sr.report_request_id

              and o.source = sr.source

              and o.name = trim(sr.name)

              and o.phone_number =
                sr.phone_number

              and o.email is not distinct from
                sr.email

              and sr.lead_id is not null

              and sr.contacted_at is not null

              and sr.whatsapp_confirmed_at
                is not null

              and lower(coalesce(sr.email, ''))
                not like '%@deleted.invalid'

              and o.status = 'paid'

              and o.paid_at is not null

              and o.terms_accepted_at =
                sr.terms_accepted_at

              and (
                o.email is null

                or lower(o.email)
                  not like '%@deleted.invalid'
              )
          )

        returning sr.id
      `;

      if (converted.length > 1) {
        throw new Error(
          "Unexpected service conversion result."
        );
      }

      // Preserve verified financial records
      // even if service conversion needs review.

      if (converted.length === 0) {
        console.warn(
          "Verified pay-after payment recorded without service conversion. Administrative review may be required."
        );
      }

      if (converted.length === 1) {
        await convertPaidReport(
          tx,
          input.orderId
        );
      }

      // No legacy confirmation email.
      // No resume upload link.
      // No automated WhatsApp delivery.

      return true;
    }
  );
}
