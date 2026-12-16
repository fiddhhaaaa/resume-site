import { getPaymentMode } from "@/lib/payments/payment-mode";

import { NextResponse } from "next/server";

import { allow } from "@/lib/rate-limit";

import {
  getStripeModeConfig,
} from "@/lib/payments/stripe";

import {
  isStripeRecoveryToken,
  recoverStripePayment,
} from "@/lib/payments/stripe-recovery";

import {
  readPaymentRequestBody,
} from "@/lib/payments/request-body";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const MAX_BODY_BYTES = 4096;

const RATE_LIMIT = 15;

const RATE_WINDOW_SECONDS = 3600;

// --------------------------------------------------
// RESPONSE HELPER
//
// Payment recovery responses must never be cached.
// --------------------------------------------------

function reply(
  body: Record<string, unknown>,
  status: number
) {
  return NextResponse.json(body, {
    status,

    headers: {
      "Cache-Control": "no-store",

      "Referrer-Policy": "no-referrer",

      "X-Content-Type-Options": "nosniff",
    },
  });
}

// --------------------------------------------------
// SITE ORIGIN VALIDATION
// --------------------------------------------------

function getExpectedOrigin(): string {
  const base = process.env.SITE_URL;

  if (!base) {
    throw new Error(
      "SITE_URL is not configured."
    );
  }

  const url = new URL(base);

  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  ) {
    throw new Error(
      "Invalid site configuration."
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
      "Invalid site protocol."
    );
  }

  return url.origin;
}

// --------------------------------------------------
// STRIPE PAYMENT RECONCILIATION ENDPOINT
//
// This endpoint:
//
// - Never creates a Checkout Session.
// - Never creates or captures a payment.
// - Never exposes a hosted checkout URL.
// - Never accepts a customer-supplied payment ID.
// - Never trusts browser payment success claims.
// - Remains independent of prepaid launch flags.
// --------------------------------------------------

