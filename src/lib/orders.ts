import { resolveOrderPaymentMode, type PaymentMode } from "@/lib/payments/payment-mode";

import { db } from "@/lib/db";

import {
  convertPaidReport,
} from "@/lib/payments/report-conversion";

import {
  buildOrderConfirmationEmail,
} from "@/lib/email/order-emails";

import { sendEmail } from "@/lib/email/send";

import { formatMoney } from "@/lib/pricing";

// --------------------------------------------------
// TYPES
// --------------------------------------------------

type PaidOrder = {
  id: string;
  token: string;
  email: string | null;
  name: string;
  currency: string;
  amount: number;
  phone_number: string | null;
  source: string;
};

export type StripePaymentConfirmation = {
  orderId: string;
  sessionId: string;
  paymentIntentId: string;
  amount: number;
};

// --------------------------------------------------
// IDENTIFIER VALIDATION
// --------------------------------------------------

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STRIPE_SESSION_RE =
  /^cs_test_[A-Za-z0-9]{1,256}$/;

const STRIPE_PAYMENT_INTENT_RE =
  /^pi_[A-Za-z0-9]{1,256}$/;

// --------------------------------------------------
// LEGACY PAYMENT CONFIRMATION
//
// Preserve the existing Razorpay and development
// provider behaviour.
//
// Stripe uses the separate guarded confirmation
// function below.
// --------------------------------------------------

