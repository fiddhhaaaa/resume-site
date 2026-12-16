import { getPaymentMode } from "@/lib/payments/payment-mode";

import { NextResponse } from "next/server";

import { allow } from "@/lib/rate-limit";

import {
  isPrepaidAvailable,
  isPaymentCheckoutAvailable,
} from "@/config/payment-availability";

import {
  canAccessPayAfterCheckout,
} from "@/lib/payments/pay-after-access";

import {
  getStripeModeConfig,
} from "@/lib/payments/stripe";

import {
  isStripeRecoveryToken,
  recoverStripePayment,
} from "@/lib/payments/stripe-recovery";

import {
  isStripeHostedCheckoutUrl,
} from "@/lib/payments/stripe-checkout";

import {
  readPaymentRequestBody,
} from "@/lib/payments/request-body";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const MAX_BODY_BYTES = 4096;

const RATE_LIMIT = 10;

const RATE_WINDOW_SECONDS = 3600;

// --------------------------------------------------
// SECURE RESPONSE HELPER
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
// CHECKOUT AVAILABILITY
//
// Require both explicit launch flags and
// implementation readiness.
//
// Never bypass the centralized availability
// configuration.
// --------------------------------------------------

function isStripeRetryAvailable(): boolean {
  return (
    (getPaymentMode("stripe") !== null) &&
    process.env.PREPAID_ENABLED === "true" &&
    process.env.PREPAID_AE_ENABLED === "true" &&
    isPrepaidAvailable("AE")
  );
}

// --------------------------------------------------
// STRIPE PAYMENT RETRY ENDPOINT
//
// This endpoint:
//
// - Resumes an existing Checkout Session.
// - Never creates a replacement session.
// - Never creates another local order.
// - Never creates or captures a payment.
// - Never changes the stored session association.
// - Never accepts customer-supplied payment IDs.
// - Requires checkout availability before
//   exposing an existing hosted checkout URL.
// --------------------------------------------------

export async function POST(req: Request) {
  try {
    // --------------------------------------------------
    // 1. Enforce Stripe sandbox restrictions.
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
    // --------------------------------------------------

    if (
      !(await allow(
        req,
        "stripe-retry",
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
    // 6. Accept only the private order token.
    //
    // Never accept:
    //
    // - Checkout Session IDs
    // - Payment Intent IDs
    // - Checkout URLs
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
    // 7. Recheck sandbox protection.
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
    // 8. Recover the existing payment.
    //
    // Reconciliation intentionally runs before
    // the payment option availability check.
    //
    // Existing successful payments must remain
    // recoverable even when new checkout is
    // disabled.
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
    // 10. Evaluate the recovery result.
    // --------------------------------------------------

    switch (result.status) {
      // ------------------------------------------------
      // Existing payment already confirmed.
      //
      // Never offer another payment attempt.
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
      // Payment processing or unresolved
      // payment association.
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
      // Expired Checkout Session.
      //
      // Never create a replacement automatically.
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
      // Missing or privacy-deleted order.
      // ------------------------------------------------

      case "not_found":
        return reply(
          {
            error: "Order not found.",
          },
          404
        );

      // ------------------------------------------------
      // Invalid payment association.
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
      // Existing open and unpaid Checkout Session.
      // ------------------------------------------------

      case "open": {
        // ----------------------------------------------
        // 11. Enforce checkout availability.
        //
        // Both launch flags and implementation
        // readiness must allow the stored payment option.
        // ----------------------------------------------

        if (result.paymentOption === "pay_after") {
          if (
            !(getPaymentMode("stripe") !== null) ||
            !isPaymentCheckoutAvailable(
              "AE",
              "pay_after"
            )
          ) {
            return reply(
              {
                error:
                  "Payment checkout is currently unavailable.",
              },
              503
            );
          }

          const permitted =
            await canAccessPayAfterCheckout({
              token,
              provider: "stripe",
              providerOrderId:
                result.sessionId,
            });

          if (!permitted) {
            return reply(
              {
                verified: false,
                error:
                  "This payment requires review. Please contact support.",
              },
              409
            );
          }

          // Availability may have changed while
          // the database access check was running.

          if (
            !(getPaymentMode("stripe") !== null) ||
            !isPaymentCheckoutAvailable(
              "AE",
              "pay_after"
            )
          ) {
            return reply(
              {
                error:
                  "Payment checkout is currently unavailable.",
              },
              503
            );
          }
        } else if (
          result.paymentOption !== undefined ||
          !isStripeRetryAvailable()
        ) {
          return reply(
            {
              error:
                "Payment checkout is currently unavailable.",
            },
            503
          );
        }

        // ----------------------------------------------
        // 12. Validate the hosted checkout URL again.
        //
        // Never redirect to an arbitrary external
        // website or customer-supplied URL.
        // ----------------------------------------------

        if (
          !isStripeHostedCheckoutUrl(
            result.checkoutUrl
          )
        ) {
          return reply(
            {
              verified: false,

              error:
                "Unable to resume this payment session. Please contact support.",
            },
            409
          );
        }

        // ----------------------------------------------
        // 13. Return the existing checkout URL.
        //
        // Do not expose internal Stripe identifiers
        // or private customer information.
        //
        // The client must validate the URL before
        // redirecting the customer.
        // ----------------------------------------------

        return reply(
          {
            provider: "stripe",

            verified: false,

            status: "open",

            checkoutUrl:
              result.checkoutUrl,
          },
          200
        );
      }

      // ------------------------------------------------
      // Unexpected recovery result.
      // ------------------------------------------------

      default:
        throw new Error(
          "Unexpected Stripe recovery result."
        );
    }
  } catch {
    // --------------------------------------------------
    // 14. Handle unexpected failures safely.
    //
    // Never expose credentials, private tokens,
    // raw Stripe responses or database errors.
    // --------------------------------------------------

    console.error(
      "Stripe payment retry failed."
    );

    return reply(
      {
        error:
          "Unable to resume payment. Please try again later.",
      },
      503
    );
  }
}
