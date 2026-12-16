import { getPaymentMode, requirePaymentMode, matchesStripeLiveMode, matchesStripeSessionMode } from "@/lib/payments/payment-mode";

import { NextResponse } from "next/server";

import type Stripe from "stripe";

import {

  getStripeModeConfig,
  getStripeModeClient,
  getStripeModeWebhookSecret,

  isStripePaymentIntentId,
} from "@/lib/payments/stripe";

import {
  confirmStripePayment,
} from "@/lib/payments/stripe-verification";

import {
  readPaymentRequestBody,
} from "@/lib/payments/request-body";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const MAX_BODY_BYTES = 256 * 1024;

const MAX_SIGNATURE_LENGTH = 4096;

const SIGNATURE_TOLERANCE_SECONDS = 300;

const EVENT_ID_RE =
  /^evt_[A-Za-z0-9]{1,256}$/;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
// SIGNATURE HEADER VALIDATION
// --------------------------------------------------

function isValidSignatureHeader(
  signature: string
): boolean {
  if (
    signature.length === 0 ||
    signature.length > MAX_SIGNATURE_LENGTH
  ) {
    return false;
  }

  const parts = signature.split(",");

  const timestamps: string[] = [];

  let validSignatureCount = 0;

  for (const part of parts) {
    const separator = part.indexOf("=");

    if (separator <= 0) {
      return false;
    }

    const key = part.slice(
      0,
      separator
    );

    const value = part.slice(
      separator + 1
    );

    if (!value) {
      return false;
    }

    if (key === "t") {
      timestamps.push(value);
    }

    if (key === "v1") {
      if (!/^[a-fA-F0-9]{64}$/.test(value)) {
        return false;
      }

      validSignatureCount += 1;
    }
  }

  // Multiple v1 signatures are allowed
  // because Stripe may rotate signing secrets.

  if (
    timestamps.length !== 1 ||
    validSignatureCount === 0
  ) {
    return false;
  }

  const rawTimestamp = timestamps[0];

  if (!/^\d{1,12}$/.test(rawTimestamp)) {
    return false;
  }

  const timestamp = Number(rawTimestamp);

  if (
    !Number.isSafeInteger(timestamp) ||
    timestamp <= 0
  ) {
    return false;
  }

  const now = Math.floor(
    Date.now() / 1000
  );

  // Reject both stale and excessively
  // future-dated webhook signatures.

  return (
    Math.abs(now - timestamp) <=
    SIGNATURE_TOLERANCE_SECONDS
  );
}

// --------------------------------------------------
// EVENT VALIDATION
// --------------------------------------------------

