import { requirePaymentMode, matchesStripeSessionMode, matchesStripeLiveMode } from "@/lib/payments/payment-mode";

import "server-only";

import type Stripe from "stripe";

import { db } from "@/lib/db";

import {
  getStripeModeConfig,
  getStripeModeClient,
  isStripePaymentIntentId,
} from "@/lib/payments/stripe";

import {
  confirmStripePayment,
} from "@/lib/payments/stripe-verification";

import {
  isStripeHostedCheckoutUrl,
} from "@/lib/payments/stripe-checkout";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TOKEN_RE =
  /^[A-Za-z0-9_-]{20,64}$/;

const COMPLETED_STATUSES = [
  "paid",
  "submitted",
  "in_progress",
  "delivered",
];

// --------------------------------------------------
// TYPES
// --------------------------------------------------

export type StripeRecoveryOrder = {
  id: string;
  token: string;
  provider: string;
  payment_mode: string | null;
  provider_order_id: string | null;
  provider_ref: string | null;
  country: string;
  currency: string;
  amount: number;
  payment_option: string;
  status: string;
  paid_at: Date | string | null;
};

export type StripeRecoveryResult =
  | {
      status: "paid";
      orderStatus: string;
    }
  | {
      status: "open";
      sessionId: string;
      checkoutUrl: string;
      paymentOption?: "pay_after";
    }
  | {
      status: "pending";
    }
  | {
      status: "expired";
    }
  | {
      status: "not_found";
    }
  | {
      status: "invalid";
    };

// --------------------------------------------------
// TOKEN VALIDATION
// --------------------------------------------------

export function isStripeRecoveryToken(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    TOKEN_RE.test(value)
  );
}

// --------------------------------------------------
// LOCAL ORDER LOOKUP
//
// Exclude privacy-deleted orders.
// Support customers without an email address.
// --------------------------------------------------

async function findOrder(
  token: string
): Promise<StripeRecoveryOrder | null> {
  const sql = db();

  const rows = await sql<
    StripeRecoveryOrder[]
  >`
    select
      id,
      token,
      provider,
      payment_mode,
      provider_order_id,
      provider_ref,
      country,
      currency,
      amount,
      payment_option,
      status,
      paid_at

    from public.orders

    where token = ${token}
      and provider = 'stripe'
      and payment_mode = ${requirePaymentMode("stripe")}

      and (
        email is null

        or lower(email)
          not like '%@deleted.invalid'
      )

    limit 2
  `;

  if (rows.length > 1) {
    throw new Error(
      "Duplicate private order association."
    );
  }

  return rows[0] ?? null;
}

// --------------------------------------------------
// LOCAL ORDER VALIDATION
// --------------------------------------------------

function isEligibleOrder(
  order: StripeRecoveryOrder
): boolean {
  return (
    typeof order.id === "string" &&
    UUID_RE.test(order.id) &&
    isStripeRecoveryToken(order.token) &&
    order.provider === "stripe" &&
    order.country === "AE" &&
    order.currency === "AED" &&
    (
      order.payment_option === "prepaid" ||
      order.payment_option === "pay_after"
    ) &&
    Number.isSafeInteger(order.amount) &&
    order.amount > 0
  );
}

function isConfirmedOrder(
  order: StripeRecoveryOrder
): boolean {
  return (
    isEligibleOrder(order) &&
    order.paid_at !== null &&
    matchesStripeSessionMode(order.provider_order_id, requirePaymentMode("stripe")) &&
    isStripePaymentIntentId(
      order.provider_ref
    ) &&
    COMPLETED_STATUSES.includes(
      order.status
    )
  );
}

function isPendingOrder(
  order: StripeRecoveryOrder
): boolean {
  return (
    order.status === "pending" &&
    order.paid_at === null &&
    order.provider_ref === null
  );
}

