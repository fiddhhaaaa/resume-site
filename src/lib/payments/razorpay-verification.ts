import {
  createHmac,
  timingSafeEqual,
} from "node:crypto";

import { db } from "@/lib/db";
import { markOrderPaid } from "@/lib/orders";

import {
  markPayAfterOrderPaid,
} from "@/lib/payments/pay-after-confirmation";

import {
  getRazorpayModeConfig,
  razorpayModeRequest,
} from "./razorpay";

const COMPLETED_STATUSES = [
  "paid",
  "submitted",
  "in_progress",
  "delivered",
];

type LocalOrder = {
  id: string;
  provider_order_id: string;
  provider_ref: string | null;
  amount: number;
  currency: string;
  country: string;
  payment_option: string;
  status: string;
  paid_at: Date | string | null;
  email: string | null;
};

type RazorpayPayment = {
  id: string;
  entity: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  captured: boolean;
  amount_refunded: number;
};

type PaymentState = {
  status: string;
  provider_ref: string | null;
  paid_at: Date | string | null;
  email: string | null;
};

export type VerificationResult =
  | "paid"
  | "already_paid"
  | "pending"
  | "not_found"
  | "invalid";

export function isRazorpayOrderId(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    /^order_[A-Za-z0-9]{1,64}$/.test(value)
  );
}

export function isRazorpayPaymentId(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    /^pay_[A-Za-z0-9]{1,64}$/.test(value)
  );
}

function isPrivacyDeleted(
  email: string | null
): boolean {
  return (
    email
      ?.toLowerCase()
      .endsWith("@deleted.invalid") ??
    false
  );
}

function isRecordedPayment(
  order: PaymentState,
  paymentId: string
): boolean {
  if (
    order.paid_at === null ||
    order.provider_ref !== paymentId
  ) {
    return false;
  }

  if (
    COMPLETED_STATUSES.includes(
      order.status
    )
  ) {
    return true;
  }

  // A privacy-deleted order may retain
  // its pending service status while
  // its financial payment is recorded.

  return (
    order.status === "pending" &&
    isPrivacyDeleted(order.email)
  );
}

export function verifyHmac(
  payload: string,
  signature: unknown,
  secret: string
): boolean {
  if (
    !secret ||
    typeof signature !== "string" ||
    !/^[a-fA-F0-9]{64}$/.test(signature)
  ) {
    return false;
  }

  const expected = createHmac(
    "sha256",
    secret
  )
    .update(payload)
    .digest();

  const received = Buffer.from(
    signature,
    "hex"
  );

  if (
    expected.length !== received.length
  ) {
    return false;
  }

  return timingSafeEqual(
    expected,
    received
  );
}

export function verifyCheckoutSignature(
  orderId: string,
  paymentId: string,
  signature: unknown
): boolean {
  if (
    !isRazorpayOrderId(orderId) ||
    !isRazorpayPaymentId(paymentId)
  ) {
    return false;
  }

  const { keySecret } =
    getRazorpayModeConfig();

  return verifyHmac(
    orderId + "|" + paymentId,
    signature,
    keySecret
  );
}

export function verifyWebhookSignature(
  rawBody: string,
  signature: unknown
): boolean {
  const secret =
    process.env.RAZORPAY_WEBHOOK_SECRET?.trim();

  if (!secret) {
    throw new Error(
      "Razorpay webhook secret is not configured"
    );
  }

  return verifyHmac(
    rawBody,
    signature,
    secret
  );
}

export function matchesCapturedPayment(
  order: Pick<
    LocalOrder,
    | "country"
    | "currency"
    | "amount"
    | "provider_order_id"
  >,
  payment: RazorpayPayment,
  paymentId: string
): boolean {
  return (
    order.country === "IN" &&
    order.currency === "INR" &&
    Number.isSafeInteger(order.amount) &&
    order.amount > 0 &&
    payment.id === paymentId &&
    payment.entity === "payment" &&
    payment.order_id ===
      order.provider_order_id &&
    payment.amount === order.amount &&
    payment.currency === order.currency &&
    payment.status === "captured" &&
    payment.captured === true &&
    payment.amount_refunded === 0
  );
}