function isValidEvent(
  value: unknown
): value is Stripe.Event {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return false;
  }

  const event =
    value as Record<string, unknown>;

  return (
    event.object === "event" &&
    typeof event.id === "string" &&
    EVENT_ID_RE.test(event.id) &&
    typeof event.type === "string" &&
    event.type.length > 0 &&
    event.type.length <= 200 &&
    matchesStripeLiveMode(event.livemode, requirePaymentMode("stripe")) &&
    event.data !== null &&
    typeof event.data === "object" &&
    !Array.isArray(event.data)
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
// STRIPE WEBHOOK ENDPOINT
// --------------------------------------------------

export async function POST(req: Request) {
  try {
    // --------------------------------------------------
    // 1. Enforce independent sandbox protection.
    //
    // Existing payments must remain confirmable
    // when customer checkout launch flags are off.
    //
    // Live Stripe processing is not enabled.
    // --------------------------------------------------

    if (getPaymentMode("stripe") === null) {
      return reply(
        {
          error: "Webhook unavailable.",
        },
        503
      );
    }

    getStripeModeConfig();

    const webhookSecret =
      getStripeModeWebhookSecret();

    // --------------------------------------------------
    // 2. Validate the signature header.
    // --------------------------------------------------

    const signature = req.headers.get(
      "stripe-signature"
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

    if (
      !isValidSignatureHeader(signature)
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
    // 3. Read the original request body.
    //
    // Never parse or reserialize the JSON
    // before Stripe signature verification.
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
    // 4. Authenticate the webhook using
    // the official Stripe SDK.
    //
    // Creating the Stripe client does not
    // initiate a network request.
    // --------------------------------------------------

    const stripe = getStripeModeClient();

    let event: Stripe.Event;

    try {
      event =
        stripe.webhooks.constructEvent(
          rawBody,
          signature,
          webhookSecret,
          SIGNATURE_TOLERANCE_SECONDS
        );
    } catch {
      return reply(
        {
          error:
            "Invalid webhook signature or payload.",
        },
        400
      );
    }

    // --------------------------------------------------
    // 5. Validate the authenticated event.
    //
    // Reject malformed or live-mode events.
    // --------------------------------------------------

    if (!isValidEvent(event)) {
      return reply(
        {
          error:
            "Invalid webhook event.",
        },
        400
      );
    }

    // This integration uses the platform
    // account directly, not Stripe Connect.

    if (
      event.account !== undefined &&
      event.account !== null
    ) {
      return reply(
        {
          error:
            "Unsupported webhook account.",
        },
        400
      );
    }

    // --------------------------------------------------
    // 6. Process supported Checkout events.
    //
    // Other authenticated event types are
    // acknowledged without changing orders.
    // --------------------------------------------------

    if (
      event.type !==
        "checkout.session.completed" &&
      event.type !==
        "checkout.session.async_payment_succeeded"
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
    // 7. Validate the Checkout Session object.
    // --------------------------------------------------

    const session = event.data.object;

    if (
      !session ||
      typeof session !== "object" ||
      Array.isArray(session) ||
      session.object !== "checkout.session" ||
      !matchesStripeLiveMode(session.livemode, requirePaymentMode("stripe")) ||
      session.mode !== "payment" ||
      !matchesStripeSessionMode(session.id, requirePaymentMode("stripe"))
    ) {
      return reply(
        {
          error:
            "Invalid Checkout Session.",
        },
        400
      );
    }

    // --------------------------------------------------
    // 8. Identify Posting Global payments.
    //
    // Unrelated sessions using the same
    // Stripe account must not modify orders.
    // --------------------------------------------------

    const metadata = session.metadata;

    if (
      !metadata ||
      typeof metadata !== "object" ||
      Array.isArray(metadata) ||
      typeof metadata.order_id !== "string" ||
      !UUID_RE.test(metadata.order_id) ||
      metadata.country !== "AE" ||
      metadata.currency !== "AED" ||
      (
        metadata.payment_option !== "prepaid" &&
        metadata.payment_option !== "pay_after"
      ) ||
      session.client_reference_id !==
        metadata.order_id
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
    // 9. Extract the payment identifiers.
    //
    // Webhook amounts and payment statuses
    // are not sufficient proof of payment.
    // --------------------------------------------------

    const sessionId = session.id;

    const paymentIntentId =
      extractPaymentIntentId(
        session.payment_intent
      );

    if (!paymentIntentId) {
      return reply(
        {
          error:
            "Payment confirmation pending.",
        },
        503
      );
    }

    // --------------------------------------------------
    // 10. Recheck sandbox protection before
    // invoking the payment verification service.
    // --------------------------------------------------

    if (getPaymentMode("stripe") === null) {
      return reply(
        {
          error: "Webhook unavailable.",
        },
        503
      );
    }

    // --------------------------------------------------
    // 11. Verify the actual payment.
    //
    // The centralized service retrieves:
    //
    // - Checkout Session
    // - Payment Intent
    // - Charge
    //
    // It validates the local order association,
    // amount, currency and captured payment.
    // --------------------------------------------------

    const result =
      await confirmStripePayment(
        sessionId,
        paymentIntentId
      );

    // --------------------------------------------------
    // 12. Acknowledge confirmed payments.
    //
    // Duplicate notifications are safe and
    // must not repeat the financial update.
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
    // 13. Handle pending confirmations.
    //
    // Return a retryable response when the
    // remote payment is not yet confirmed.
    // --------------------------------------------------

    if (result === "pending") {
      return reply(
        {
          error:
            "Payment confirmation pending.",
        },
        503
      );
    }

    // --------------------------------------------------
    // 14. Handle missing local associations.
    //
    // A matching application session may
    // arrive before its local association
    // has been committed.
    //
    // Do not silently acknowledge it.
    // --------------------------------------------------

    if (result === "not_found") {
      console.error(
        "Stripe webhook order association unavailable."
      );

      return reply(
        {
          error:
            "Order association unavailable.",
        },
        503
      );
    }

    // --------------------------------------------------
    // 15. Reject payment mismatches.
    // --------------------------------------------------

    console.error(
      "Stripe webhook payment verification failed."
    );

    return reply(
      {
        error:
          "Payment verification failed.",
      },
      400
    );
  } catch {
    // Never expose raw webhook payloads,
    // signatures, credentials, private tokens,
    // customer details or provider errors.

    console.error(
      "Stripe webhook processing failed."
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