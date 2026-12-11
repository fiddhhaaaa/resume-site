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
  token: string;
  name: string;
  email: string;
  country: string;
  currency: string;
  amount: number;
  provider: string;
  provider_order_id: string | null;
  status: string;
};

type RazorpayOrder = {
  id: string;
  entity: string;
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string;
  status: string;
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
            "Payment retry is unavailable.",
        },
        503
      );
    }

    const { keyId } = getRazorpayConfig();

    if (
      !(await allow(
        req,
        "razorpay-retry",
        10,
        3600
      ))
    ) {
      return reply(
        {
          error:
            "Too many attempts. Please try again later.",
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

    const base = process.env.SITE_URL;

    if (!base) {
      throw new Error(
        "SITE_URL is not set"
      );
    }

    const sql = db();

    const rows = await sql<LocalOrder[]>`
      select
        id,
        token,
        name,
        email,
        country,
        currency,
        amount,
        provider,
        provider_order_id,
        status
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
            "Payment retry is unavailable for this order.",
        },
        400
      );
    }

    const orderUrl = new URL(
      "/order/" + order.token,
      base
    ).toString();

    if (
      COMPLETED_STATUSES.includes(
        order.status
      )
    ) {
      return reply(
        {
          status: "paid",
          url: orderUrl,
        },
        200
      );
    }

    if (order.status !== "pending") {
      return reply(
        {
          error:
            "This order cannot be retried. Please contact support.",
        },
        409
      );
    }

    if (
      !Number.isSafeInteger(order.amount) ||
      order.amount <= 0
    ) {
      return reply(
        {
          error:
            "Invalid order amount.",
        },
        409
      );
    }

    const orderId =
      order.provider_order_id;

    if (!isRazorpayOrderId(orderId)) {
      return reply(
        {
          error:
            "Payment information is unavailable. Please contact support.",
        },
        409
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

    let paymentInProgress = false;

    for (const payment of payments.items) {
      if (
        !isRazorpayPaymentId(payment.id) ||
        payment.order_id !== orderId
      ) {
        throw new Error(
          "Invalid Razorpay payment association"
        );
      }

      if (
        payment.status === "captured" &&
        payment.captured === true
      ) {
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
              status: "paid",
              url: orderUrl,
            },
            200
          );
        }

        return reply(
          {
            error:
              "An existing payment requires review. Please do not pay again.",
          },
          409
        );
      }

      if (payment.status !== "failed") {
        paymentInProgress = true;
      }
    }

    if (paymentInProgress) {
      return reply(
        {
          status: "pending",
          message:
            "An existing payment is being processed or requires review. Please do not pay again.",
          url: orderUrl,
        },
        202
      );
    }

    const remoteOrder =
      await razorpayRequest<RazorpayOrder>(
        "/orders/" + orderId,
        "GET"
      );

    if (
      remoteOrder.id !== orderId ||
      remoteOrder.entity !== "order" ||
      remoteOrder.amount !== order.amount ||
      remoteOrder.currency !== order.currency ||
      remoteOrder.receipt !== order.id
    ) {
      return reply(
        {
          error:
            "Order information requires manual review.",
        },
        409
      );
    }

    if (
      remoteOrder.status === "paid" ||
      remoteOrder.amount_paid > 0
    ) {
      return reply(
        {
          status: "pending",
          message:
            "Payment confirmation is pending. Please do not pay again.",
          url: orderUrl,
        },
        202
      );
    }

    if (
      !["created", "attempted"].includes(
        remoteOrder.status
      ) ||
      remoteOrder.amount_paid !== 0 ||
      remoteOrder.amount_due !== order.amount
    ) {
      return reply(
        {
          error:
            "This payment cannot be retried safely. Please contact support.",
        },
        409
      );
    }

    const latest = await sql<
      {
        status: string;
        provider_order_id: string | null;
      }[]
    >`
      select
        status,
        provider_order_id
      from orders
      where id = ${order.id}
      limit 1`;

    const current = latest[0];

    if (!current) {
      return reply(
        { error: "Order not found." },
        404
      );
    }

    if (
      COMPLETED_STATUSES.includes(
        current.status
      )
    ) {
      return reply(
        {
          status: "paid",
          url: orderUrl,
        },
        200
      );
    }

    if (
      current.status !== "pending" ||
      current.provider_order_id !== orderId
    ) {
      return reply(
        {
          error:
            "Order status has changed. Please refresh your order page.",
        },
        409
      );
    }

    return reply(
      {
        status: "retry",
        provider: "razorpay",
        keyId,
        orderId,
        amount: order.amount,
        currency: order.currency,
        name: order.name,
        email: order.email,
        url: orderUrl,
      },
      200
    );
  } catch (error) {
    console.error(
      "Razorpay retry error:",
      error instanceof Error
        ? error.message
        : "unknown"
    );

    return reply(
      {
        error:
          "Unable to retry payment right now. Please try again later.",
      },
      503
    );
  }
}