function matchesOriginalOrder(
  original: StripeRecoveryOrder,
  current: StripeRecoveryOrder
): boolean {
  return (
    isEligibleOrder(current) &&
    current.id === original.id &&
    current.token === original.token &&
    current.provider === original.provider &&
    current.payment_mode === original.payment_mode &&
    current.provider_order_id ===
      original.provider_order_id &&
    current.country === original.country &&
    current.currency === original.currency &&
    current.amount === original.amount &&
    current.payment_option ===
      original.payment_option
  );
}

// --------------------------------------------------
// STRIPE METADATA VALIDATION
// --------------------------------------------------

function matchesOrderMetadata(
  metadata: Stripe.Metadata | null,
  order: StripeRecoveryOrder
): boolean {
  return (
    metadata !== null &&
    typeof metadata === "object" &&
    !Array.isArray(metadata) &&
    metadata.order_id === order.id &&
    metadata.country === "AE" &&
    metadata.currency === "AED" &&
    metadata.payment_option ===
      order.payment_option
  );
}

// --------------------------------------------------
// CHECKOUT SESSION VALIDATION
// --------------------------------------------------

function matchesSession(
  session: Stripe.Checkout.Session,
  order: StripeRecoveryOrder
): boolean {
  return (
    session !== null &&
    typeof session === "object" &&
    session.object === "checkout.session" &&
    matchesStripeSessionMode(session.id, requirePaymentMode("stripe")) &&
    session.id === order.provider_order_id &&
    matchesStripeLiveMode(session.livemode, requirePaymentMode("stripe")) &&
    session.mode === "payment" &&
    session.currency === "aed" &&
    session.amount_total === order.amount &&
    session.client_reference_id === order.id &&
    matchesOrderMetadata(
      session.metadata,
      order
    ) &&
    Array.isArray(
      session.payment_method_types
    ) &&
    session.payment_method_types.length === 1 &&
    session.payment_method_types[0] === "card"
  );
}

// --------------------------------------------------
// PAYMENT INTENT IDENTIFIER EXTRACTION
// --------------------------------------------------

function extractPaymentIntentId(
  value: unknown
): string | null {
  if (isStripePaymentIntentId(value)) {
    return value;
  }

  if (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    "id" in value &&
    isStripePaymentIntentId(value.id)
  ) {
    return value.id;
  }

  return null;
}

// --------------------------------------------------
// PAYMENT INTENT ASSOCIATION
// --------------------------------------------------

function matchesPaymentIntent(
  intent: Stripe.PaymentIntent,
  intentId: string,
  order: StripeRecoveryOrder
): boolean {
  return (
    intent !== null &&
    typeof intent === "object" &&
    intent.object === "payment_intent" &&
    intent.id === intentId &&
    matchesStripeLiveMode(intent.livemode, requirePaymentMode("stripe")) &&
    intent.currency === "aed" &&
    intent.amount === order.amount &&
    matchesOrderMetadata(
      intent.metadata,
      order
    )
  );
}

// --------------------------------------------------
// RECHECK LOCAL ORDER
//
// Protect against concurrent confirmation,
// changed associations and privacy deletion.
// --------------------------------------------------

async function recheckOrder(
  original: StripeRecoveryOrder
): Promise<
  | { status: "paid"; orderStatus: string }
  | { status: "pending" }
  | { status: "not_found" }
  | { status: "invalid" }
> {
  const current = await findOrder(
    original.token
  );

  if (!current) {
    return {
      status: "not_found",
    };
  }

  if (
    !matchesOriginalOrder(
      original,
      current
    )
  ) {
    return {
      status: "invalid",
    };
  }

  if (isConfirmedOrder(current)) {
    return {
      status: "paid",
      orderStatus: current.status,
    };
  }

  if (!isPendingOrder(current)) {
    return {
      status: "invalid",
    };
  }

  return {
    status: "pending",
  };
}

