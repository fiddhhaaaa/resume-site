import assert from "node:assert/strict";

import {
  isStripeSandboxEnabled,
  assertStripeSandboxEnabled,
  getStripeConfig,
  getStripeClient,
  getStripeWebhookSecret,
  isStripeCheckoutSessionId,
  isStripePaymentIntentId,
} from "../src/lib/payments/stripe";

const ENV_KEYS = [
  "NODE_ENV",
  "VERCEL_ENV",
  "PAYMENT_PROVIDER",
  "STRIPE_SANDBOX_ENABLED",
  "STRIPE_SECRET_KEY",
  "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "PRIVACY_DELETION_ENABLED",
  "PREPAID_ENABLED",
  "PREPAID_IN_ENABLED",
  "PREPAID_AE_ENABLED",
  "PAY_AFTER_ENABLED",
  "PAY_AFTER_IN_PREVIEW_READY",
  "PAY_AFTER_IN_ENABLED",
  "PAY_AFTER_AE_ENABLED",
] as const;

const env = process.env as Record<
  string,
  string | undefined
>;

const originalEnv = new Map(
  ENV_KEYS.map((key) => [key, env[key]])
);

const TEST_SECRET =
  "sk_test_fakec";

const TEST_PUBLISHABLE =
  "pk_test_syntheticStripePublishable123";

const TEST_WEBHOOK =
  "whsec_syntheticStripeWebhook123";

let passed = 0;
let failed = 0;
let total = 0;

function resetEnvironment() {
  for (const key of ENV_KEYS) {
    delete env[key];
  }

  env.NODE_ENV = "test";
  env.VERCEL_ENV = "development";

  env.PAYMENT_PROVIDER = "razorpay";

  env.STRIPE_SANDBOX_ENABLED = "true";

  env.STRIPE_SECRET_KEY = TEST_SECRET;

  env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY =
    TEST_PUBLISHABLE;

  env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK;

  env.PRIVACY_DELETION_ENABLED = "false";

  env.PREPAID_ENABLED = "false";
  env.PREPAID_IN_ENABLED = "false";
  env.PREPAID_AE_ENABLED = "false";

  env.PAY_AFTER_ENABLED = "false";
  env.PAY_AFTER_IN_PREVIEW_READY = "false";
  env.PAY_AFTER_IN_ENABLED = "false";
  env.PAY_AFTER_AE_ENABLED = "false";
}

function restoreEnvironment() {
  for (const [key, value] of originalEnv) {
    if (value === undefined) {
      delete env[key];
    } else {
      env[key] = value;
    }
  }
}

function test(
  name: string,
  run: () => void
) {
  total++;

  resetEnvironment();

  try {
    run();

    passed++;

    console.log(`PASS: ${name}`);
  } catch (error: unknown) {
    failed++;

    console.error(`FAIL: ${name}`);

    console.error(
      error instanceof Error
        ? error.name
        : "Unknown error"
    );
  }
}

