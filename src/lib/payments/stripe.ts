import "server-only";

import Stripe from "stripe";

export type StripeSandboxConfig = {
  secretKey: string;
  publishableKey: string | null;
};

/**
 * Stripe sandbox is permitted only when explicitly
 * enabled and never in Vercel production.
 */
export function isStripeSandboxEnabled(): boolean {
  if (process.env.VERCEL_ENV === "production") {
    return false;
  }

  return (
    process.env.STRIPE_SANDBOX_ENABLED === "true"
  );
}

/**
 * Fail closed when Stripe sandbox operations
 * are not permitted.
 */
export function assertStripeSandboxEnabled(): void {
  if (!isStripeSandboxEnabled()) {
    throw new Error(
      "Stripe sandbox operations are unavailable."
    );
  }
}

/**
 * Validate Stripe credentials without exposing
 * secret values in errors or logs.
 */
export function getStripeConfig(): StripeSandboxConfig {
  assertStripeSandboxEnabled();

  const secretKey =
    process.env.STRIPE_SECRET_KEY?.trim();

  const publishableKey =
    process.env
      .NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
      ?.trim() || null;

  if (
    !secretKey ||
    !secretKey.startsWith("sk_test_") ||
    secretKey.length <= "sk_test_".length
  ) {
    throw new Error(
      "Stripe test secret key is not configured."
    );
  }

  if (
    publishableKey !== null &&
    (
      !publishableKey.startsWith("pk_test_") ||
      publishableKey.length <= "pk_test_".length
    )
  ) {
    throw new Error(
      "Invalid Stripe test publishable key."
    );
  }

  return {
    secretKey,
    publishableKey,
  };
}

/**
 * Create an authenticated server-side Stripe client.
 *
 * Configuration is checked on every invocation.
 * No Stripe API requests are made here.
 */
export function getStripeClient(): Stripe {
  const config = getStripeConfig();

  return new Stripe(config.secretKey, {
    timeout: 15000,
    maxNetworkRetries: 0,
  });
}

/**
 * Validate the webhook signing secret separately.
 *
 * Checkout and read-only API operations do not
 * require the webhook secret.
 */
export function getStripeWebhookSecret(): string {
  assertStripeSandboxEnabled();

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

/**
 * Validate Stripe Checkout Session identifiers.
 */
export function isStripeCheckoutSessionId(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    /^cs_test_[A-Za-z0-9]{1,256}$/.test(value)
  );
}

/**
 * Validate Stripe Payment Intent identifiers.
 *
 * Payment Intent identifiers alone do not
 * establish whether a payment is in test mode.
 */
export function isStripePaymentIntentId(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    /^pi_[A-Za-z0-9]{1,256}$/.test(value)
  );
}