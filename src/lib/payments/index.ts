import "server-only";

import {
  isPrepaidAvailable,
} from "@/config/payment-availability";

import type {
  CountryCode,
} from "@/config/prices";

import { markOrderPaid } from "@/lib/orders";
import { db } from "@/lib/db";

import {
  createRazorpayOrder,
  getRazorpayConfig,
  assertRazorpaySandboxEnabled,
} from "@/lib/payments/razorpay";

import {
  assertStripeSandboxEnabled,
  getStripeConfig,
} from "@/lib/payments/stripe";

import {
  createStripeCheckoutSession,
} from "@/lib/payments/stripe-checkout";

// --------------------------------------------------
// PAYMENT PROVIDER TYPES
// --------------------------------------------------

export type PaymentProvider =
  | "dev"
  | "razorpay"
  | "stripe";

export type PaymentOrder = {
  id: string;
  token: string;
  name: string;
  email: string | null;
  phoneNumber?: string | null;
  country: CountryCode;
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
      email: string | null;
      phoneNumber: string | null;
      url: string;
    }
  | {
      provider: "stripe";
      checkoutUrl: string;
      url: string;
    };

// --------------------------------------------------
// PAYMENT LAUNCH PROTECTION
// --------------------------------------------------

function assertPrepaidAvailable(
  country: CountryCode
): void {
  if (!isPrepaidAvailable(country)) {
    throw new Error(
      "Prepaid checkout is currently unavailable."
    );
  }
}

// --------------------------------------------------
// PAYMENT PROVIDER RESOLUTION
// --------------------------------------------------

export function resolvePaymentProvider(
  country: CountryCode
): PaymentProvider {
  // All new checkout creation must respect
  // centralized implementation readiness
  // and launch controls.

  assertPrepaidAvailable(country);

  // --------------------------------------------------
  // INDIA PAYMENT PROVIDERS
  // --------------------------------------------------

  if (country === "IN") {
    const provider =
      process.env.PAYMENT_PROVIDER;

    if (provider === "dev") {
      if (
        process.env.NODE_ENV === "production" ||
        process.env.VERCEL_ENV === "production"
      ) {
        throw new Error(
          "Development payments are disabled in production."
        );
      }

      return "dev";
    }

    if (provider === "razorpay") {
      assertRazorpaySandboxEnabled();

      getRazorpayConfig();

      return "razorpay";
    }

    throw new Error(
      "India payment provider is not configured."
    );
  }

  // --------------------------------------------------
  // UAE PAYMENT PROVIDER
  // --------------------------------------------------

  if (country === "AE") {
    // Stripe is independent of the India
    // PAYMENT_PROVIDER environment variable.
    //
    // UAE checkout remains blocked by centralized
    // implementation readiness until verification
    // and recovery have been completed.

    assertStripeSandboxEnabled();

    getStripeConfig();

    return "stripe";
  }

  throw new Error(
    "Unsupported billing country."
  );
}

// --------------------------------------------------
// CREATE CHECKOUT
// --------------------------------------------------

export async function createCheckout(
  order: PaymentOrder
): Promise<CheckoutResult> {
  // Independently enforce launch controls.
  //
  // Do not rely exclusively on the API
  // route or frontend availability checks.

  assertPrepaidAvailable(order.country);

  const siteUrl = process.env.SITE_URL;

  if (!siteUrl) {
    throw new Error(
      "SITE_URL is not configured."
    );
  }

  const provider = resolvePaymentProvider(
    order.country
  );

  if (provider !== order.provider) {
    throw new Error(
      "Payment provider mismatch."
    );
  }

  if (
    !Number.isSafeInteger(order.amount) ||
    order.amount <= 0
  ) {
    throw new Error(
      "Invalid payment amount."
    );
  }

  if (
    (order.country === "IN" &&
      order.currency !== "INR") ||
    (order.country === "AE" &&
      order.currency !== "AED")
  ) {
    throw new Error(
      "Invalid payment currency."
    );
  }

  // Explicit provider dispatch prevents
  // unintended fallback to another gateway.

  switch (provider) {
    case "dev":
      return devCheckout(
        order,
        siteUrl
      );

    case "razorpay":
      return razorpayCheckout(
        order,
        siteUrl
      );

    case "stripe":
      return stripeCheckout(
        order,
        siteUrl
      );

    default:
      throw new Error(
        "Unsupported payment provider."
      );
  }
}

// --------------------------------------------------
// RAZORPAY CHECKOUT — INDIA
// --------------------------------------------------

async function razorpayCheckout(
  order: PaymentOrder,
  siteUrl: string
): Promise<CheckoutResult> {
  // Final protection before contacting
  // the external payment gateway.

  assertPrepaidAvailable(order.country);

  assertRazorpaySandboxEnabled();

  if (
    order.provider !== "razorpay" ||
    order.country !== "IN" ||
    order.currency !== "INR"
  ) {
    throw new Error(
      "Unsupported Razorpay payment configuration."
    );
  }

  const { keyId } = getRazorpayConfig();

  const remoteOrder =
    await createRazorpayOrder({
      id: order.id,
      amount: order.amount,
      currency: order.currency,
    });

  const sql = db();

  const updated = await sql<
    { id: string }[]
  >`
    update public.orders

    set
      provider_order_id = ${remoteOrder.id}

    where id = ${order.id}::uuid

      and token = ${order.token}

      and provider = 'razorpay'

      and country = 'IN'

      and payment_option = 'prepaid'

      and status = 'pending'

      and paid_at is null

      and provider_ref is null

      and provider_order_id is null

      and amount = ${order.amount}

      and currency = ${order.currency}

      and lower(coalesce(email, ''))
        not like '%@deleted.invalid'

    returning id
  `;

  if (updated.length !== 1) {
    throw new Error(
      "Unable to associate the payment with the order."
    );
  }

  const orderUrl = new URL(
    `/order/${order.token}`,
    siteUrl
  ).toString();

  return {
    provider: "razorpay",
    keyId,
    orderId: remoteOrder.id,
    amount: order.amount,
    currency: order.currency,
    name: order.name,
    email: order.email,
    phoneNumber: order.phoneNumber ?? null,
    url: orderUrl,
  };
}

