import { NextResponse } from "next/server";

import {
  isRazorpaySandboxEnabled,
  getRazorpayConfig,
} from "@/lib/payments/razorpay";

import {
  verifyWebhookSignature,
  isRazorpayOrderId,
  isRazorpayPaymentId,
  confirmRazorpayPayment,
} from "@/lib/payments/razorpay-verification";

function reply(
  body: Record<string, unknown>,
  status: number
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

type RazorpayEvent = {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
      };
    };
  };
};

export async function POST(req: Request) {
  try {
    if (!isRazorpaySandboxEnabled()) {
      return reply(
        {
          error:
            "Webhook unavailable.",
        },
        503
      );
    }

    getRazorpayConfig();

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

    const rawBody = await req.text();

    if (
      Buffer.byteLength(rawBody) >
      256 * 1024
    ) {
      return reply(
        {
          error:
            "Payload too large.",
        },
        413
      );
    }

    // Verify the original body before parsing.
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

    let event: RazorpayEvent;

    try {
      const parsed = JSON.parse(rawBody);

      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed) ||
        typeof parsed.event !== "string"
      ) {
        return reply(
          {
            error:
              "Invalid webhook payload.",
          },
          400
        );
      }

      event = parsed;
    } catch {
      return reply(
        {
          error:
            "Invalid webhook payload.",
        },
        400
      );
    }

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

    const result =
      await confirmRazorpayPayment(
        orderId,
        paymentId
      );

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

    if (result === "not_found") {
      // This may belong to another application
      // using the same Razorpay account.
      return reply(
        {
          received: true,
          ignored: true,
        },
        200
      );
    }

    if (result === "pending") {
      return reply(
        {
          error:
            "Capture confirmation pending.",
        },
        503
      );
    }

    console.error(
      "Razorpay webhook payment mismatch"
    );

    return reply(
      {
        error:
          "Payment verification failed.",
      },
      400
    );
  } catch (error) {
    console.error(
      "Razorpay webhook error:",
      error instanceof Error
        ? error.message
        : "unknown"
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