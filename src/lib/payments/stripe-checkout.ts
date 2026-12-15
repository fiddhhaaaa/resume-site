import "server-only";

import { prices } from "@/config/prices";
import { minorAmount } from "@/lib/pricing";

import {
  assertStripeSandboxEnabled,
  getStripeClient,
  isStripeCheckoutSessionId,
} from "@/lib/payments/stripe";

// --------------------------------------------------
// TYPES
// --------------------------------------------------

export type StripeCheckoutOrder = {
  id: string;
  token: string;
  country: "AE";
  currency: "AED";
  amount: number;
  email: string | null;
  provider: "stripe";
};

export type StripeCheckoutSessionResult = {
  sessionId: string;
  checkoutUrl: string;
};

// --------------------------------------------------
// VALIDATION CONSTANTS
// --------------------------------------------------

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TOKEN_RE =
  /^[A-Za-z0-9_-]{20,64}$/;

const EMAIL_RE =
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// --------------------------------------------------
// STRIPE CHECKOUT URL VALIDATION
// --------------------------------------------------

export function isStripeHostedCheckoutUrl(
  value: unknown
): value is string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 8192
  ) {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      url.hostname === "checkout.stripe.com" &&
      url.port === "" &&
      url.username === "" &&
      url.password === "" &&
      url.pathname.startsWith("/c/pay/")
    );
  } catch {
    return false;
  }
}

// --------------------------------------------------
// SITE URL VALIDATION
// --------------------------------------------------

function getCheckoutSiteOrigin(): string {
  const siteUrl = process.env.SITE_URL;

  if (!siteUrl) {
    throw new Error(
      "SITE_URL is not configured."
    );
  }

  let url: URL;

  try {
    url = new URL(siteUrl);
  } catch {
    throw new Error(
      "Invalid checkout site configuration."
    );
  }

  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  ) {
    throw new Error(
      "Invalid checkout site configuration."
    );
  }

  const isLocalhost =
    url.hostname === "localhost" ||
    url.hostname === "127.0.0.1";

  if (
    url.protocol !== "https:" &&
    !(
      url.protocol === "http:" &&
      isLocalhost &&
      process.env.VERCEL_ENV !== "production"
    )
  ) {
    throw new Error(
      "Checkout requires a secure site URL."
    );
  }

  return url.origin;
}

// --------------------------------------------------
// ORDER VALIDATION
// --------------------------------------------------

function validateStripeCheckoutOrder(
  order: StripeCheckoutOrder
): void {
  if (
    order.provider !== "stripe" ||
    order.country !== "AE" ||
    order.currency !== "AED"
  ) {
    throw new Error(
      "Unsupported Stripe payment configuration."
    );
  }

  if (
    typeof order.id !== "string" ||
    !UUID_RE.test(order.id)
  ) {
    throw new Error(
      "Invalid internal order identifier."
    );
  }

  if (
    typeof order.token !== "string" ||
    !TOKEN_RE.test(order.token)
  ) {
    throw new Error(
      "Invalid internal order token."
    );
  }

  if (
    !Number.isSafeInteger(order.amount) ||
    order.amount <= 0
  ) {
    throw new Error(
      "Invalid Stripe payment amount."
    );
  }

  // Validate against authoritative pricing.

  const expectedAmount = minorAmount(
    "AE",
    "prepaid"
  );

  if (
    order.amount !== expectedAmount ||
    order.currency !== prices.AE.currency
  ) {
    throw new Error(
      "Stripe payment pricing mismatch."
    );
  }

  if (order.email !== null) {
    if (
      typeof order.email !== "string" ||
      order.email.length > 254 ||
      !EMAIL_RE.test(order.email) ||
      order.email !== order.email.trim() ||
      order.email
        .toLowerCase()
        .endsWith("@deleted.invalid")
    ) {
      throw new Error(
        "Invalid Stripe customer email."
      );
    }
  }
}

// --------------------------------------------------
// CREATE STRIPE CHECKOUT SESSION
// --------------------------------------------------

