import { NextResponse } from "next/server";
import { allow } from "@/lib/rate-limit";

import {
  isRazorpaySandboxEnabled,
  getRazorpayConfig,
} from "@/lib/payments/razorpay";

import {
  isRazorpayOrderId,
  isRazorpayPaymentId,
  verifyCheckoutSignature,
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

export async function POST(req: Request) {
  try {
    if (!isRazorpaySandboxEnabled()) {
      return reply(
        {
          error:
            "Payment verification unavailable.",
        },
        503
      );
    }

    getRazorpayConfig();

    if (
      !(await allow(
        req,
        "razorpay-verify",
        30,
        3600
      ))
    ) {
      return reply(
        {
          error:
            "Too many verification attempts.",
        },
        429
      );
    }

    const raw = await req.text();

    if (Buffer.byteLength(raw) > 4096) {
      return reply(
        { error: "Invalid request." },
        413
      );
    }

    let body: Record<string, unknown>;

    try {
      const parsed = JSON.parse(raw);

      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed)
      ) {
        return reply(
          { error: "Invalid request." },
          400
        );
      }

      body = parsed;
    } catch {
      return reply(
        { error: "Invalid request." },
        400
      );
    }

    const orderId =
      body.razorpay_order_id;

    const paymentId =
      body.razorpay_payment_id;

    const signature =
      body.razorpay_signature;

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
          verified: true,
          status: "paid",
        },
        200
      );
    }

    if (result === "pending") {
      return reply(
        {
          verified: false,
          status: "pending",
        },
        202
      );
    }

    return reply(
      {
        verified: false,
        error:
          "Payment could not be verified.",
      },
      400
    );
  } catch (error) {
    console.error(
      "Razorpay verification error:",
      error instanceof Error
        ? error.message
        : "unknown"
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