function runTests() {
  console.log(
    "Stripe configuration security tests"
  );

  console.log(
    "----------------------------------------"
  );

  // ========================================
  // SANDBOX ENVIRONMENT PROTECTION
  // ========================================

  test(
    "ST01 - Explicit sandbox flag accepted",
    () => {
      assert.equal(
        isStripeSandboxEnabled(),
        true
      );

      assert.doesNotThrow(
        assertStripeSandboxEnabled
      );
    }
  );

  test(
    "ST02 - Disabled sandbox rejected",
    () => {
      env.STRIPE_SANDBOX_ENABLED = "false";

      assert.equal(
        isStripeSandboxEnabled(),
        false
      );

      assert.throws(
        assertStripeSandboxEnabled
      );
    }
  );

  test(
    "ST03 - Missing sandbox flag rejected",
    () => {
      delete env.STRIPE_SANDBOX_ENABLED;

      assert.equal(
        isStripeSandboxEnabled(),
        false
      );

      assert.throws(
        getStripeConfig
      );
    }
  );

  test(
    "ST04 - Invalid sandbox flag rejected",
    () => {
      for (const value of [
        "",
        "TRUE",
        "1",
        "yes",
        " true ",
      ]) {
        env.STRIPE_SANDBOX_ENABLED = value;

        assert.equal(
          isStripeSandboxEnabled(),
          false
        );

        assert.throws(
          getStripeConfig
        );
      }
    }
  );

  test(
    "ST05 - Vercel production sandbox blocked",
    () => {
      env.VERCEL_ENV = "production";

      assert.equal(
        isStripeSandboxEnabled(),
        false
      );

      assert.throws(
        getStripeConfig
      );

      assert.throws(
        getStripeClient
      );

      assert.throws(
        getStripeWebhookSecret
      );
    }
  );

  test(
    "ST06 - Vercel preview sandbox allowed",
    () => {
      env.VERCEL_ENV = "preview";

      assert.equal(
        isStripeSandboxEnabled(),
        true
      );
    }
  );

  test(
    "ST07 - Local production build sandbox allowed",
    () => {
      env.NODE_ENV = "production";

      delete env.VERCEL_ENV;

      assert.equal(
        isStripeSandboxEnabled(),
        true
      );
    }
  );

  test(
    "ST08 - Stripe configuration independent of Razorpay provider",
    () => {
      env.PAYMENT_PROVIDER = "razorpay";

      assert.equal(
        getStripeConfig().secretKey,
        TEST_SECRET
      );
    }
  );

  // ========================================
  // SECRET KEY VALIDATION
  // ========================================

  test(
    "ST09 - Valid test secret accepted",
    () => {
      const config = getStripeConfig();

      assert.equal(
        config.secretKey,
        TEST_SECRET
      );
    }
  );

  test(
    "ST10 - Missing secret rejected",
    () => {
      delete env.STRIPE_SECRET_KEY;

      assert.throws(
        getStripeConfig
      );
    }
  );

  test(
    "ST11 - Empty secret rejected",
    () => {
      env.STRIPE_SECRET_KEY = "   ";

      assert.throws(
        getStripeConfig
      );
    }
  );

  test(
    "ST12 - Live secret rejected",
    () => {
      env.STRIPE_SECRET_KEY =
        "sk_live_faked";

      assert.throws(
        getStripeConfig
      );

      assert.throws(
        getStripeClient
      );
    }
  );

  test(
    "ST13 - Invalid secret prefix rejected",
    () => {
      env.STRIPE_SECRET_KEY =
        "invalid_synthetic_secret";

      assert.throws(
        getStripeConfig
      );
    }
  );

  test(
    "ST14 - Secret prefix without value rejected",
    () => {
      env.STRIPE_SECRET_KEY = "sk_test_";

      assert.throws(
        getStripeConfig
      );
    }
  );

  test(
    "ST15 - Secret whitespace trimmed",
    () => {
      env.STRIPE_SECRET_KEY =
        `  ${TEST_SECRET}  `;

      assert.equal(
        getStripeConfig().secretKey,
        TEST_SECRET
      );
    }
  );

  // ========================================
  // PUBLISHABLE KEY VALIDATION
  // ========================================

  test(
    "ST16 - Valid publishable key accepted",
    () => {
      assert.equal(
        getStripeConfig().publishableKey,
        TEST_PUBLISHABLE
      );
    }
  );

  test(
    "ST17 - Missing optional publishable key allowed",
    () => {
      delete env
        .NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;

      assert.equal(
        getStripeConfig().publishableKey,
        null
      );
    }
  );

  test(
    "ST18 - Live publishable key rejected",
    () => {
      env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY =
        "pk_live_synthetic123";

      assert.throws(
        getStripeConfig
      );
    }
  );

  test(
    "ST19 - Invalid publishable key rejected",
    () => {
      for (const value of [
        "invalid_key",
        "pk_test_",
        TEST_SECRET,
      ]) {
        env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY =
          value;

        assert.throws(
          getStripeConfig
        );
      }
    }
  );

  // ========================================
  // WEBHOOK SECRET VALIDATION
  // ========================================

  test(
    "ST20 - Valid webhook secret accepted",
    () => {
      assert.equal(
        getStripeWebhookSecret(),
        TEST_WEBHOOK
      );
    }
  );

  test(
    "ST21 - Missing webhook secret rejected",
    () => {
      delete env.STRIPE_WEBHOOK_SECRET;

      assert.throws(
        getStripeWebhookSecret
      );
    }
  );

  test(
    "ST22 - Invalid webhook secret rejected",
    () => {
      for (const value of [
        "",
        "whsec_",
        "invalid_secret",
        TEST_SECRET,
      ]) {
        env.STRIPE_WEBHOOK_SECRET = value;

        assert.throws(
          getStripeWebhookSecret
        );
      }
    }
  );

  test(
    "ST23 - Webhook secret not required for client configuration",
    () => {
      delete env.STRIPE_WEBHOOK_SECRET;

      assert.doesNotThrow(
        getStripeConfig
      );
    }
  );

  // ========================================
  // CHECKOUT SESSION IDENTIFIERS
  // ========================================

  test(
    "ST24 - Valid test Checkout Session ID accepted",
    () => {
      assert.equal(
        isStripeCheckoutSessionId(
          "cs_test_Synthetic123"
        ),
        true
      );
    }
  );

  test(
    "ST25 - Live Checkout Session ID rejected",
    () => {
      assert.equal(
        isStripeCheckoutSessionId(
          "cs_live_Synthetic123"
        ),
        false
      );
    }
  );

  test(
    "ST26 - Invalid Checkout Session IDs rejected",
    () => {
      for (const value of [
        null,
        undefined,
        123,
        {},
        [],
        "",
        "cs_test_",
        "cs_test_invalid/id",
        "cs_test_invalid id",
        "cs_test_" + "a".repeat(257),
        "pi_Synthetic123",
      ]) {
        assert.equal(
          isStripeCheckoutSessionId(value),
          false
        );
      }
    }
  );

  // ========================================
  // PAYMENT INTENT IDENTIFIERS
  // ========================================

  test(
    "ST27 - Valid Payment Intent ID accepted",
    () => {
      assert.equal(
        isStripePaymentIntentId(
          "pi_Synthetic123"
        ),
        true
      );
    }
  );

  test(
    "ST28 - Invalid Payment Intent IDs rejected",
    () => {
      for (const value of [
        null,
        undefined,
        123,
        {},
        [],
        "",
        "pi_",
        "pi_invalid/id",
        "pi_invalid id",
        "pi_" + "a".repeat(257),
        "cs_test_Synthetic123",
      ]) {
        assert.equal(
          isStripePaymentIntentId(value),
          false
        );
      }
    }
  );

  // ========================================
  // CLIENT AND CONFIGURATION SAFETY
  // ========================================

  test(
    "ST29 - Stripe client created without API request",
    () => {
      const client = getStripeClient();

      assert.ok(client);
      assert.ok(client.checkout);
      assert.ok(client.paymentIntents);
      assert.ok(client.webhooks);
    }
  );

  test(
    "ST30 - Sandbox configuration evaluated dynamically",
    () => {
      assert.doesNotThrow(
        getStripeConfig
      );

      env.STRIPE_SANDBOX_ENABLED = "false";

      assert.throws(
        getStripeConfig
      );

      assert.throws(
        getStripeClient
      );

      assert.throws(
        getStripeWebhookSecret
      );

      env.STRIPE_SANDBOX_ENABLED = "true";

      assert.doesNotThrow(
        getStripeConfig
      );
    }
  );

  test(
    "ST31 - Invalid credentials not exposed in errors",
    () => {
      const invalidSecret =
        "sk_live_fakee";

      env.STRIPE_SECRET_KEY =
        invalidSecret;

      assert.throws(
        getStripeConfig,
        (error: unknown) => {
          return (
            error instanceof Error &&
            !error.message.includes(
              invalidSecret
            )
          );
        }
      );
    }
  );

  test(
    "ST32 - All launch flags cannot bypass production protection",
    () => {
      env.VERCEL_ENV = "production";

      env.PRIVACY_DELETION_ENABLED = "true";

      env.PREPAID_ENABLED = "true";
      env.PREPAID_IN_ENABLED = "true";
      env.PREPAID_AE_ENABLED = "true";

      env.PAY_AFTER_ENABLED = "true";
      env.PAY_AFTER_IN_ENABLED = "true";
      env.PAY_AFTER_AE_ENABLED = "true";

      assert.equal(
        isStripeSandboxEnabled(),
        false
      );

      assert.throws(
        getStripeClient
      );
    }
  );
}

try {
  runTests();
} finally {
  restoreEnvironment();

  console.log(
    "----------------------------------------"
  );

  console.log(
    `RESULT: ${passed}/${total} checks passed`
  );

  console.log(
    `FAILED: ${failed}`
  );

  console.log(
    "Original environment restored."
  );

  console.log(
    "No Stripe API methods invoked."
  );

  console.log(
    "No database changes made."
  );

  if (failed !== 0 || total !== 32) {
    process.exitCode = 1;
  }
}