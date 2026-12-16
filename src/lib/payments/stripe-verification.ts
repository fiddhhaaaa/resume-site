import { requirePaymentMode, matchesStripeSessionMode, matchesStripeLiveMode } from "@/lib/payments/payment-mode";

import "server-only";

import type Stripe from "stripe";

import { db } from "@/lib/db";

import {
  markStripeOrderPaid,
} from "@/lib/orders";

import {
  markPayAfterOrderPaid,
} from "@/lib/payments/pay-after-confirmation";

import {
  getStripeModeConfig,
  getStripeModeClient,
  isStripePaymentIntentId,
} from "./stripe";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CHARGE_ID_RE =
  /^ch_[A-Za-z0-9]{1,256}$/;

const COMPLETED_STATUSES = [
  "paid",
  "submitted",
  "in_progress",
  "delivered",
];

// --------------------------------------------------
// TYPES
// --------------------------------------------------

type LocalStripeOrder = {
  id: string;
  provider: string;
  provider_order_id: string;
  provider_ref: string | null;
  country: string;
  currency: string;
  amount: number;
  payment_option: string;
  status: string;
  paid_at: Date | string | null;
  email: string | null;
};

export type StripeVerificationResult =
  | "paid"
  | "already_paid"
  | "pending"
  | "not_found"
  | "invalid";

// --------------------------------------------------
// IDENTIFIER VALIDATION
// --------------------------------------------------

export function isStripeChargeId(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    CHARGE_ID_RE.test(value)
  );
}

/**
 * Extract an identifier from either a Stripe
 * string reference or an expanded object.
 */
function extractStripeId(
  value: unknown
): string | null {
  if (typeof value === "string") {
    return value;
  }

  if (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    "id" in value &&
    typeof value.id === "string"
  ) {
    return value.id;
  }

  return null;
}

// --------------------------------------------------
// LOCAL ORDER VALIDATION
// --------------------------------------------------

function isPrivacyDeleted(
  email: string | null
): boolean {
  return (
    email
      ?.toLowerCase()
      .endsWith("@deleted.invalid") ??
    false
  );
}

