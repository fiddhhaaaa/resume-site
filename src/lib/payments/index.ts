import { resolveOrderPaymentMode, requirePaymentMode } from "@/lib/payments/payment-mode";

import "server-only";

import {
  isPrepaidAvailable,
} from "@/config/payment-availability";

import type {
  CountryCode,
  PaymentOption,
} from "@/config/prices";

import {
  assertValidPaymentOption,
  assertCheckoutAvailable,
  assertStoredCheckoutAmount,
} from "@/lib/payments/checkout-policy";

import { markOrderPaid } from "@/lib/orders";
import { db } from "@/lib/db";

import {
  createRazorpayModeOrder,
  getRazorpayModeConfig,

} from "@/lib/payments/razorpay";

import {

  getStripeModeConfig,
} from "@/lib/payments/stripe";

import {
  createStripeModeCheckoutSession,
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
  paymentOption?: PaymentOption;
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

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TOKEN_RE =
  /^[A-Za-z0-9_-]{20,64}$/;

// --------------------------------------------------
// PAYMENT OPTION RESOLUTION
// --------------------------------------------------

function getOrderPaymentOption(
  order: PaymentOrder
): PaymentOption {
  const paymentOption =
    order.paymentOption === undefined
      ? "prepaid"
      : order.paymentOption;

  assertValidPaymentOption(paymentOption);

  return paymentOption;
}

// --------------------------------------------------
// PAYMENT LAUNCH PROTECTION
// --------------------------------------------------

function assertOrderCheckoutAvailable(
  country: CountryCode,
  paymentOption: PaymentOption
): void {
  assertValidPaymentOption(paymentOption);

  // Preserve the existing prepaid behavior
  // and error messages.

  if (paymentOption === "prepaid") {
    if (!isPrepaidAvailable(country)) {
      throw new Error(
        "Prepaid checkout is currently unavailable."
      );
    }

    return;
  }

  assertCheckoutAvailable(
    country,
    paymentOption
  );
}

// --------------------------------------------------
// PAYMENT PROVIDER RESOLUTION
// --------------------------------------------------

export function resolvePaymentProvider(
  country: CountryCode,
  paymentOption: PaymentOption = "prepaid"
): PaymentProvider {
  assertOrderCheckoutAvailable(
    country,
    paymentOption
  );

  // INDIA PAYMENT PROVIDERS

  if (country === "IN") {
    const provider =
      process.env.PAYMENT_PROVIDER;

    if (provider === "dev") {
      if (paymentOption !== "prepaid") {
        throw new Error(
          "Development payments are not permitted for pay-after orders."
        );
      }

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
      requirePaymentMode("razorpay");

      getRazorpayModeConfig();

      return "razorpay";
    }

    throw new Error(
      "India payment provider is not configured."
    );
  }

  // UAE PAYMENT PROVIDER

  if (country === "AE") {
    requirePaymentMode("stripe");

    getStripeModeConfig();

    return "stripe";
  }

  throw new Error(
    "Unsupported billing country."
  );
}

// --------------------------------------------------
// PAY-AFTER ORDER ELIGIBILITY
// --------------------------------------------------

// A pay-after payment must be linked to an
// existing service request.
//
// The original quoted amount is authoritative.
//
// This check must happen before contacting
// an external payment provider.

async function assertPayAfterOrderEligible(
  order: PaymentOrder
): Promise<void> {
  if (
    !UUID_RE.test(order.id) ||
    !TOKEN_RE.test(order.token)
  ) {
    throw new Error(
      "Invalid pay-after order reference."
    );
  }

  if (
    order.provider === "dev" ||
    getOrderPaymentOption(order) !== "pay_after"
  ) {
    throw new Error(
      "Invalid pay-after payment configuration."
    );
  }

  assertStoredCheckoutAmount({
    country: order.country,
    currency: order.currency,
    amount: order.amount,
    paymentOption: "pay_after",
  });

  const sql = db();

  const eligible = await sql<
    { id: string }[]
  >`
    select o.id

    from public.orders o

    inner join public.service_requests sr
      on sr.order_id = o.id

    where o.id = ${order.id}::uuid

      and o.token = ${order.token}

      and o.provider = ${order.provider}
      and o.payment_mode = ${resolveOrderPaymentMode(order.provider)}

      and o.country = ${order.country}

      and o.currency = ${order.currency}

      and o.amount = ${order.amount}

      and o.payment_option = 'pay_after'

      and o.status = 'pending'

      and o.paid_at is null

      and o.provider_ref is null

      and o.provider_order_id is null

      and o.email is not distinct from
        ${order.email}::text

      and lower(coalesce(o.email, ''))
        not like '%@deleted.invalid'

      and sr.payment_option = 'pay_after'

      and sr.status = 'awaiting_payment'

      and sr.country = o.country

      and sr.currency = o.currency

      and sr.amount = o.amount

    limit 2
  `;

  if (eligible.length !== 1) {
    throw new Error(
      "Order is not eligible for pay-after checkout."
    );
  }
}

// --------------------------------------------------
// CREATE CHECKOUT
// --------------------------------------------------

export async function createCheckout(
  order: PaymentOrder
): Promise<CheckoutResult> {
  const paymentOption =
    getOrderPaymentOption(order);

  assertOrderCheckoutAvailable(
    order.country,
    paymentOption
  );

  const siteUrl = process.env.SITE_URL;

  if (!siteUrl) {
    throw new Error(
      "SITE_URL is not configured."
    );
  }

  const provider = resolvePaymentProvider(
    order.country,
    paymentOption
  );

  if (provider !== order.provider) {
    throw new Error(
      "Payment provider mismatch."
    );
  }

  assertStoredCheckoutAmount({
    country: order.country,
    currency: order.currency,
    amount: order.amount,
    paymentOption,
  });

  if (paymentOption === "pay_after") {
    await assertPayAfterOrderEligible(order);

    assertOrderCheckoutAvailable(
      order.country,
      paymentOption
    );
  }

  // Explicit provider dispatch.
  // Never fall back to another gateway.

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
  const paymentOption =
    getOrderPaymentOption(order);

  assertOrderCheckoutAvailable(
    order.country,
    paymentOption
  );

  const mode = requirePaymentMode("razorpay");

  if (
    order.provider !== "razorpay" ||
    order.country !== "IN" ||
    order.currency !== "INR"
  ) {
    throw new Error(
      "Unsupported Razorpay payment configuration."
    );
  }

  const { keyId } = getRazorpayModeConfig();

  const sql = db();

  // Preserve the original prepaid path.
  //
  // Pay-after additionally checks the linked
  // service request before remote creation.

  if (paymentOption === "pay_after") {
    await assertPayAfterOrderEligible(order);

    assertOrderCheckoutAvailable(
      order.country,
      paymentOption
    );

    if (requirePaymentMode("razorpay") !== mode) throw new Error("Checkout payment mode mismatch.");
  }

  const remoteOrder =
    await createRazorpayModeOrder({
      id: order.id,
      amount: order.amount,
      currency: order.currency,
    });

  if (requirePaymentMode("razorpay") !== mode) throw new Error("Checkout payment mode mismatch.");

  const updated =
    paymentOption === "prepaid"
      ? await sql<{ id: string }[]>`
          update public.orders

          set
            provider_order_id = ${remoteOrder.id}

          where id = ${order.id}::uuid

            and token = ${order.token}

            and provider = 'razorpay'
            and payment_mode = ${mode}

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
        `
      : await sql<{ id: string }[]>`
          update public.orders o

          set
            provider_order_id = ${remoteOrder.id}

          where o.id = ${order.id}::uuid

            and o.token = ${order.token}

            and o.provider = 'razorpay'
            and o.payment_mode = ${mode}

            and o.country = 'IN'

            and o.currency = 'INR'

            and o.payment_option = 'pay_after'

            and o.status = 'pending'

            and o.paid_at is null

            and o.provider_ref is null

            and o.provider_order_id is null

            and o.amount = ${order.amount}

            and o.email is not distinct from
              ${order.email}::text

            and lower(coalesce(o.email, ''))
              not like '%@deleted.invalid'

            and exists (
              select 1

              from public.service_requests sr

              where sr.order_id = o.id

                and sr.payment_option = 'pay_after'

                and sr.status = 'awaiting_payment'

                and sr.country = o.country

                and sr.currency = o.currency

                and sr.amount = o.amount
            )

          returning o.id
        `;

  if (updated.length !== 1) {
    throw new Error(
      "Unable to associate the payment with the order."
    );
  }

  if (paymentOption === "pay_after") {
    assertOrderCheckoutAvailable(
      order.country,
      paymentOption
    );

    if (requirePaymentMode("razorpay") !== mode) throw new Error("Checkout payment mode mismatch.");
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
  const paymentOption =
    getOrderPaymentOption(order);

  assertOrderCheckoutAvailable(
    order.country,
    paymentOption
  );

  const mode = requirePaymentMode("stripe");

  if (
    order.provider !== "stripe" ||
    order.country !== "AE" ||
    order.currency !== "AED"
  ) {
    throw new Error(
      "Unsupported Stripe payment configuration."
    );
  }

  getStripeModeConfig();

  const sql = db();

  // --------------------------------------------------
  // 1. Verify local order eligibility.
  // --------------------------------------------------

  if (paymentOption === "prepaid") {
    const eligible = await sql<
      { id: string }[]
    >`
      select id

      from public.orders

      where id = ${order.id}::uuid

        and token = ${order.token}

        and provider = 'stripe'
        and payment_mode = ${mode}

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
  } else {
    await assertPayAfterOrderEligible(order);
  }

  // --------------------------------------------------
  // 2. Recheck launch protection.
  // --------------------------------------------------

  assertOrderCheckoutAvailable(
    order.country,
    paymentOption
  );

  if (requirePaymentMode("stripe") !== mode) throw new Error("Checkout payment mode mismatch.");

  // --------------------------------------------------
  // 3. Create a validated Checkout Session.
  // --------------------------------------------------

  const session =
    await createStripeModeCheckoutSession({
      id: order.id,

      token: order.token,

      country: "AE",

      currency: "AED",

      amount: order.amount,

      email: order.email,

      provider: "stripe",

      ...(paymentOption === "pay_after"
        ? {
            paymentOption:
              "pay_after" as const,
          }
        : {}),
    });

  // --------------------------------------------------
  // 4. Associate the Stripe session.
  //
  // Never overwrite an existing gateway
  // identifier or confirmed payment reference.
  // --------------------------------------------------

  if (requirePaymentMode("stripe") !== mode) throw new Error("Checkout payment mode mismatch.");

  const updated =
    paymentOption === "prepaid"
      ? await sql<{ id: string }[]>`
          update public.orders

          set
            provider_order_id = ${session.sessionId}

          where id = ${order.id}::uuid

            and token = ${order.token}

            and provider = 'stripe'
            and payment_mode = ${mode}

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
        `
      : await sql<{ id: string }[]>`
          update public.orders o

          set
            provider_order_id = ${session.sessionId}

          where o.id = ${order.id}::uuid

            and o.token = ${order.token}

            and o.provider = 'stripe'
            and o.payment_mode = ${mode}

            and o.country = 'AE'

            and o.currency = 'AED'

            and o.amount = ${order.amount}

            and o.payment_option = 'pay_after'

            and o.status = 'pending'

            and o.paid_at is null

            and o.provider_ref is null

            and o.provider_order_id is null

            and o.email is not distinct from
              ${order.email}::text

            and lower(coalesce(o.email, ''))
              not like '%@deleted.invalid'

            and exists (
              select 1

              from public.service_requests sr

              where sr.order_id = o.id

                and sr.payment_option = 'pay_after'

                and sr.status = 'awaiting_payment'

                and sr.country = o.country

                and sr.currency = o.currency

                and sr.amount = o.amount
            )

          returning o.id
        `;

  if (updated.length !== 1) {
    throw new Error(
      "Unable to associate the Stripe session with the order."
    );
  }

  // --------------------------------------------------
  // 5. Recheck availability before releasing
  // the hosted payment URL.
  // --------------------------------------------------

  assertOrderCheckoutAvailable(
    order.country,
    paymentOption
  );

  if (requirePaymentMode("stripe") !== mode) throw new Error("Checkout payment mode mismatch.");

  // --------------------------------------------------
  // 6. Return checkout and private order URLs.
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
  const paymentOption =
    getOrderPaymentOption(order);

  if (paymentOption !== "prepaid") {
    throw new Error(
      "Development payments are not permitted for pay-after orders."
    );
  }

  assertOrderCheckoutAvailable(
    order.country,
    paymentOption
  );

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
