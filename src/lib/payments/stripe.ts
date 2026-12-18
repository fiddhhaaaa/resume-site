import "server-only";

import Stripe from "stripe";

import {
  getPaymentMode,
  requirePaymentMode,
  matchesStripeSessionMode,
  type PaymentMode,
} from "@/lib/payments/payment-mode";

export type StripeSandboxConfig = {
  secretKey: string;
  publishableKey: string | null;
};

export type StripeModeConfig = StripeSandboxConfig & {
  mode: PaymentMode;
};

// --------------------------------------------------
// PAYMENT MODE PROTECTION
// --------------------------------------------------

export function isStripeSandboxEnabled(): boolean {
  return getPaymentMode("stripe") === "test";
}

export function isStripeLiveEnabled(): boolean {
  return getPaymentMode("stripe") === "live";
}

export function assertStripeSandboxEnabled(): void {
  if (!isStripeSandboxEnabled()) {
    throw new Error(
      "Stripe sandbox operations are unavailable."
    );
  }
}

// --------------------------------------------------
// MODE-AWARE CONFIGURATION
// --------------------------------------------------

export function getStripeModeConfig(): StripeModeConfig {
  const mode = requirePaymentMode("stripe");

  const secretKey =
    process.env.STRIPE_SECRET_KEY?.trim();

  const publishableKey =
    process.env
      .NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
      ?.trim() || null;

  const secretPrefixes =
    mode === "live"
      ? ["sk_live_", "rk_live_"]
      : ["sk_test_"];

  const publishablePrefix =
    mode === "live"
      ? "pk_live_"
      : "pk_test_";

  if (
    !secretKey ||
    !secretPrefixes.some(
      (prefix) =>
        secretKey.startsWith(prefix) &&
        secretKey.length > prefix.length
    )
  ) {
    throw new Error(
      mode === "test"
        ? "Stripe test secret key is not configured."
        : "Stripe live secret key is not configured."
    );
  }

  if (
    publishableKey !== null &&
    (
      !publishableKey.startsWith(
        publishablePrefix
      ) ||
      publishableKey.length <=
        publishablePrefix.length
    )
  ) {
    throw new Error(
      mode === "test"
        ? "Invalid Stripe test publishable key."
        : "Invalid Stripe live publishable key."
    );
  }

  return {
    secretKey,
    publishableKey,
    mode,
  };
}

// --------------------------------------------------
// EXISTING SANDBOX CONFIGURATION
// --------------------------------------------------

export function getStripeConfig(): StripeSandboxConfig {
  assertStripeSandboxEnabled();

  const {
    secretKey,
    publishableKey,
  } = getStripeModeConfig();

  return {
    secretKey,
    publishableKey,
  };
}

// --------------------------------------------------
// STRIPE CLIENT
// --------------------------------------------------

export function getStripeClient(): Stripe {
  const config = getStripeConfig();

  return new Stripe(config.secretKey, {
    timeout: 15000,
    maxNetworkRetries: 0,
  });
}

// --------------------------------------------------
// WEBHOOK CONFIGURATION
// --------------------------------------------------

export function getStripeModeWebhookSecret(): string {
  requirePaymentMode("stripe");

  const secret =
    process.env.STRIPE_WEBHOOK_SECRET?.trim();

  if (
    !secret ||
    !secret.startsWith("whsec_") ||
    secret.length <= "whsec_".length
  ) {
    throw new Error(
      "Stripe webhook secret is not configured."
    );
  }

  return secret;
}

export function getStripeWebhookSecret(): string {
  assertStripeSandboxEnabled();

  return getStripeModeWebhookSecret();
}

// --------------------------------------------------
// IDENTIFIER VALIDATION
// --------------------------------------------------

export function isStripeCheckoutSessionId(
  value: unknown
): value is string {
  return matchesStripeSessionMode(
    value,
    "test"
  );
}

export function isStripeModeCheckoutSessionId(
  value: unknown,
  mode: PaymentMode
): value is string {
  return matchesStripeSessionMode(
    value,
    mode
  );
}

export function isStripePaymentIntentId(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    /^pi_[A-Za-z0-9]{1,256}$/.test(value)
  );
}

// --------------------------------------------------
// MODE-AWARE STRIPE CLIENT
// --------------------------------------------------

export function getStripeModeClient(): Stripe {
  const config = getStripeModeConfig();

  return new Stripe(config.secretKey, {
    timeout: 15000,
    maxNetworkRetries: 0,
  });
}