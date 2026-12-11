import {
  createHmac,
  timingSafeEqual,
} from "node:crypto";

import { db } from "@/lib/db";
import { markOrderPaid } from "@/lib/orders";
import {
  getRazorpayConfig,
  razorpayRequest,
} from "./razorpay";

type LocalOrder = {
  id: string;
  provider_order_id: string;
  provider_ref: string | null;
  amount: number;
  currency: string;
  country: string;
  status: string;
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
    getRazorpayConfig();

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
  order: LocalOrder,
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
  if (
    !isRazorpayOrderId(orderId) ||
    !isRazorpayPaymentId(paymentId)
  ) {
    return "invalid";
  }

  // Sandbox only during the current integration.
  getRazorpayConfig();

  const sql = db();

  const rows = await sql<LocalOrder[]>`
    select
      id,
      provider_order_id,
      provider_ref,
      amount,
      currency,
      country,
      status
    from orders
    where provider = 'razorpay'
      and provider_order_id = ${orderId}
    limit 1`;

  const order = rows[0];

  if (!order) {
    return "not_found";
  }

  if (order.status !== "pending") {
    const completedStatuses = [
      "paid",
      "submitted",
      "in_progress",
      "delivered",
    ];

    if (
      completedStatuses.includes(order.status) &&
      order.provider_ref === paymentId
    ) {
      return "already_paid";
    }

    return "invalid";
  }

  const payment =
    await razorpayRequest<RazorpayPayment>(
      "/payments/" + paymentId,
      "GET"
    );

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

  if (payment.status === "authorized") {
    return "pending";
  }

  if (
    !matchesCapturedPayment(
      order,
      payment,
      paymentId
    )
  ) {
    return "invalid";
  }

  const paid = await markOrderPaid({
    orderId: order.id,
    providerRef: paymentId,
  });

  if (paid) {
    return "paid";
  }

  // Another callback may have completed the
  // same payment while this request was running.
  const current = await sql<{
    status: string;
    provider_ref: string | null;
  }[]>`
    select status, provider_ref
    from orders
    where id = ${order.id}
    limit 1`;

  if (
    current[0]?.provider_ref === paymentId &&
    [
      "paid",
      "submitted",
      "in_progress",
      "delivered",
    ].includes(current[0].status)
  ) {
    return "already_paid";
  }

  return "invalid";
}