function isValidLocalOrder(
  order: LocalStripeOrder,
  sessionId: string
): boolean {
  return (
    typeof order.id === "string" &&
    UUID_RE.test(order.id) &&
    order.provider === "stripe" &&
    order.provider_order_id === sessionId &&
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

function isRecordedPayment(
  order: LocalStripeOrder,
  paymentIntentId: string
): boolean {
  if (
    order.paid_at === null ||
    order.provider_ref !== paymentIntentId
  ) {
    return false;
  }

  if (
    COMPLETED_STATUSES.includes(
      order.status
    )
  ) {
    return true;
  }

  // Privacy-deleted orders may retain
  // their pending service status while
  // their financial payment is recorded.

  return (
    order.status === "pending" &&
    isPrivacyDeleted(order.email)
  );
}

function isPendingOrder(
  order: LocalStripeOrder
): boolean {
  return (
    order.status === "pending" &&
    order.paid_at === null &&
    order.provider_ref === null
  );
}

function matchesOriginalOrder(
  original: LocalStripeOrder,
  current: LocalStripeOrder
): boolean {
  return (
    current.id === original.id &&
    current.provider === original.provider &&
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
  order: LocalStripeOrder
): boolean {
  return (
    metadata !== null &&
    typeof metadata === "object" &&
    metadata.order_id === order.id &&
    metadata.country === order.country &&
    metadata.currency === order.currency &&
    metadata.payment_option ===
      order.payment_option
  );
}

// --------------------------------------------------
// CHECKOUT SESSION VALIDATION
// --------------------------------------------------

function matchesSessionAssociation(
  order: LocalStripeOrder,
  session: Stripe.Checkout.Session,
  sessionId: string
): boolean {
  return (
    session !== null &&
    typeof session === "object" &&
    session.object === "checkout.session" &&
    session.id === sessionId &&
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
// PAYMENT INTENT VALIDATION
// --------------------------------------------------

function matchesPaymentIntentAssociation(
  order: LocalStripeOrder,
  paymentIntent: Stripe.PaymentIntent,
  paymentIntentId: string
): boolean {
  return (
    paymentIntent !== null &&
    typeof paymentIntent === "object" &&
    paymentIntent.object === "payment_intent" &&
    paymentIntent.id === paymentIntentId &&
    matchesStripeLiveMode(paymentIntent.livemode, requirePaymentMode("stripe")) &&
    paymentIntent.currency === "aed" &&
    paymentIntent.amount === order.amount &&
    matchesOrderMetadata(
      paymentIntent.metadata,
      order
    )
  );
}

// --------------------------------------------------
// CAPTURED CHARGE VALIDATION
// --------------------------------------------------

function matchesCapturedCharge(
  order: LocalStripeOrder,
  charge: Stripe.Charge,
  chargeId: string,
  paymentIntentId: string
): boolean {
  return (
    charge !== null &&
    typeof charge === "object" &&
    charge.object === "charge" &&
    charge.id === chargeId &&
    matchesStripeLiveMode(charge.livemode, requirePaymentMode("stripe")) &&
    extractStripeId(
      charge.payment_intent
    ) === paymentIntentId &&
    charge.currency === "aed" &&
    charge.amount === order.amount &&
    charge.amount_captured === order.amount &&
    charge.amount_refunded === 0 &&
    charge.status === "succeeded" &&
    charge.paid === true &&
    charge.captured === true &&
    charge.refunded === false &&
    charge.disputed === false &&
    charge.payment_method_details?.type ===
      "card"
  );
}

// --------------------------------------------------
// LOCAL ORDER RETRIEVAL
// --------------------------------------------------

async function findStripeOrder(
  sessionId: string
): Promise<LocalStripeOrder | null> {
  const sql = db();

  const rows = await sql<
    LocalStripeOrder[]
  >`
    select
      id,
      provider,
      provider_order_id,
      provider_ref,
      country,
      currency,
      amount,
      payment_option,
      status,
      paid_at,
      email

    from public.orders

    where provider = 'stripe'

      and provider_order_id = ${sessionId}

      and payment_mode = ${requirePaymentMode("stripe")}

    limit 2
  `;

  if (rows.length > 1) {
    throw new Error(
      "Duplicate Stripe order association."
    );
  }

  return rows[0] ?? null;
}

// --------------------------------------------------
// STRIPE PAYMENT CONFIRMATION
// --------------------------------------------------

/**
 * Confirm a Stripe Checkout payment using
 * authenticated server-side Stripe API requests.
 *
 * Checkout launch availability is intentionally
 * independent of payment confirmation.
 *
 * Existing payments must remain recoverable
 * when new customer checkout is disabled.
 *
 * No payment is created or captured here.
 */
export async function confirmStripePayment(
  sessionId: string,
  paymentIntentId: string
): Promise<StripeVerificationResult> {
  // --------------------------------------------------
  // 1. Validate provider identifiers.
  // --------------------------------------------------

  if (
    !matchesStripeSessionMode(sessionId, requirePaymentMode("stripe")) ||
    !isStripePaymentIntentId(paymentIntentId)
  ) {
    return "invalid";
  }

  // --------------------------------------------------
  // 2. Enforce sandbox protection.
  //
  // Never allow live Stripe payment
  // confirmation through this implementation.
  // --------------------------------------------------

  requirePaymentMode("stripe");

  getStripeModeConfig();

  // --------------------------------------------------
  // 3. Retrieve the associated local order.
  // --------------------------------------------------

  const order = await findStripeOrder(
    sessionId
  );

  if (!order) {
    return "not_found";
  }

  if (
    !isValidLocalOrder(
      order,
      sessionId
    )
  ) {
    return "invalid";
  }

  // --------------------------------------------------
  // 4. Handle duplicate confirmations.
  //
  // A previously recorded payment must not
  // repeat financial or service updates.
  // --------------------------------------------------

  if (
    isRecordedPayment(
      order,
      paymentIntentId
    )
  ) {
    return "already_paid";
  }

  if (!isPendingOrder(order)) {
    return "invalid";
  }

  // --------------------------------------------------
  // 5. Create the authenticated Stripe client.
  // --------------------------------------------------

  const stripe = getStripeModeClient();

  // --------------------------------------------------
  // 6. Retrieve the Checkout Session directly
  // from Stripe.
  //
  // Never rely solely on webhook fields or
  // customer-controlled request data.
  // --------------------------------------------------

  const session =
    await stripe.checkout.sessions.retrieve(
      sessionId
    );

  if (
    !matchesSessionAssociation(
      order,
      session,
      sessionId
    )
  ) {
    return "invalid";
  }

  const sessionPaymentIntentId =
    extractStripeId(
      session.payment_intent
    );

  // An open Checkout Session may not
  // have an associated Payment Intent yet.

  if (
    sessionPaymentIntentId !== null &&
    (
      !isStripePaymentIntentId(
        sessionPaymentIntentId
      ) ||
      sessionPaymentIntentId !==
        paymentIntentId
    )
  ) {
    return "invalid";
  }

  if (
    session.status === "open" &&
    session.payment_status === "unpaid"
  ) {
    return "pending";
  }

  if (session.status !== "complete") {
    return "invalid";
  }

  if (
    sessionPaymentIntentId !==
    paymentIntentId
  ) {
    return "invalid";
  }

  if (
    session.payment_status === "unpaid"
  ) {
    return "pending";
  }

  if (
    session.payment_status !== "paid"
  ) {
    return "invalid";
  }

  // --------------------------------------------------
  // 7. Retrieve the associated Payment Intent.
  // --------------------------------------------------

  requirePaymentMode("stripe");

  const paymentIntent =
    await stripe.paymentIntents.retrieve(
      paymentIntentId
    );

  if (
    !matchesPaymentIntentAssociation(
      order,
      paymentIntent,
      paymentIntentId
    )
  ) {
    return "invalid";
  }

  // Authorization and processing do not
  // establish a completed captured payment.

  if (
    paymentIntent.status === "processing" ||
    paymentIntent.status === "requires_capture" ||
    paymentIntent.status === "requires_action" ||
    paymentIntent.status === "requires_confirmation"
  ) {
    return "pending";
  }

  if (
    paymentIntent.status !== "succeeded" ||
    paymentIntent.amount_received !==
      order.amount
  ) {
    return "invalid";
  }

  // --------------------------------------------------
  // 8. Retrieve the associated Charge.
  //
  // A succeeded Payment Intent alone is
  // insufficient because its Charge may
  // already have been refunded or disputed.
  // --------------------------------------------------

  const chargeId = extractStripeId(
    paymentIntent.latest_charge
  );

  if (!isStripeChargeId(chargeId)) {
    return "invalid";
  }

  requirePaymentMode("stripe");

  const charge =
    await stripe.charges.retrieve(
      chargeId
    );

  if (
    !matchesCapturedCharge(
      order,
      charge,
      chargeId,
      paymentIntentId
    )
  ) {
    return "invalid";
  }

  // --------------------------------------------------
  // 9. Atomically record the confirmed payment.
  //
  // The database update independently
  // revalidates provider, session, amount,
  // country, currency and payment option.
  // --------------------------------------------------

  requirePaymentMode("stripe");

  const confirmed =
    order.payment_option === "pay_after"

      ? await markPayAfterOrderPaid({
          orderId: order.id,
          provider: "stripe",
          providerOrderId: sessionId,
          providerRef: paymentIntentId,
          amount: order.amount,
          paymentMode: requirePaymentMode("stripe"),
        })

      : await markStripeOrderPaid({
          orderId: order.id,
          sessionId,
          paymentIntentId,
          amount: order.amount,
          paymentMode: requirePaymentMode("stripe"),
        });

  if (confirmed) {
    return "paid";
  }

  // --------------------------------------------------
  // 10. Handle concurrent confirmation.
  //
  // Another webhook or reconciliation request
  // may have confirmed the payment while this
  // request was retrieving Stripe information.
  // --------------------------------------------------

  const current = await findStripeOrder(
    sessionId
  );

  if (
    current &&
    isValidLocalOrder(
      current,
      sessionId
    ) &&
    matchesOriginalOrder(
      order,
      current
    ) &&
    isRecordedPayment(
      current,
      paymentIntentId
    )
  ) {
    return "already_paid";
  }

  // --------------------------------------------------
  // 11. Reject inconsistent or changed orders.
  // --------------------------------------------------

  return "invalid";
}