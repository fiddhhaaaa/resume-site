import { getPaymentMode, requirePaymentMode } from "@/lib/payments/payment-mode";
import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { allow } from "@/lib/rate-limit";

import {
  getRazorpayModeConfig,
  razorpayModeRequest,
} from "@/lib/payments/razorpay";

import {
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

const TOKEN_RE =
  /^[A-Za-z0-9_-]{20,64}$/;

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
  status: string;
  provider: string;
  payment_mode: string | null;
  provider_order_id: string | null;
  provider_ref: string | null;
  country: string;
  currency: string;
  amount: number;
  paid_at: Date | string | null;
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

function isValidOrderAmount(
  order: LocalOrder
): boolean {
  return (
    Number.isSafeInteger(order.amount) &&
    order.amount > 0
  );
}

function isConfirmedOrder(
  order: LocalOrder
): boolean {
  return (
    isEligibleProvider(order) &&
    isValidOrderAmount(order) &&
    order.paid_at !== null &&
    isRazorpayOrderId(
      order.provider_order_id
    ) &&
    isRazorpayPaymentId(
      order.provider_ref
    ) &&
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
    isValidOrderAmount(current) &&
    current.provider === original.provider &&
    current.payment_mode === original.payment_mode &&
    current.country === original.country &&
    current.currency === original.currency &&
    current.amount === original.amount &&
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
      status,
      provider,
      payment_mode,
      provider_order_id,
      provider_ref,
      country,
      currency,
      amount,
      paid_at

    from public.orders

    where token = ${token}
      and provider = 'razorpay'
      and payment_mode = ${requirePaymentMode("razorpay")}

      and (
        email is null

        or lower(email)
          not like '%@deleted.invalid'
      )

    limit 1
  `;

  return rows[0] ?? null;
}

// --------------------------------------------------
// PAYMENT RECONCILIATION ENDPOINT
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
            "Payment recovery is unavailable.",
        },
        503
      );
    }

    getRazorpayModeConfig();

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
        "razorpay-reconcile",
        15,
        3600,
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
    // - Valid content length
    // - Maximum body size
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
    // 5. Parse the request.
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
    // 7. Retrieve the active order.
    //
    // Privacy-deleted orders are excluded.
    // Orders without email remain supported.
    // --------------------------------------------------

    const order = await findOrder(token);

    if (!order) {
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
            "Payment recovery is unavailable for this order.",
        },
        400
      );
    }

    // --------------------------------------------------
    // 8. Validate the local payment state.
    //
    // Existing confirmed payments must
    // remain independent of new-payment
    // launch availability.
    // --------------------------------------------------

    if (isConfirmedOrder(order)) {
      return reply(
        {
          verified: true,

          status: order.status,
        },
        200
      );
    }

    if (!isPendingOrder(order)) {
      return reply(
        {
          verified: false,

          error:
            "This order requires manual payment review. Please contact support before paying again.",
        },
        409
      );
    }

    if (!isValidOrderAmount(order)) {
      return reply(
        {
          verified: false,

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
          verified: false,

          status: "pending",

          message:
            "Payment information is not available yet.",
        },
        202
      );
    }

    // --------------------------------------------------
    // 9. Retrieve existing Razorpay payments.
    //
    // Reconciliation must never create
    // another remote payment order.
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

    // --------------------------------------------------
    // 10. Validate the entire collection.
    //
    // Every payment must:
    //
    // - Have a valid Razorpay payment ID
    // - Belong to the expected order
    // - Have a string payment status
    // - Have a boolean captured field
    // - Have a unique payment ID
    //
    // No payment may be confirmed until
    // every collection item is validated.
    // --------------------------------------------------

    const seenPaymentIds =
      new Set<string>();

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

    // --------------------------------------------------
    // 11. Detect multiple captured payments.
    //
    // Do not arbitrarily select one
    // captured payment when several exist.
    //
    // Multiple captured payments require
    // manual investigation.
    // --------------------------------------------------

    const capturedPayments =
      payments.items.filter(
        (payment) =>
          payment.status === "captured" &&
          payment.captured === true
      );

    if (capturedPayments.length > 1) {
      return reply(
        {
          verified: false,

          error:
            "Multiple captured payments require review. Please do not pay again.",
        },
        409
      );
    }

    // --------------------------------------------------
    // 12. Recover an existing captured payment.
    //
    // Launch flags must not prevent recovery
    // of money that has already been collected.
    //
    // The sandbox restriction still applies.
    // --------------------------------------------------

    let paymentInProgress = false;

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
          // Recheck the private token.
          //
          // A concurrent privacy deletion
          // may have revoked the order link.

          const confirmed =
            await findOrder(token);

          if (!confirmed) {
            return reply(
              {
                error: "Order not found.",
              },
              404
            );
          }

          // Ensure the latest order still
          // represents the original order
          // and exact confirmed payment.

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
                verified: false,

                error:
                  "Payment confirmation requires manual review. Please do not pay again.",
              },
              409
            );
          }

          return reply(
            {
              verified: true,

              status: confirmed.status,
            },
            200
          );
        }

        return reply(
          {
            verified: false,

            error:
              "An existing payment requires manual review. Please contact support before paying again.",
          },
          409
        );
      }

      // Only clearly failed and uncaptured
      // payments are considered inactive.

      if (
        payment.status !== "failed" ||
        payment.captured !== false
      ) {
        paymentInProgress = true;
      }
    }

    // --------------------------------------------------
    // 13. Recheck the latest local order.
    //
    // The order may have changed while
    // retrieving payment information.
    // --------------------------------------------------

    const current = await findOrder(token);

    if (!current) {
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
          verified: false,

          error:
            "Order information has changed. Please contact support.",
        },
        409
      );
    }

    if (isConfirmedOrder(current)) {
      return reply(
        {
          verified: true,

          status: current.status,
        },
        200
      );
    }

    if (!isPendingOrder(current)) {
      return reply(
        {
          verified: false,

          error:
            "The payment state requires manual review. Please do not pay again.",
        },
        409
      );
    }

    // --------------------------------------------------
    // 14. No captured payment confirmed.
    //
    // Reconciliation does not return
    // checkout credentials or initiate
    // another payment attempt.
    // --------------------------------------------------

    return reply(
      {
        verified: false,

        status: "pending",

        message: paymentInProgress
          ? "An existing payment is being processed or requires review. Please do not pay again."
          : "Payment has not been confirmed yet. If money has been deducted, please contact support before paying again.",
      },
      202
    );
  } catch {
    // Never log customer information,
    // private tokens or payment secrets.

    console.error(
      "Razorpay reconciliation failed."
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