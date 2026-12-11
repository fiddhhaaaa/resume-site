import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { allow } from "@/lib/rate-limit";

import {
  isRazorpaySandboxEnabled,
  getRazorpayConfig,
  razorpayRequest,
} from "@/lib/payments/razorpay";

import {
  isRazorpayOrderId,
  isRazorpayPaymentId,
  confirmRazorpayPayment,
} from "@/lib/payments/razorpay-verification";

const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

const COMPLETED_STATUSES = [
  "paid",
  "submitted",
  "in_progress",
  "delivered",
];

type LocalOrder = {
  id: string;
  status: string;
  provider: string;
  provider_order_id: string | null;
  country: string;
  currency: string;
};

type RazorpayPayment = {
  id: string;
  order_id: string;
  status: string;
  captured: boolean;
};

type RazorpayPaymentsResponse = {
  entity: string;
  count: number;
  items: RazorpayPayment[];
};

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
            "Payment recovery is unavailable.",
        },
        503
      );
    }

    getRazorpayConfig();

    if (
      !(await allow(
        req,
        "razorpay-reconcile",
        15,
        3600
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

    const token = body.token;

    if (
      typeof token !== "string" ||
      !TOKEN_RE.test(token)
    ) {
      return reply(
        {
          error:
            "Invalid order reference.",
        },
        400
      );
    }

    const sql = db();

    const rows = await sql<LocalOrder[]>`
      select
        id,
        status,
        provider,
        provider_order_id,
        country,
        currency
      from orders
      where token = ${token}
      limit 1`;

    const order = rows[0];

    if (!order) {
      return reply(
        { error: "Order not found." },
        404
      );
    }

    if (
      order.provider !== "razorpay" ||
      order.country !== "IN" ||
      order.currency !== "INR"
    ) {
      return reply(
        {
          error:
            "Payment recovery is unavailable for this order.",
        },
        400
      );
    }

    if (
      COMPLETED_STATUSES.includes(
        order.status
      )
    ) {
      return reply(
        {
          verified: true,
          status: order.status,
        },
        200
      );
    }

    if (order.status !== "pending") {
      return reply(
        {
          verified: false,
          error:
            "Please contact support regarding this order.",
        },
        409
      );
    }

    const orderId =
      order.provider_order_id;

    if (!isRazorpayOrderId(orderId)) {
      return reply(
        {
          verified: false,
          status: "pending",
          message:
            "Payment information is not available yet.",
        },
        202
      );
    }

    const payments =
      await razorpayRequest<RazorpayPaymentsResponse>(
        "/orders/" + orderId + "/payments",
        "GET"
      );

    if (
      payments.entity !== "collection" ||
      !Array.isArray(payments.items)
    ) {
      throw new Error(
        "Invalid Razorpay payments response"
      );
    }

    for (const payment of payments.items) {
      if (
        !isRazorpayPaymentId(payment.id) ||
        payment.order_id !== orderId ||
        payment.status !== "captured" ||
        payment.captured !== true
      ) {
        continue;
      }

      const result =
        await confirmRazorpayPayment(
          orderId,
          payment.id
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

      if (result === "invalid") {
        return reply(
          {
            verified: false,
            error:
              "Payment requires manual review. Please contact support.",
          },
          409
        );
      }
    }

    return reply(
      {
        verified: false,
        status: "pending",
        message:
          "Payment has not been confirmed yet.",
      },
      202
    );
  } catch (error) {
    console.error(
      "Razorpay reconciliation error:",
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