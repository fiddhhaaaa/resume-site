import { getPaymentMode, requirePaymentMode } from "@/lib/payments/payment-mode";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { allow } from "@/lib/rate-limit";

import {
  isPrepaidAvailable,
  isPaymentCheckoutAvailable,
} from "@/config/payment-availability";

import {
  canAccessPayAfterCheckout,
} from "@/lib/payments/pay-after-access";

import {
  getRazorpayModeConfig,
  razorpayModeRequest,
} from "@/lib/payments/razorpay";

import {
  isRazorpayOrderId,
  isRazorpayPaymentId,
  confirmRazorpayPayment,
} from "@/lib/payments/razorpay-verification";

const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

const MAX_BODY_BYTES = 4096;

const COMPLETED_STATUSES = [
  "paid",
  "submitted",
  "in_progress",
  "delivered",
];

// --------------------------------------------------
// TYPES
// --------------------------------------------------

type LocalOrder = {
  id: string;
  token: string;
  name: string;
  email: string | null;
  phone_number: string | null;
  country: string;
  currency: string;
  amount: number;
  payment_option: string;
  provider: string;
  payment_mode: string | null;
  provider_order_id: string | null;
  provider_ref: string | null;
  status: string;
  paid_at: Date | string | null;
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
// ORDER VALIDATION
// --------------------------------------------------

function isDeletedOrder(
  order: LocalOrder
): boolean {
  return (
    typeof order.email === "string" &&
    order.email
      .toLowerCase()
      .endsWith("@deleted.invalid")
  );
}

function isEligibleProvider(
  order: LocalOrder
): boolean {
  return (
    order.provider === "razorpay" &&
    order.payment_mode === requirePaymentMode("razorpay") &&
    order.country === "IN" &&
    order.currency === "INR"
  );
}

function isConfirmedOrder(
  order: LocalOrder
): boolean {
  return (
    isEligibleProvider(order) &&
    order.paid_at !== null &&
    isRazorpayOrderId(
      order.provider_order_id
    ) &&
    isRazorpayPaymentId(
      order.provider_ref
    ) &&
    Number.isSafeInteger(order.amount) &&
    order.amount > 0 &&
    COMPLETED_STATUSES.includes(
      order.status
    )
  );
}

function isPendingOrder(
  order: LocalOrder
): boolean {
  return (
    order.status === "pending" &&
    order.paid_at === null &&
    order.provider_ref === null
  );
}

function matchesOriginalOrder(
  original: LocalOrder,
  current: LocalOrder
): boolean {
  return (
    current.id === original.id &&
    current.token === original.token &&
    isEligibleProvider(current) &&
    current.provider === original.provider &&
    current.payment_mode === original.payment_mode &&
    current.country === original.country &&
    current.currency === original.currency &&
    current.amount === original.amount &&
    current.payment_option === original.payment_option &&
    current.provider_order_id ===
      original.provider_order_id
  );
}

// --------------------------------------------------
// DATABASE LOOKUP
// --------------------------------------------------

async function findOrder(
  token: string
): Promise<LocalOrder | null> {
  const sql = db();

  const rows = await sql<LocalOrder[]>`
    select
      id,
      token,
      name,
      email,
      phone_number,
      country,
      currency,
      amount,
      payment_option,
      provider,
      payment_mode,
      provider_order_id,
      provider_ref,
      status,
      paid_at

    from public.orders

    where token = ${token}
      and provider = 'razorpay'
      and payment_mode = ${requirePaymentMode("razorpay")}

    limit 1
  `;

  return rows[0] ?? null;
}

// --------------------------------------------------
// PAYMENT RETRY ENDPOINT
// --------------------------------------------------

export async function POST(req: Request) {
  try {
    // --------------------------------------------------
    // 1. Preserve sandbox-only restrictions.
    // --------------------------------------------------

    if (!(getPaymentMode("razorpay") !== null)) {
      return reply(
        {
          error:
            "Payment retry is unavailable.",
        },
        503
      );
    }

    const { keyId } = getRazorpayModeConfig();

    // --------------------------------------------------
    // 2. Validate the request origin.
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
            "Invalid payment retry request.",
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
        "razorpay-retry",
        10,
        3600,
        {
          failClosed: true,
        }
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

    // --------------------------------------------------
    // 4. Validate request content type.
    // --------------------------------------------------

    const contentType =
      req.headers.get("content-type") ?? "";

    if (
      contentType
        .split(";")[0]
        .trim()
        .toLowerCase() !==
      "application/json"
    ) {
      return reply(
        {
          error:
            "Invalid request format.",
        },
        415
      );
    }

    // --------------------------------------------------
    // 5. Limit the request body size.
    // --------------------------------------------------

    const contentLength =
      req.headers.get("content-length");

    if (contentLength !== null) {
      if (
        !/^\d+$/.test(contentLength) ||
        !Number.isSafeInteger(
          Number(contentLength)
        )
      ) {
        return reply(
          {
            error:
              "Invalid request length.",
          },
          400
        );
      }

      if (
        Number(contentLength) >
        MAX_BODY_BYTES
      ) {
        return reply(
          {
            error:
              "Request is too large.",
          },
          413
        );
      }
    }

    const reader = req.body?.getReader();

    if (!reader) {
      return reply(
        {
          error: "Invalid request.",
        },
        400
      );
    }

    const chunks: Uint8Array[] = [];

    let receivedBytes = 0;

    try {
      while (true) {
        const { done, value } =
          await reader.read();

        if (done) {
          break;
        }

        receivedBytes += value.byteLength;

        if (
          receivedBytes > MAX_BODY_BYTES
        ) {
          await reader.cancel().catch(
            () => undefined
          );

          return reply(
            {
              error:
                "Request is too large.",
            },
            413
          );
        }

        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    if (
      contentLength !== null &&
      Number(contentLength) !== receivedBytes
    ) {
      return reply(
        {
          error:
            "Invalid request length.",
        },
        400
      );
    }

    const raw = Buffer.concat(
      chunks
    ).toString("utf8");

    // --------------------------------------------------
    // 6. Parse the request.
    // --------------------------------------------------

    let body: Record<string, unknown>;

    try {
      const parsed = JSON.parse(raw);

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
    // 7. Validate the private order token.
    // --------------------------------------------------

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

    // --------------------------------------------------
    // 8. Retrieve the existing order.
    // --------------------------------------------------

    const order = await findOrder(token);

    if (
      !order ||
      isDeletedOrder(order)
    ) {
      return reply(
        {
          error: "Order not found.",
        },
        404
      );
    }

    if (!isEligibleProvider(order)) {
      return reply(
        {
          error:
            "Payment retry is unavailable for this order.",
        },
        400
      );
    }

    const orderUrl = new URL(
      `/order/${order.token}`,
      base
    ).toString();

    // --------------------------------------------------
    // 9. Check whether payment has
    // already been confirmed.
    //
    // A confirmed order must have:
    // - A completed service status
    // - A recorded payment timestamp
    // - A valid Razorpay order ID
    // - A valid Razorpay payment reference
    // - A valid positive payment amount
    //
    // Existing confirmed payments remain
    // independent of launch availability.
    // --------------------------------------------------

    if (isConfirmedOrder(order)) {
      return reply(
        {
          status: "paid",
          url: orderUrl,
        },
        200
      );
    }

    // Reject inconsistent payment states.
    //
    // Pending orders must not already
    // contain a recorded payment reference.

    if (!isPendingOrder(order)) {
      return reply(
        {
          error:
            "This order requires review. Please contact support before making another payment.",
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

    // --------------------------------------------------
    // 10. Reuse the existing Razorpay order.
    //
    // Never create another remote order
    // from the payment retry endpoint.
    // --------------------------------------------------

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

    // --------------------------------------------------
    // 11. Retrieve existing payments.
    // --------------------------------------------------

    const payments =
      await razorpayModeRequest<RazorpayPaymentsResponse>(
        `/orders/${orderId}/payments`,
        "GET"
      );

    if (
      !payments ||
      payments.entity !== "collection" ||
      !Array.isArray(payments.items) ||
      !Number.isSafeInteger(payments.count) ||
      payments.count < 0 ||
      payments.count !== payments.items.length
    ) {
      throw new Error(
        "Invalid Razorpay payments response"
      );
    }

    // Validate the entire collection
    // before processing any payment.
    //
    // Never return early for a captured
    // payment while later associations
    // remain unvalidated.

    const seenPaymentIds = new Set<string>();

    for (const payment of payments.items) {
      if (
        !payment ||
        !isRazorpayPaymentId(payment.id) ||
        payment.order_id !== orderId ||
        typeof payment.status !== "string" ||
        typeof payment.captured !== "boolean" ||
        seenPaymentIds.has(payment.id)
      ) {
        throw new Error(
          "Invalid Razorpay payment association"
        );
      }

      seenPaymentIds.add(payment.id);
    }

    // Multiple captured payments require
    // manual review rather than selecting
    // one arbitrarily.

    const capturedPayments =
      payments.items.filter(
        (payment) =>
          payment.status === "captured" &&
          payment.captured === true
      );

    if (capturedPayments.length > 1) {
      return reply(
        {
          error:
            "Multiple captured payments require review. Please do not pay again.",
        },
        409
      );
    }

    let paymentInProgress = false;

    // --------------------------------------------------
    // 12. Recover captured payments.
    //
    // Do not prevent recovery of money
    // already collected because a new
    // payment workflow is unavailable.
    // --------------------------------------------------

    for (const payment of payments.items) {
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
          const confirmed =
            await findOrder(token);

          if (
            !confirmed ||
            isDeletedOrder(confirmed)
          ) {
            return reply(
              {
                error: "Order not found.",
              },
              404
            );
          }

          // Verify that the latest local
          // order still represents the
          // exact payment just confirmed.

          if (
            !matchesOriginalOrder(
              order,
              confirmed
            ) ||
            confirmed.provider_ref !==
              payment.id ||
            !isConfirmedOrder(confirmed)
          ) {
            return reply(
              {
                error:
                  "Payment confirmation requires review. Please do not pay again.",
              },
              409
            );
          }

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

      // Only clearly failed and
      // uncaptured payments permit retry.

      if (
        payment.status !== "failed" ||
        payment.captured !== false
      ) {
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

    // --------------------------------------------------
    // 13. Validate the remote order.
    // --------------------------------------------------

    const remoteOrder =
      await razorpayModeRequest<RazorpayOrder>(
        `/orders/${orderId}`,
        "GET"
      );

    if (
      !remoteOrder ||
      remoteOrder.id !== orderId ||
      remoteOrder.entity !== "order" ||
      remoteOrder.amount !== order.amount ||
      remoteOrder.currency !== order.currency ||
      remoteOrder.receipt !== order.id ||
      !Number.isSafeInteger(
        remoteOrder.amount_paid
      ) ||
      !Number.isSafeInteger(
        remoteOrder.amount_due
      ) ||
      remoteOrder.amount_paid < 0 ||
      remoteOrder.amount_due < 0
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

    // --------------------------------------------------
    // 14. Retrieve the latest local order.
    //
    // Check the private token again in
    // case the order has changed or
    // customer data has been deleted.
    // --------------------------------------------------

    const current = await findOrder(token);

    if (
      !current ||
      isDeletedOrder(current)
    ) {
      return reply(
        {
          error: "Order not found.",
        },
        404
      );
    }

    if (
      !matchesOriginalOrder(
        order,
        current
      )
    ) {
      return reply(
        {
          error:
            "Order information has changed. Please contact support.",
        },
        409
      );
    }

    if (isConfirmedOrder(current)) {
      return reply(
        {
          status: "paid",
          url: orderUrl,
        },
        200
      );
    }

    // Recheck both payment timestamp
    // and payment reference before
    // allowing another checkout attempt.

    if (!isPendingOrder(current)) {
      return reply(
        {
          error:
            "Order status has changed. Please refresh your order page.",
        },
        409
      );
    }

    // --------------------------------------------------
    // 15. Enforce stored payment option.
    //
    // Never trust payment options supplied
    // by the browser.
    //
    // Existing captured payment recovery
    // remains independent of launch flags.
    // --------------------------------------------------

    if (
      order.payment_option !==
        current.payment_option ||
      (
        current.payment_option !== "prepaid" &&
        current.payment_option !== "pay_after"
      )
    ) {
      return reply(
        {
          error:
            "Payment retry is unavailable for this payment option. Please contact support.",
        },
        409
      );
    }

    // --------------------------------------------------
    // 16. Enforce checkout availability.
    // --------------------------------------------------

    if (current.payment_option === "prepaid") {
      if (!isPrepaidAvailable("IN")) {
        return reply(
          {
            error:
              "New payment attempts are currently unavailable. You can still check your existing payment status.",
          },
          503
        );
      }
    } else {
      if (
        !isPaymentCheckoutAvailable(
          "IN",
          "pay_after"
        )
      ) {
        return reply(
          {
            error:
              "New payment attempts are currently unavailable. You can still check your existing payment status.",
          },
          503
        );
      }

      const permitted =
        await canAccessPayAfterCheckout({
          token: current.token,
          provider: "razorpay",
          providerOrderId: orderId,
        });

      if (!permitted) {
        return reply(
          {
            error:
              "This payment requires review. Please contact support.",
          },
          409
        );
      }

      if (
        !isPaymentCheckoutAvailable(
          "IN",
          "pay_after"
        )
      ) {
        return reply(
          {
            error:
              "New payment attempts are currently unavailable. You can still check your existing payment status.",
          },
          503
        );
      }
    }

    if (!(getPaymentMode("razorpay") !== null)) {
      return reply(
        {
          error:
            "Payment retry is unavailable.",
        },
        503
      );
    }

    // --------------------------------------------------
    // 17. Return checkout information.
    //
    // Email can be null.
    // WhatsApp number can be null
    // for existing legacy orders.
    //
    // Checkout credentials are returned
    // only when retry is permitted.
    // --------------------------------------------------

    return reply(
      {
        status: "retry",
        provider: "razorpay",
        keyId,
        orderId,
        amount: current.amount,
        currency: current.currency,
        name: current.name,
        email: current.email,
        phoneNumber: current.phone_number,
        url: orderUrl,
      },
      200
    );
  } catch {
    // Do not log customer information,
    // private tokens or payment secrets.

    console.error(
      "Razorpay payment retry failed."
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