export async function POST(req: Request) {
  try {
    // --------------------------------------------------
    // 1. Enforce sandbox-only restrictions.
    //
    // Existing payment recovery is independent
    // of new checkout launch availability.
    // --------------------------------------------------

    if (!(getPaymentMode("stripe") !== null)) {
      return reply(
        {
          error:
            "Payment recovery is unavailable.",
        },
        503
      );
    }

    getStripeModeConfig();

    // --------------------------------------------------
    // 2. Validate the request origin.
    // --------------------------------------------------

    const expectedOrigin =
      getExpectedOrigin();

    if (
      req.headers.get("origin") !==
      expectedOrigin
    ) {
      return reply(
        {
          error:
            "Invalid payment recovery request.",
        },
        403
      );
    }

    // --------------------------------------------------
    // 3. Apply strict rate limiting.
    //
    // Fail closed if the rate limiter
    // cannot safely evaluate the request.
    // --------------------------------------------------

    if (
      !(await allow(
        req,
        "stripe-reconcile",
        RATE_LIMIT,
        RATE_WINDOW_SECONDS,
        {
          failClosed: true,
        }
      ))
    ) {
      return reply(
        {
          error:
            "Too many requests. Please try again later.",
        },
        429
      );
    }

    // --------------------------------------------------
    // 4. Validate and read the request body.
    //
    // Shared payment request protection:
    //
    // - JSON content type
    // - Maximum request size
    // - Valid content length
    // - Actual byte count validation
    // - Strict UTF-8 decoding
    // --------------------------------------------------

    const requestBody =
      await readPaymentRequestBody(
        req,
        MAX_BODY_BYTES
      );

    if (!requestBody.ok) {
      return reply(
        {
          error: requestBody.error,
        },
        requestBody.status
      );
    }

    // --------------------------------------------------
    // 5. Parse the JSON request.
    // --------------------------------------------------

    let body: Record<string, unknown>;

    try {
      const parsed = JSON.parse(
        requestBody.raw
      );

      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed)
      ) {
        return reply(
          {
            error: "Invalid request.",
          },
          400
        );
      }

      body = parsed;
    } catch {
      return reply(
        {
          error: "Invalid request.",
        },
        400
      );
    }

    // --------------------------------------------------
    // 6. Validate the private order token.
    //
    // The token is the only accepted input.
    //
    // Never accept customer-supplied:
    //
    // - Payment Intent IDs
    // - Checkout Session IDs
    // - Payment amounts
    // - Currency values
    // - Payment status claims
    // --------------------------------------------------

    if (
      Object.keys(body).length !== 1 ||
      !Object.prototype.hasOwnProperty.call(
        body,
        "token"
      )
    ) {
      return reply(
        {
          error: "Invalid request.",
        },
        400
      );
    }

    const token = body.token;

    if (!isStripeRecoveryToken(token)) {
      return reply(
        {
          error:
            "Invalid order reference.",
        },
        400
      );
    }

    // --------------------------------------------------
    // 7. Recheck sandbox availability.
    // --------------------------------------------------

    if (!(getPaymentMode("stripe") !== null)) {
      return reply(
        {
          error:
            "Payment recovery is unavailable.",
        },
        503
      );
    }

    // --------------------------------------------------
    // 8. Recover the existing Stripe payment.
    //
    // The recovery service:
    //
    // - Retrieves the active local order
    // - Excludes privacy-deleted orders
    // - Validates the stored payment association
    // - Retrieves authenticated Stripe information
    // - Reuses the existing confirmation service
    // - Rechecks the local order
    // --------------------------------------------------

    const result =
      await recoverStripePayment(token);

    // --------------------------------------------------
    // 9. Recheck sandbox protection before
    // returning payment information.
    // --------------------------------------------------

    if (!(getPaymentMode("stripe") !== null)) {
      return reply(
        {
          error:
            "Payment recovery is unavailable.",
        },
        503
      );
    }

    // --------------------------------------------------
    // 10. Return a minimal customer-safe response.
    //
    // Never return the complete recovery result
    // because it may contain a hosted checkout URL
    // and a Stripe Checkout Session identifier.
    // --------------------------------------------------

    switch (result.status) {
      // ------------------------------------------------
      // Confirmed payment
      // ------------------------------------------------

      case "paid":
        return reply(
          {
            verified: true,

            status: result.orderStatus,
          },
          200
        );

      // ------------------------------------------------
      // Existing open and unpaid session
      //
      // Do not expose the hosted checkout URL.
      // The separate retry endpoint will enforce
      // new-payment availability.
      // ------------------------------------------------

      case "open":
        return reply(
          {
            verified: false,

            status: "pending",

            message:
              "Your payment has not been confirmed. If money was deducted, please do not pay again.",
          },
          202
        );

      // ------------------------------------------------
      // Payment processing or unresolved
      // payment association
      // ------------------------------------------------

      case "pending":
        return reply(
          {
            verified: false,

            status: "pending",

            message:
              "Payment confirmation is not available yet. Please check again later. If money was deducted, do not pay again.",
          },
          202
        );

      // ------------------------------------------------
      // Expired Checkout Session
      //
      // Never automatically create a replacement.
      // ------------------------------------------------

      case "expired":
        return reply(
          {
            verified: false,

            status: "expired",

            error:
              "Your payment session has expired. Please contact support before making another payment.",
          },
          409
        );

      // ------------------------------------------------
      // Missing or privacy-deleted order
      //
      // Use the same response to avoid revealing
      // whether a customer requested deletion.
      // ------------------------------------------------

      case "not_found":
        return reply(
          {
            error: "Order not found.",
          },
          404
        );

      // ------------------------------------------------
      // Invalid or inconsistent payment association
      // ------------------------------------------------

      case "invalid":
        return reply(
          {
            verified: false,

            error:
              "This order requires manual payment review. Please contact support before paying again.",
          },
          409
        );

      // ------------------------------------------------
      // Unexpected recovery result
      // ------------------------------------------------

      default:
        throw new Error(
          "Unexpected Stripe recovery result."
        );
    }
  } catch {
    // --------------------------------------------------
    // 11. Handle unexpected failures safely.
    //
    // Never expose:
    //
    // - Stripe credentials
    // - Private order tokens
    // - Customer information
    // - Database errors
    // - Raw Stripe API responses
    // --------------------------------------------------

    console.error(
      "Stripe payment reconciliation failed."
    );

    return reply(
      {
        error:
          "Unable to check payment status. Please try again later.",
      },
      503
    );
  }
}