// --------------------------------------------------
// STRIPE CHECKOUT — UAE
// --------------------------------------------------

async function stripeCheckout(
  order: PaymentOrder,
  siteUrl: string
): Promise<CheckoutResult> {
  // Independently enforce centralized
  // launch protection and sandbox mode.

  assertPrepaidAvailable(order.country);

  assertStripeSandboxEnabled();

  if (
    order.provider !== "stripe" ||
    order.country !== "AE" ||
    order.currency !== "AED"
  ) {
    throw new Error(
      "Unsupported Stripe payment configuration."
    );
  }

  getStripeConfig();

  const sql = db();

  // --------------------------------------------------
  // 1. Verify local order eligibility before
  // contacting the external payment gateway.
  // --------------------------------------------------

  const eligible = await sql<
    { id: string }[]
  >`
    select id

    from public.orders

    where id = ${order.id}::uuid

      and token = ${order.token}

      and provider = 'stripe'

      and country = 'AE'

      and currency = 'AED'

      and amount = ${order.amount}

      and payment_option = 'prepaid'

      and status = 'pending'

      and paid_at is null

      and provider_ref is null

      and provider_order_id is null

      and email is not distinct from
        ${order.email}::text

      and lower(coalesce(email, ''))
        not like '%@deleted.invalid'

    limit 1
  `;

  if (eligible.length !== 1) {
    throw new Error(
      "Order is not eligible for Stripe checkout."
    );
  }

  // --------------------------------------------------
  // 2. Recheck launch protection.
  // --------------------------------------------------

  assertPrepaidAvailable(order.country);

  assertStripeSandboxEnabled();

  // --------------------------------------------------
  // 3. Create a validated Stripe Checkout Session.
  //
  // The standalone service validates pricing,
  // sandbox mode, metadata, session status,
  // payment methods and hosted checkout URL.
  // --------------------------------------------------

  const session =
    await createStripeCheckoutSession({
      id: order.id,
      token: order.token,
      country: "AE",
      currency: "AED",
      amount: order.amount,
      email: order.email,
      provider: "stripe",
    });

  // --------------------------------------------------
  // 4. Associate the Stripe session atomically
  // with the existing local order.
  //
  // Never overwrite an existing provider order
  // identifier or confirmed payment reference.
  // --------------------------------------------------

  const updated = await sql<
    { id: string }[]
  >`
    update public.orders

    set
      provider_order_id = ${session.sessionId}

    where id = ${order.id}::uuid

      and token = ${order.token}

      and provider = 'stripe'

      and country = 'AE'

      and currency = 'AED'

      and amount = ${order.amount}

      and payment_option = 'prepaid'

      and status = 'pending'

      and paid_at is null

      and provider_ref is null

      and provider_order_id is null

      and email is not distinct from
        ${order.email}::text

      and lower(coalesce(email, ''))
        not like '%@deleted.invalid'

    returning id
  `;

  if (updated.length !== 1) {
    throw new Error(
      "Unable to associate the Stripe session with the order."
    );
  }

  // --------------------------------------------------
  // 5. Recheck availability before releasing
  // the hosted payment URL to the customer.
  // --------------------------------------------------

  assertPrepaidAvailable(order.country);

  assertStripeSandboxEnabled();

  // --------------------------------------------------
  // 6. Return separate checkout and recovery URLs.
  //
  // checkoutUrl: Stripe-hosted payment page.
  // url: Private Posting Global order page.
  //
  // Neither URL confirms payment.
  // --------------------------------------------------

  const orderUrl = new URL(
    `/order/${order.token}`,
    siteUrl
  ).toString();

  return {
    provider: "stripe",

    checkoutUrl: session.checkoutUrl,

    url: orderUrl,
  };
}

// --------------------------------------------------
// DEVELOPMENT CHECKOUT
// --------------------------------------------------

async function devCheckout(
  order: PaymentOrder,
  siteUrl: string
): Promise<CheckoutResult> {
  assertPrepaidAvailable(order.country);

  if (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production"
  ) {
    throw new Error(
      "Development payments are disabled in production."
    );
  }

  if (
    order.provider !== "dev" ||
    order.country !== "IN" ||
    order.currency !== "INR"
  ) {
    throw new Error(
      "Unsupported development payment configuration."
    );
  }

  const confirmed = await markOrderPaid({
    orderId: order.id,
    providerRef: `dev-${order.id}`,
  });

  if (!confirmed) {
    throw new Error(
      "Unable to confirm development payment."
    );
  }

  return {
    provider: "dev",

    url: new URL(
      `/order/${order.token}`,
      siteUrl
    ).toString(),
  };
}