// --------------------------------------------------
// STRIPE PAYMENT RECOVERY
//
// This service:
//
// - Never creates a Checkout Session.
// - Never creates a Payment Intent.
// - Never captures or refunds a payment.
// - Never changes the stored session association.
// - Reuses the existing verification service.
// - Does not depend on new checkout launch flags.
//
// The retry API must independently enforce
// checkout availability before exposing a URL.
// --------------------------------------------------

export async function recoverStripePayment(
  token: string
): Promise<StripeRecoveryResult> {
  // --------------------------------------------------
  // 1. Enforce sandbox restrictions.
  // --------------------------------------------------

  requirePaymentMode("stripe");

  getStripeModeConfig();

  // --------------------------------------------------
  // 2. Validate the private order token.
  // --------------------------------------------------

  if (!isStripeRecoveryToken(token)) {
    return {
      status: "invalid",
    };
  }

  // --------------------------------------------------
  // 3. Retrieve the existing local order.
  // --------------------------------------------------

  const order = await findOrder(token);

  if (!order) {
    return {
      status: "not_found",
    };
  }

  if (
    order.token !== token ||
    !isEligibleOrder(order)
  ) {
    return {
      status: "invalid",
    };
  }

  // --------------------------------------------------
  // 4. Handle an already confirmed payment.
  // --------------------------------------------------

  if (isConfirmedOrder(order)) {
    return {
      status: "paid",
      orderStatus: order.status,
    };
  }

  if (!isPendingOrder(order)) {
    return {
      status: "invalid",
    };
  }

  // --------------------------------------------------
  // 5. Validate the stored Stripe session ID.
  //
  // A missing session may indicate an
  // incomplete checkout association.
  //
  // Never create a replacement automatically.
  // --------------------------------------------------

  const sessionId =
    order.provider_order_id;

  if (sessionId === null) {
    return {
      status: "pending",
    };
  }

  if (!matchesStripeSessionMode(sessionId, requirePaymentMode("stripe"))) {
    return {
      status: "invalid",
    };
  }

  // --------------------------------------------------
  // 6. Retrieve the existing Checkout Session.
  // --------------------------------------------------

  requirePaymentMode("stripe");

  const stripe = getStripeModeClient();

  const session =
    await stripe.checkout.sessions.retrieve(
      sessionId
    );

  if (!matchesSession(session, order)) {
    return {
      status: "invalid",
    };
  }

  // --------------------------------------------------
  // 7. Validate the Payment Intent reference.
  // --------------------------------------------------

  const intentId =
    extractPaymentIntentId(
      session.payment_intent
    );

  if (
    session.payment_intent !== null &&
    intentId === null
  ) {
    return {
      status: "invalid",
    };
  }

  // --------------------------------------------------
  // 8. Recover an existing completed payment.
  //
  // The existing confirmation service retrieves
  // the Session, Payment Intent and Charge again.
  //
  // Only that service may record the payment.
  // --------------------------------------------------

  if (
    session.status === "complete" &&
    session.payment_status === "paid"
  ) {
    if (!intentId) {
      return {
        status: "invalid",
      };
    }

    requirePaymentMode("stripe");

    const result =
      await confirmStripePayment(
        sessionId,
        intentId
      );

    if (
      result === "paid" ||
      result === "already_paid"
    ) {
      const current =
        await recheckOrder(order);

      if (current.status !== "paid") {
        return current.status === "not_found"
          ? current
          : { status: "invalid" };
      }

      // Confirm the recorded Payment Intent
      // matches the verified Stripe payment.

      const confirmed =
        await findOrder(token);

      if (!confirmed) {
        return {
          status: "not_found",
        };
      }

      if (
        !matchesOriginalOrder(
          order,
          confirmed
        ) ||
        !isConfirmedOrder(confirmed) ||
        confirmed.provider_ref !== intentId
      ) {
        return {
          status: "invalid",
        };
      }

      return {
        status: "paid",
        orderStatus: confirmed.status,
      };
    }

    if (result === "pending") {
      return recheckOrder(order);
    }

    return {
      status: "invalid",
    };
  }

  // --------------------------------------------------
  // 9. Reject unexpected payment states.
  //
  // A positive payment order must not have
  // a no-payment-required state.
  // --------------------------------------------------

  if (session.payment_status !== "unpaid") {
    return {
      status: "invalid",
    };
  }

  if (
    session.status !== "open" &&
    session.status !== "complete" &&
    session.status !== "expired"
  ) {
    return {
      status: "invalid",
    };
  }

  // --------------------------------------------------
  // 10. Inspect an existing Payment Intent.
  //
  // Never offer another payment attempt while
  // money may already have been authorized,
  // captured or submitted for processing.
  // --------------------------------------------------

  if (intentId) {
    requirePaymentMode("stripe");

    const intent =
      await stripe.paymentIntents.retrieve(
        intentId
      );

    if (
      !matchesPaymentIntent(
        intent,
        intentId,
        order
      )
    ) {
      return {
        status: "invalid",
      };
    }

    if (
      !Number.isSafeInteger(
        intent.amount_received
      ) ||
      intent.amount_received < 0 ||
      !Number.isSafeInteger(
        intent.amount_capturable
      ) ||
      intent.amount_capturable < 0
    ) {
      return {
        status: "invalid",
      };
    }

    if (
      intent.amount_received > 0 ||
      intent.amount_capturable > 0 ||
      intent.status === "succeeded" ||
      intent.status === "processing" ||
      intent.status === "requires_capture" ||
      intent.status === "requires_action" ||
      intent.status === "requires_confirmation"
    ) {
      return recheckOrder(order);
    }

    // An existing session can only be resumed
    // when its Payment Intent requires a
    // payment method and no funds are recorded.

    if (
      session.status === "open" &&
      intent.status !== "requires_payment_method"
    ) {
      return {
        status: "invalid",
      };
    }

    if (
      session.status === "expired" &&
      intent.status !== "canceled" &&
      intent.status !== "requires_payment_method"
    ) {
      return {
        status: "invalid",
      };
    }
  }

  // --------------------------------------------------
  // 11. Recheck the current local order.
  // --------------------------------------------------

  const current =
    await recheckOrder(order);

  if (current.status !== "pending") {
    return current;
  }

  requirePaymentMode("stripe");

  // --------------------------------------------------
  // 12. Handle completed but unpaid sessions.
  //
  // Do not allow another checkout attempt.
  // --------------------------------------------------

  if (session.status === "complete") {
    return {
      status: "pending",
    };
  }

  // --------------------------------------------------
  // 13. Handle expired sessions.
  //
  // Do not create a replacement.
  // --------------------------------------------------

  if (session.status === "expired") {
    return {
      status: "expired",
    };
  }

  // --------------------------------------------------
  // 14. Validate the open session expiry.
  // --------------------------------------------------

  if (
    !Number.isSafeInteger(
      session.expires_at
    ) ||
    session.expires_at <= 0
  ) {
    return {
      status: "invalid",
    };
  }

  const now = Math.floor(
    Date.now() / 1000
  );

  if (session.expires_at <= now) {
    return {
      status: "expired",
    };
  }

  // --------------------------------------------------
  // 15. Validate the existing hosted checkout URL.
  // --------------------------------------------------

  if (
    !isStripeHostedCheckoutUrl(
      session.url
    )
  ) {
    return {
      status: "invalid",
    };
  }

  // --------------------------------------------------
  // 16. Return the eligible existing session.
  //
  // This is internal server-side information.
  //
  // The reconciliation endpoint must not expose
  // the URL. The retry endpoint must enforce
  // the stored payment option's launch availability first.
  // --------------------------------------------------

  if (order.payment_option === "pay_after") {
    return {
      status: "open",
      sessionId,
      checkoutUrl: session.url,
      paymentOption: "pay_after",
    };
  }

  return {
    status: "open",
    sessionId,
    checkoutUrl: session.url,
  };
}