export async function createStripeCheckoutSession(
  order: StripeCheckoutOrder
): Promise<StripeCheckoutSessionResult> {
  // --------------------------------------------------
  // 1. Enforce sandbox protection.
  // --------------------------------------------------

  assertStripeSandboxEnabled();

  // --------------------------------------------------
  // 2. Enforce UAE prepaid launch protection.
  //
  // Full implementation readiness will be enforced
  // by the payment dispatcher.
  // --------------------------------------------------

  if (
    process.env.PREPAID_ENABLED !== "true" ||
    process.env.PREPAID_AE_ENABLED !== "true"
  ) {
    throw new Error(
      "UAE prepaid checkout is unavailable."
    );
  }

  // --------------------------------------------------
  // 3. Validate the internal order.
  // --------------------------------------------------

  validateStripeCheckoutOrder(order);

  // --------------------------------------------------
  // 4. Validate the configured website origin.
  // --------------------------------------------------

  const siteOrigin =
    getCheckoutSiteOrigin();

  const orderUrl = new URL(
    `/order/${order.token}`,
    siteOrigin
  ).toString();

  // --------------------------------------------------
  // 5. Initialize Stripe.
  // --------------------------------------------------

  const stripe = getStripeClient();

  // --------------------------------------------------
  // 6. Create a hosted Checkout Session.
  //
  // Compatible with Stripe SDK 23.3.0
  // and API version 2026-11-18.endive.
  //
  // Returning to the order page never
  // confirms payment.
  // --------------------------------------------------

  const session =
    await stripe.checkout.sessions.create(
      {
        mode: "payment",

        // Restrict dynamically available payment
        // methods to card-based payments.

        allowed_payment_method_types: [
          "card",
        ],

        client_reference_id: order.id,

        success_url: orderUrl,

        cancel_url: orderUrl,

        ...(order.email !== null
          ? {
              customer_email: order.email,
            }
          : {}),

        line_items: [
          {
            quantity: 1,

            price_data: {
              currency: "aed",

              unit_amount: order.amount,

              product_data: {
                name: "ATS Resume Writing Service",

                description:
                  "Professional ATS-friendly resume writing service",
              },
            },
          },
        ],

        metadata: {
          order_id: order.id,
          country: "AE",
          currency: "AED",
          payment_option: "prepaid",
        },

        payment_intent_data: {
          metadata: {
            order_id: order.id,
            country: "AE",
            currency: "AED",
            payment_option: "prepaid",
          },
        },

        allow_promotion_codes: false,

        automatic_tax: {
          enabled: false,
        },
      },
      {
        idempotencyKey:
          `postingglobal-checkout-v1-${order.id}`,
      }
    );

  // --------------------------------------------------
  // 7. Validate the Stripe response.
  // --------------------------------------------------

  if (
    !session ||
    session.object !== "checkout.session" ||
    !isStripeCheckoutSessionId(session.id) ||
    session.livemode !== false ||
    session.mode !== "payment" ||
    session.status !== "open" ||
    session.payment_status !== "unpaid" ||
    session.currency !== "aed" ||
    session.amount_total !== order.amount ||
    session.client_reference_id !== order.id ||
    session.metadata?.order_id !== order.id ||
    session.metadata?.country !== "AE" ||
    session.metadata?.currency !== "AED" ||
    session.metadata?.payment_option !== "prepaid"
  ) {
    throw new Error(
      "Invalid Stripe Checkout Session response."
    );
  }

  // --------------------------------------------------
  // 8. Validate the returned payment methods.
  //
  // Reject unexpected payment method types.
  // --------------------------------------------------

  if (
    !Array.isArray(
      session.payment_method_types
    ) ||
    session.payment_method_types.length !== 1 ||
    session.payment_method_types[0] !== "card"
  ) {
    throw new Error(
      "Unexpected Stripe payment methods."
    );
  }

  // --------------------------------------------------
  // 9. Validate the hosted payment URL.
  // --------------------------------------------------

  if (
    !isStripeHostedCheckoutUrl(session.url)
  ) {
    throw new Error(
      "Invalid Stripe hosted checkout URL."
    );
  }

  // --------------------------------------------------
  // 10. Return validated session information.
  //
  // The caller must associate the session with
  // the local order before returning its URL
  // to the customer.
  // --------------------------------------------------

  return {
    sessionId: session.id,

    checkoutUrl: session.url,
  };
}