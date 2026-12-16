import { getPaymentMode, requirePaymentMode } from "@/lib/payments/payment-mode";
import { NextResponse } from "next/server";
import { allow } from "@/lib/rate-limit";

import {
  getRazorpayModeConfig,
} from "@/lib/payments/razorpay";

import {
  isRazorpayOrderId,
  isRazorpayPaymentId,
  verifyCheckoutSignature,
  confirmRazorpayPayment,
} from "@/lib/payments/razorpay-verification";

import {
  readPaymentRequestBody,
} from "@/lib/payments/request-body";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const MAX_BODY_BYTES = 4096;

const RATE_LIMIT = 30;

const RATE_WINDOW_SECONDS = 3600;

// --------------------------------------------------
// RESPONSE HELPER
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
// PAYMENT VERIFICATION ENDPOINT
// --------------------------------------------------

export async function POST(req: Request) {
  try {
    // --------------------------------------------------
    // 1. Enforce sandbox environment protection.
    //
    // Existing payment verification must
    // remain independent of prepaid
    // customer launch flags.
    // --------------------------------------------------

    if (!(getPaymentMode("razorpay") !== null)) {
      return reply(
        {
          error:
            "Payment verification unavailable.",
        },
        503
      );
    }

    // Validate sandbox credentials before
    // performing payment operations.

    getRazorpayModeConfig();

    // --------------------------------------------------
    // 2. Validate the browser request origin.
    //
    // Only the configured website may
    // submit checkout verification requests.
    //
    // Server-to-server webhook requests
    // use a separate endpoint.
    // --------------------------------------------------

    const base = process.env.SITE_URL;

    if (!base) {
      throw new Error(
        "SITE_URL is not set"
      );
    }

    const expectedOrigin =
      new URL(base).origin;

    if (
      req.headers.get("origin") !==
      expectedOrigin
    ) {
      return reply(
        {
          error:
            "Invalid payment verification request.",
        },
        403
      );
    }

    // --------------------------------------------------
    // 3. Apply strict rate limiting.
    //
    // If rate-limit storage is unavailable,
    // reject the request instead of allowing
    // unrestricted verification attempts.
    // --------------------------------------------------

    const permitted = await allow(
      req,
      "razorpay-verify",
      RATE_LIMIT,
      RATE_WINDOW_SECONDS,
      {
        failClosed: true,
      }
    );

    if (!permitted) {
      return reply(
        {
          error:
            "Too many verification attempts.",
        },
        429
      );
    }

    // --------------------------------------------------
    // 4. Read and validate the request body.
    //
    // The shared utility validates:
    //
    // - JSON content type
    // - Declared content length
    // - Maximum request size
    // - Actual request length
    // - UTF-8 encoding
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
    // 5. Parse the validated JSON body.
    // --------------------------------------------------

    let body: Record<string, unknown>;

    try {
      const parsed: unknown =
        JSON.parse(requestBody.raw);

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

      body =
        parsed as Record<string, unknown>;
    } catch {
      return reply(
        {
          error: "Invalid request.",
        },
        400
      );
    }

    // --------------------------------------------------
    // 6. Extract payment identifiers.
    //
    // Do not trust payment amounts,
    // currencies or payment statuses
    // supplied by the browser.
    // --------------------------------------------------

    const orderId =
      body.razorpay_order_id;

    const paymentId =
      body.razorpay_payment_id;

    const signature =
      body.razorpay_signature;

    // --------------------------------------------------
    // 7. Validate payment identifiers.
    // --------------------------------------------------

    if (
      !isRazorpayOrderId(orderId) ||
      !isRazorpayPaymentId(paymentId)
    ) {
      return reply(
        {
          error:
            "Invalid payment details.",
        },
        400
      );
    }

    // --------------------------------------------------
    // 8. Validate checkout signature.
    //
    // A browser callback alone is not
    // sufficient proof of payment.
    // --------------------------------------------------

    if (
      !verifyCheckoutSignature(
        orderId,
        paymentId,
        signature
      )
    ) {
      return reply(
        {
          error:
            "Invalid payment signature.",
        },
        400
      );
    }

    // --------------------------------------------------
    // 9. Confirm payment server-side.
    //
    // The centralized verification logic
    // checks the stored order and retrieves
    // the actual payment from Razorpay
    // when confirmation is required.
    //
    // Existing recorded payments are
    // handled idempotently.
    // --------------------------------------------------

    const result =
      await confirmRazorpayPayment(
        orderId,
        paymentId
      );

    // --------------------------------------------------
    // 10. Handle confirmed payments.
    // --------------------------------------------------

    if (
      result === "paid" ||
      result === "already_paid"
    ) {
      return reply(
        {
          verified: true,
          status: "paid",
        },
        200
      );
    }

    // --------------------------------------------------
    // 11. Handle payments awaiting capture.
    // --------------------------------------------------

    if (result === "pending") {
      return reply(
        {
          verified: false,
          status: "pending",
        },
        202
      );
    }

    // --------------------------------------------------
    // 12. Reject unverified payments.
    // --------------------------------------------------

    return reply(
      {
        verified: false,
        error:
          "Payment could not be verified.",
      },
      400
    );
  } catch {
    // Never log payment credentials,
    // customer information, signatures,
    // private tokens or raw request bodies.

    console.error(
      "Razorpay payment verification failed."
    );

    return reply(
      {
        error:
          "Payment confirmation is temporarily unavailable.",
      },
      503
    );
  }
}