export async function markOrderPaid({
  orderId,
  providerRef,
  providerOrderId,
  amount,
  paymentMode,
}: {
  orderId: string;
  providerRef: string;
  paymentMode?: PaymentMode;
  providerOrderId?: string;
  amount?: number;
}): Promise<boolean> {
  const mode = paymentMode ?? "test";
  if (providerOrderId !== undefined && mode !== resolveOrderPaymentMode("razorpay")) throw new Error("Payment mode mismatch.");
  const sql = db();

  // Record a confirmed payment only once.
  //
  // Privacy-deleted orders retain their
  // financial records, but their service
  // status must not be reactivated.

  const rows = await sql.begin(async (tx) => {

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
        public.orders,
        public.service_requests
      IN ROW EXCLUSIVE MODE
    `;

    await tx`
      SELECT r.id
      FROM public.reports r
      INNER JOIN public.orders o
        ON o.report_id = r.id
      WHERE o.id = ${orderId}::uuid
      FOR UPDATE OF r
    `;

    await tx`
      SELECT rr.id
      FROM public.report_requests rr
      INNER JOIN public.orders o
        ON o.report_request_id = rr.id
      WHERE o.id = ${orderId}::uuid
      FOR UPDATE OF rr
    `;

    const confirmed = await tx<PaidOrder[]>`
    update public.orders

    set
      status = case
        when lower(coalesce(email, ''))
          like '%@deleted.invalid'
        then status
        else 'paid'
      end,

      paid_at = now(),

      provider_ref = ${providerRef}

    where id = ${orderId}

      and payment_option = 'prepaid'

      and (
        (provider = 'razorpay'
          and payment_mode = ${mode}
          and country = 'IN'
          and currency = 'INR'
          and provider_order_id = ${providerOrderId ?? null}
          and amount = ${amount ?? null}
          and ${providerRef} ~ '^pay_[A-Za-z0-9]{1,64}$')
        or
        (provider = 'dev'
          and payment_mode = 'dev'
          and ${providerRef} = 'dev-' || id::text)
      )

      and status = 'pending'

      and paid_at is null

      and provider_ref is null

    returning
      id,
      token,
      email,
      name,
      currency,
      amount,
      phone_number,
      source
    `;

    if (confirmed.length > 1) {
      throw new Error(
        "Unexpected prepaid confirmation result."
      );
    }

    if (confirmed.length === 1) {
      await convertPaidReport(
        tx,
        confirmed[0].id
      );
    }

    return confirmed;
  });

  const order = rows[0];

  if (!order) {
    return false;
  }

  // Never send an email or restart
  // customer communication for a
  // privacy-deleted order.

  if (
    order.email?.toLowerCase().endsWith(
      "@deleted.invalid"
    )
  ) {
    return true;
  }

  // New WhatsApp-based orders do not
  // receive the legacy confirmation
  // email containing the upload link.

  if (
    order.phone_number ||
    order.source !== "legacy" ||
    !order.email
  ) {
    return true;
  }

  // Preserve legacy confirmation emails.
  //
  // Email failure must never undo
  // an already confirmed payment.

  try {
    const base = process.env.SITE_URL;

    if (!base) {
      throw new Error(
        "SITE_URL is not set"
      );
    }

    // Recheck eligibility before
    // sending personal information.

    const currentRows = await sql<
      {
        email: string;
        name: string;
        token: string;
      }[]
    >`
      select
        email,
        name,
        token

      from public.orders

      where id = ${order.id}

        and token = ${order.token}

        and email = ${order.email}

        and source = 'legacy'

        and phone_number is null

        and paid_at is not null

        and lower(email)
          not like '%@deleted.invalid'

      limit 1
    `;

    const current = currentRows[0];

    if (!current) {
      return true;
    }

    const orderUrl = new URL(
      `/order/${current.token}`,
      base
    ).toString();

    const mail =
      buildOrderConfirmationEmail({
        name: current.name,

        amountText: formatMoney(
          order.currency,
          order.amount
        ),

        orderUrl,
      });

    await sendEmail({
      to: current.email,
      ...mail,
    });
  } catch {
    console.error(
      "Legacy order confirmation email failed."
    );
  }

  return true;
}

// --------------------------------------------------
// GUARDED STRIPE PAYMENT CONFIRMATION
//
// This function records a payment only after the
// Stripe verification service has authenticated
// and validated the remote payment.
//
// It does not independently contact Stripe.
// --------------------------------------------------

export async function markStripeOrderPaid({
  orderId,
  sessionId,
  paymentIntentId,
  amount,
}: StripePaymentConfirmation): Promise<boolean> {
  // --------------------------------------------------
  // 1. Enforce independent sandbox protection.
  //
  // Payment confirmation must not depend on
  // customer checkout launch availability.
  // --------------------------------------------------

  if (
    process.env.VERCEL_ENV === "production" ||
    process.env.STRIPE_SANDBOX_ENABLED !== "true"
  ) {
    throw new Error(
      "Stripe sandbox operations are unavailable."
    );
  }

  // --------------------------------------------------
  // 2. Validate confirmation identifiers.
  // --------------------------------------------------

  if (
    typeof orderId !== "string" ||
    !UUID_RE.test(orderId) ||
    typeof sessionId !== "string" ||
    !STRIPE_SESSION_RE.test(sessionId) ||
    typeof paymentIntentId !== "string" ||
    !STRIPE_PAYMENT_INTENT_RE.test(
      paymentIntentId
    )
  ) {
    throw new Error(
      "Invalid Stripe payment identifiers."
    );
  }

  // --------------------------------------------------
  // 3. Validate the confirmed payment amount.
  //
  // Compare against the stored order amount,
  // not the current public service price.
  // --------------------------------------------------

  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0
  ) {
    throw new Error(
      "Invalid Stripe payment amount."
    );
  }

  const sql = db();

  // --------------------------------------------------
  // 4. Atomically confirm the payment.
  //
  // Revalidate the complete payment association
  // inside the UPDATE statement.
  //
  // A changed provider, country, currency,
  // amount, session or payment option must
  // prevent the financial update.
  //
  // Privacy-deleted orders retain their
  // financial records without reactivating
  // the service workflow.
  // --------------------------------------------------

  const rows = await sql.begin(async (tx) => {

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
        public.orders,
        public.service_requests
      IN ROW EXCLUSIVE MODE
    `;

    await tx`
      SELECT r.id
      FROM public.reports r
      INNER JOIN public.orders o
        ON o.report_id = r.id
      WHERE o.id = ${orderId}::uuid
      FOR UPDATE OF r
    `;

    await tx`
      SELECT rr.id
      FROM public.report_requests rr
      INNER JOIN public.orders o
        ON o.report_request_id = rr.id
      WHERE o.id = ${orderId}::uuid
      FOR UPDATE OF rr
    `;


    if (
      process.env.VERCEL_ENV === "production" ||
      process.env.STRIPE_SANDBOX_ENABLED !== "true"
    ) {
      throw new Error(
        "Stripe sandbox operations are unavailable."
      );
    }

    const confirmed = await tx<
      { id: string }[]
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

      provider_ref = ${paymentIntentId}

    where id = ${orderId}::uuid

      and provider = 'stripe'

      and payment_mode = 'test'

      and provider_order_id = ${sessionId}

      and country = 'AE'

      and currency = 'AED'

      and amount = ${amount}

      and payment_option = 'prepaid'

      and status = 'pending'

      and paid_at is null

      and provider_ref is null

    returning id
    `;

    if (
      confirmed.length > 1 ||
      (
        confirmed.length === 1 &&
        confirmed[0].id !== orderId
      )
    ) {
      throw new Error(
        "Unexpected Stripe confirmation result."
      );
    }

    if (confirmed.length === 1) {
      await convertPaidReport(
        tx,
        confirmed[0].id
      );
    }

    return confirmed;
  });

  // --------------------------------------------------
  // 5. Confirm exactly one order was updated.
  //
  // Zero rows may indicate a duplicate callback
  // or a changed order.
  //
  // The verification service must re-read the
  // order to distinguish these situations.
  // --------------------------------------------------

  if (rows.length === 0) {
    return false;
  }

  if (
    rows.length !== 1 ||
    rows[0].id !== orderId
  ) {
    throw new Error(
      "Unexpected Stripe confirmation result."
    );
  }

  // --------------------------------------------------
  // 6. Preserve the WhatsApp-based workflow.
  //
  // Do not send legacy confirmation emails.
  // Do not create upload links.
  // Do not contact privacy-deleted customers.
  // --------------------------------------------------

  return true;
}