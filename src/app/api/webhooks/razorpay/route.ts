import { getPaymentMode } from "@/lib/payments/payment-mode";

import { NextResponse } from "next/server";

import {

  getRazorpayModeConfig,
} from "@/lib/payments/razorpay";

import {
  verifyWebhookSignature,
  isRazorpayOrderId,
  isRazorpayPaymentId,
  confirmRazorpayPayment,
} from "@/lib/payments/razorpay-verification";

import {
  readPaymentRequestBody,
} from "@/lib/payments/request-body";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const MAX_BODY_BYTES = 256 * 1024;

const SIGNATURE_RE = /^[a-fA-F0-9]{64}$/;

// --------------------------------------------------
// TYPES
// --------------------------------------------------

type RazorpayEvent = {
  event: string;

  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
      };
    };
  };
};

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
// RAZORPAY WEBHOOK ENDPOINT
// --------------------------------------------------

export async function POST(req: Request) {
  try {
    // --------------------------------------------------
    // 1. Enforce sandbox environment protection.
    //
    // Webhook processing must remain
    // independent of customer payment
    // launch availability.
    //
    // Live Razorpay processing is not
    // implemented or approved for launch.
    // --------------------------------------------------

    if (getPaymentMode("razorpay") === null) {
      return reply(
        {
          error:
            "Webhook unavailable.",
        },
        503
      );
    }

    // Validate the configured sandbox
    // payment credentials.

    getRazorpayModeConfig();

    // --------------------------------------------------
    // 2. Validate the webhook signature header.
    //
    // Razorpay webhook signatures use
    // HMAC-SHA256 hexadecimal values.
    //
    // Reject missing or malformed signatures
    // before reading the request body.
    // --------------------------------------------------

    const signature = req.headers.get(
      "x-razorpay-signature"
    );

    if (!signature) {
      return reply(
        {
          error:
            "Missing webhook signature.",
        },
        400
      );
    }

    if (!SIGNATURE_RE.test(signature)) {
      return reply(
        {
          error:
            "Invalid webhook signature.",
        },
        400
      );
    }

    // --------------------------------------------------
    // 3. Read the original request body.
    //
    // The shared utility validates:
    //
    // - JSON content type
    // - Declared content length
    // - Maximum request size
    // - Actual request length
    // - UTF-8 encoding
    //
    // The original valid UTF-8 text is
    // preserved without JSON reserialization.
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

    const rawBody = requestBody.raw;

    // --------------------------------------------------
    // 4. Verify the original webhook body.
    //
    // Never parse, modify or reserialize
    // the JSON before signature verification.
    //
    // Signature verification authenticates
    // the incoming Razorpay notification.
    // --------------------------------------------------

    if (
      !verifyWebhookSignature(
        rawBody,
        signature
      )
    ) {
      return reply(
        {
          error:
            "Invalid webhook signature.",
        },
        400
      );
    }

    // --------------------------------------------------
    // 5. Parse the authenticated JSON payload.
    // --------------------------------------------------

    let event: RazorpayEvent;

    try {
      const parsed = JSON.parse(rawBody);

      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed) ||
        typeof parsed.event !== "string" ||
        parsed.event.length === 0
      ) {
        return reply(
          {
            error:
              "Invalid webhook payload.",
          },
          400
        );
      }

      event = parsed as RazorpayEvent;
    } catch {
      return reply(
        {
          error:
            "Invalid webhook payload.",
        },
        400
      );
    }

    // --------------------------------------------------
    // 6. Process captured payment events only.
    //
    // Other authenticated event types
    // are acknowledged without changing
    // local payment records.
    // --------------------------------------------------

    if (
      event.event !== "payment.captured"
    ) {
      return reply(
        {
          received: true,
          ignored: true,
        },
        200
      );
    }

    // --------------------------------------------------
    // 7. Extract payment identifiers.
    //
    // Do not trust webhook amounts,
    // currencies or payment statuses
    // as the sole evidence of payment.
    // --------------------------------------------------

    const payment =
      event.payload?.payment?.entity;

    const paymentId = payment?.id;

    const orderId = payment?.order_id;

    if (
      !isRazorpayPaymentId(paymentId) ||
      !isRazorpayOrderId(orderId)
    ) {
      return reply(
        {
          error:
            "Invalid payment identifiers.",
        },
        400
      );
    }

    // --------------------------------------------------
    // 8. Confirm payment server-side.
    //
    // The centralized confirmation logic
    // validates the local order and actual
    // Razorpay payment information.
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
    // 9. Acknowledge confirmed payments.
    // --------------------------------------------------

    if (
      result === "paid" ||
      result === "already_paid"
    ) {
      return reply(
        {
          received: true,
          status: "paid",
        },
        200
      );
    }

    // --------------------------------------------------
    // 10. Handle unknown orders.
    //
    // The payment may belong to another
    // application using the same Razorpay
    // account.
    //
    // Preserve the existing behaviour.
    // --------------------------------------------------

    if (result === "not_found") {
      return reply(
        {
          received: true,
          ignored: true,
        },
        200
      );
    }

    // --------------------------------------------------
    // 11. Handle payments awaiting confirmation.
    //
    // Do not acknowledge successful
    // processing until the payment
    // has been confirmed.
    // --------------------------------------------------

    if (result === "pending") {
      return reply(
        {
          error:
            "Capture confirmation pending.",
        },
        503
      );
    }

    // --------------------------------------------------
    // 12. Reject payment mismatches.
    // --------------------------------------------------

    console.error(
      "Razorpay webhook payment mismatch."
    );

    return reply(
      {
        error:
          "Payment verification failed.",
      },
      400
    );
  } catch {
    // Never log raw webhook payloads,
    // customer information, signatures,
    // payment secrets or private tokens.

    console.error(
      "Razorpay webhook processing failed."
    );

    return reply(
      {
        error:
          "Webhook processing unavailable.",
      },
      503
    );
  }
}