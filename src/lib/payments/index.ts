import { markOrderPaid } from "@/lib/orders";
import { db } from "@/lib/db";

import {
  createRazorpayOrder,
  getRazorpayConfig,
  assertRazorpaySandboxEnabled,
} from "./razorpay";

export type PaymentProvider = "dev" | "razorpay";

export type PaymentOrder = {
  id: string;
  token: string;
  name: string;
  email: string;
  country: "IN" | "AE";
  currency: string;
  amount: number;
  provider: PaymentProvider;
};

export type CheckoutResult =
  | {
      provider: "dev";
      url: string;
    }
  | {
      provider: "razorpay";
      keyId: string;
      orderId: string;
      amount: number;
      currency: string;
      name: string;
      email: string;
      url: string;
    };

export function resolvePaymentProvider(
  country: "IN" | "AE"
): PaymentProvider {
  const mode = process.env.PAYMENT_PROVIDER;

  if (mode === "dev") {
    if (
      process.env.NODE_ENV === "production" ||
      process.env.VERCEL_ENV === "production"
    ) {
      throw new Error(
        "Development payments are disabled in production"
      );
    }

    return "dev";
  }

  if (mode === "razorpay") {
    assertRazorpaySandboxEnabled();

    if (country === "IN") {
      getRazorpayConfig();

      return "razorpay";
    }

    throw new Error(
      "UAE payment gateway is not configured"
    );
  }

  throw new Error(
    "Payment provider is not configured"
  );
}

export async function createCheckout(
  order: PaymentOrder
): Promise<CheckoutResult> {
  const base = process.env.SITE_URL;

  if (!base) {
    throw new Error("SITE_URL is not set");
  }

  const expectedProvider =
    resolvePaymentProvider(order.country);

  if (order.provider !== expectedProvider) {
    throw new Error("Payment provider mismatch");
  }

  if (order.provider === "dev") {
    return devCheckout(order, base);
  }

  if (order.provider === "razorpay") {
    return razorpayCheckout(order, base);
  }

  throw new Error(
    "Unsupported payment provider"
  );
}

async function razorpayCheckout(
  order: PaymentOrder,
  base: string
): Promise<CheckoutResult> {
  assertRazorpaySandboxEnabled();

  if (
    order.country !== "IN" ||
    order.currency !== "INR"
  ) {
    throw new Error(
      "Invalid Razorpay market"
    );
  }

  const { keyId } = getRazorpayConfig();

  const razorpayOrder =
    await createRazorpayOrder({
      id: order.id,
      amount: order.amount,
      currency: order.currency,
    });

  const sql = db();

  const updated = await sql<{ id: string }[]>`
    update orders
    set provider_order_id = ${razorpayOrder.id}
    where id = ${order.id}
      and provider = 'razorpay'
      and status = 'pending'
      and provider_order_id is null
      and amount = ${order.amount}
      and currency = ${order.currency}
    returning id`;

  if (updated.length !== 1) {
    throw new Error(
      "Unable to save Razorpay order reference"
    );
  }

  return {
    provider: "razorpay",
    keyId,
    orderId: razorpayOrder.id,
    amount: order.amount,
    currency: order.currency,
    name: order.name,
    email: order.email,
    url: new URL(
      "/order/" + order.token,
      base
    ).toString(),
  };
}

async function devCheckout(
  order: PaymentOrder,
  base: string
): Promise<CheckoutResult> {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production"
  ) {
    throw new Error(
      "Development payments are disabled in production"
    );
  }

  const paid = await markOrderPaid({
    orderId: order.id,
    providerRef: "dev-" + order.id,
  });

  if (!paid) {
    throw new Error(
      "Unable to complete development payment"
    );
  }

  return {
    provider: "dev",
    url: new URL(
      "/order/" + order.token,
      base
    ).toString(),
  };
}