export async function confirmRazorpayPayment(
  orderId: string,
  paymentId: string
): Promise<VerificationResult> {
  // 1. Validate provider identifiers.

  if (
    !isRazorpayOrderId(orderId) ||
    !isRazorpayPaymentId(paymentId)
  ) {
    return "invalid";
  }

  // 2. Preserve the sandbox restriction.

  const { mode } = getRazorpayModeConfig();

  const sql = db();

  // 3. Retrieve the local order.

  const rows = await sql<LocalOrder[]>`
    select
      id,
      provider_order_id,
      provider_ref,
      amount,
      currency,
      country,
      payment_option,
      status,
      paid_at,
      email

    from public.orders

    where provider = 'razorpay'

      and provider_order_id = ${orderId}

      and payment_mode = ${mode}

    limit 1
  `;

  const order = rows[0];

  if (!order) {
    return "not_found";
  }

  // 4. Validate the local payment
  // configuration before proceeding.

  if (
    order.country !== "IN" ||
    order.currency !== "INR" ||
    order.provider_order_id !== orderId ||
    (
      order.payment_option !== "prepaid" &&
      order.payment_option !== "pay_after"
    ) ||
    !Number.isSafeInteger(order.amount) ||
    order.amount <= 0
  ) {
    return "invalid";
  }

  // 5. Handle previously recorded
  // payments without repeating the
  // financial update.

  if (
    isRecordedPayment(
      order,
      paymentId
    )
  ) {
    return "already_paid";
  }

  // A different payment reference or
  // inconsistent payment state requires
  // manual investigation.

  if (
    order.paid_at !== null ||
    order.provider_ref !== null ||
    order.status !== "pending"
  ) {
    return "invalid";
  }

  // 6. Retrieve the payment directly
  // from Razorpay.

  const payment =
    await razorpayModeRequest<RazorpayPayment>(
      "/payments/" + paymentId,
      "GET"
    );

  // 7. Verify the payment association,
  // amount and currency.

  if (
    payment.id !== paymentId ||
    payment.entity !== "payment" ||
    payment.order_id !==
      order.provider_order_id ||
    payment.amount !== order.amount ||
    payment.currency !== order.currency
  ) {
    return "invalid";
  }

  // Authorization alone is not a
  // confirmed captured payment.

  if (payment.status === "authorized") {
    return "pending";
  }

  // 8. Confirm capture and ensure the
  // payment has not been refunded.

  if (
    !matchesCapturedPayment(
      order,
      payment,
      paymentId
    )
  ) {
    return "invalid";
  }

  // 9. Record the confirmed payment.
  //
  // markOrderPaid handles privacy-deleted
  // orders without restarting their
  // service workflow or sending emails.

  if (getRazorpayModeConfig().mode !== mode) throw new Error("Payment mode changed.");

  const paid =
    order.payment_option === "pay_after"

      ? await markPayAfterOrderPaid({
          orderId: order.id,
          provider: "razorpay",
          providerOrderId: orderId,
          providerRef: paymentId,
          paymentMode: mode,
          amount: order.amount,
        })

      : await markOrderPaid({
          orderId: order.id,
          providerRef: paymentId,
          paymentMode: mode,
          providerOrderId: orderId,
          amount: order.amount,
        });

  if (paid) {
    return "paid";
  }

  // 10. Another callback may have
  // recorded the same payment while
  // this request was running.

  const currentRows = await sql<
    PaymentState[]
  >`
    select
      status,
      provider_ref,
      paid_at,
      email

    from public.orders

    where id = ${order.id}

      and provider = 'razorpay'

      and provider_order_id = ${orderId}

      and payment_mode = ${mode}

      and country = 'IN'

      and currency = 'INR'

      and amount = ${order.amount}

      and payment_option =
        ${order.payment_option}

    limit 1
  `;

  const current = currentRows[0];

  if (
    current &&
    isRecordedPayment(
      current,
      paymentId
    )
  ) {
    return "already_paid";
  }

  return "invalid";
}