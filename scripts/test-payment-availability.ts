import assert from "node:assert/strict";

import type {
  CountryCode,
  PaymentOption,
} from "../src/config/prices";

import {
  isPrepaidGloballyEnabled,
  isPayAfterGloballyEnabled,
  isPrepaidAvailable,
  isPayAfterAvailable,
  isPaymentOptionAvailable,
  getPaymentAvailability,
} from "../src/config/payment-availability";

import {
  isStripeSandboxEnabled,
} from "../src/lib/payments/stripe";

// --------------------------------------------------
// EXPECTED IMPLEMENTATION READINESS
// --------------------------------------------------

// This argument changes test expectations only.
// It does not enable application payments.

const EXPECT_UAE_READY = true;

// --------------------------------------------------
// MUTABLE TEST ENVIRONMENT
// --------------------------------------------------

const env = process.env as Record<
  string,
  string | undefined
>;

// --------------------------------------------------
// ENVIRONMENT ISOLATION
// --------------------------------------------------

const ENV_KEYS = [
  "PREPAID_ENABLED",
  "PAY_AFTER_ENABLED",
  "PAY_AFTER_IN_PREVIEW_READY",
  "PREPAID_IN_ENABLED",
  "PREPAID_AE_ENABLED",
  "PAY_AFTER_IN_ENABLED",
  "PAY_AFTER_AE_ENABLED",
  "PAYMENT_PROVIDER",
  "RAZORPAY_SANDBOX_ENABLED",
  "STRIPE_SANDBOX_ENABLED",
  "STRIPE_SECRET_KEY",
  "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "PRIVACY_DELETE_ENABLED",
  "DATABASE_URL",
  "NODE_ENV",
  "VERCEL_ENV",
] as const;

type EnvKey = (typeof ENV_KEYS)[number];

type TestEnvironment = Partial<
  Record<EnvKey, string>
>;

const originalEnvironment = new Map<
  EnvKey,
  string | undefined
>();

for (const key of ENV_KEYS) {
  originalEnvironment.set(key, env[key]);
}

// --------------------------------------------------
// DEFAULT TEST ENVIRONMENT
// --------------------------------------------------

const BASE_ENVIRONMENT: TestEnvironment = {
  PREPAID_ENABLED: "false",
  PAY_AFTER_ENABLED: "false",
  PAY_AFTER_IN_PREVIEW_READY: "false",

  PREPAID_IN_ENABLED: "false",
  PREPAID_AE_ENABLED: "false",

  PAY_AFTER_IN_ENABLED: "false",
  PAY_AFTER_AE_ENABLED: "false",

  PRIVACY_DELETE_ENABLED: "false",

  PAYMENT_PROVIDER: "razorpay",

  RAZORPAY_SANDBOX_ENABLED: "true",
  STRIPE_SANDBOX_ENABLED: "false",

  STRIPE_SECRET_KEY:
    "sk_test_fake9",

  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:
    "pk_test_synthetic_availability",

  NODE_ENV: "test",
  VERCEL_ENV: "development",
};

const INDIA_PREPAID_ENABLED: TestEnvironment = {
  PREPAID_ENABLED: "true",
  PREPAID_IN_ENABLED: "true",
};

const UAE_PREPAID_ENABLED: TestEnvironment = {
  PREPAID_ENABLED: "true",
  PREPAID_AE_ENABLED: "true",
  STRIPE_SANDBOX_ENABLED: "true",
};

const ALL_PAYMENT_FLAGS_ENABLED: TestEnvironment = {
  PREPAID_ENABLED: "true",
  PREPAID_IN_ENABLED: "true",
  PREPAID_AE_ENABLED: "true",

  PAY_AFTER_ENABLED: "true",
  PAY_AFTER_IN_ENABLED: "true",
  PAY_AFTER_AE_ENABLED: "true",

  RAZORPAY_SANDBOX_ENABLED: "true",
  STRIPE_SANDBOX_ENABLED: "true",
};

const INVALID_FLAG_VALUES = [
  "",
  "TRUE",
  "True",
  "1",
  "yes",
  "on",
  "enabled",
  " true",
  "true ",
  "false",
  "null",
  "undefined",
];

// --------------------------------------------------
// ENVIRONMENT HELPERS
// --------------------------------------------------

function resetEnvironment(): void {
  for (const key of ENV_KEYS) {
    delete env[key];
  }

  configure(BASE_ENVIRONMENT);
}

function configure(
  overrides: TestEnvironment
): void {
  for (const key of ENV_KEYS) {
    const value = overrides[key];

    if (value !== undefined) {
      env[key] = value;
    }
  }
}

function restoreEnvironment(): void {
  for (const key of ENV_KEYS) {
    const value = originalEnvironment.get(key);

    if (value === undefined) {
      delete env[key];
    } else {
      env[key] = value;
    }
  }
}

// --------------------------------------------------
// TEST RUNNER
// --------------------------------------------------

let passed = 0;
let failed = 0;
let total = 0;

function test(
  name: string,
  fn: () => void
): void {
  total++;

  resetEnvironment();

  try {
    fn();

    assert.equal(
      env.DATABASE_URL,
      undefined,
      "Database configuration must remain isolated."
    );

    passed++;

    console.log("PASS: " + name);
  } catch (error: unknown) {
    failed++;

    console.error("FAIL: " + name);

    console.error(
      error instanceof Error
        ? error.message
        : "Unknown test failure"
    );
  }
}

// --------------------------------------------------
// AUTOMATED TEST SUITE
// --------------------------------------------------

function main(): void {
  console.log(
    "Payment availability security tests"
  );

  console.log(
    "Expected UAE implementation readiness:",
    EXPECT_UAE_READY
  );

  console.log(
    "----------------------------------------"
  );

  // ------------------------------------------------
  // EXISTING PAYMENT AVAILABILITY TESTS
  // ------------------------------------------------

  test(
    "LP01 - All payment flags disabled",
    () => {
      assert.equal(
        isPrepaidGloballyEnabled(),
        false
      );

      assert.equal(
        isPayAfterGloballyEnabled(),
        false
      );

      for (const country of ["IN", "AE"] as const) {
        assert.equal(
          isPrepaidAvailable(country),
          false
        );

        assert.equal(
          isPayAfterAvailable(country),
          false
        );
      }
    }
  );

  test(
    "LP02 - India prepaid country flag alone is insufficient",
    () => {
      configure({
        PREPAID_IN_ENABLED: "true",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );
    }
  );

  test(
    "LP03 - Global prepaid flag alone is insufficient",
    () => {
      configure({
        PREPAID_ENABLED: "true",
      });

      assert.equal(
        isPrepaidGloballyEnabled(),
        true
      );

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );
    }
  );

  test(
    "LP04 - India prepaid sandbox configuration is available",
    () => {
      configure(INDIA_PREPAID_ENABLED);

      assert.equal(
        isPrepaidAvailable("IN"),
        true
      );

      assert.equal(
        isPaymentOptionAvailable(
          "IN",
          "prepaid"
        ),
        true
      );
    }
  );

  test(
    "LP05 - UAE prepaid respects implementation readiness",
    () => {
      configure(UAE_PREPAID_ENABLED);

      assert.equal(
        isStripeSandboxEnabled(),
        true
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );
    }
  );

  test(
    "LP06 - India pay-after remains unavailable",
    () => {
      configure({
        PAY_AFTER_ENABLED: "true",
        PAY_AFTER_IN_ENABLED: "true",
      });

      assert.equal(
        isPayAfterGloballyEnabled(),
        true
      );

      assert.equal(
        isPayAfterAvailable("IN"),
        false
      );
    }
  );

  test(
    "LP07 - UAE pay-after remains unavailable",
    () => {
      configure({
        PAY_AFTER_ENABLED: "true",
        PAY_AFTER_AE_ENABLED: "true",
      });

      assert.equal(
        isPayAfterAvailable("AE"),
        false
      );
    }
  );

  test(
    "LP08 - Missing flags fail closed",
    () => {
      configure(INDIA_PREPAID_ENABLED);

      delete env.PREPAID_ENABLED;

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );

      configure(INDIA_PREPAID_ENABLED);

      delete env.PREPAID_IN_ENABLED;

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );

      delete env.PAY_AFTER_ENABLED;

      assert.equal(
        isPayAfterGloballyEnabled(),
        false
      );
    }
  );

  test(
    "LP09 - Invalid flag values fail closed",
    () => {
      for (const value of INVALID_FLAG_VALUES) {
        configure({
          PREPAID_ENABLED: value,
          PREPAID_IN_ENABLED: "true",
        });

        assert.equal(
          isPrepaidGloballyEnabled(),
          false
        );

        assert.equal(
          isPrepaidAvailable("IN"),
          false
        );

        configure({
          PREPAID_ENABLED: "true",
          PREPAID_IN_ENABLED: value,
        });

        assert.equal(
          isPrepaidAvailable("IN"),
          false
        );

        configure({
          PAY_AFTER_ENABLED: value,
        });

        assert.equal(
          isPayAfterGloballyEnabled(),
          false
        );
      }
    }
  );

  test(
    "LP10 - Unsupported countries are rejected",
    () => {
      configure(ALL_PAYMENT_FLAGS_ENABLED);

      const invalidCountries = [
        "US",
        "GB",
        "SA",
        "in",
        "",
        "__proto__",
        "constructor",
        null,
        undefined,
      ];

      for (const value of invalidCountries) {
        const country = value as CountryCode;

        assert.equal(
          isPrepaidAvailable(country),
          false
        );

        assert.equal(
          isPayAfterAvailable(country),
          false
        );
      }
    }
  );

  test(
    "LP11 - Unsupported payment options are rejected",
    () => {
      configure(ALL_PAYMENT_FLAGS_ENABLED);

      const invalidOptions = [
        "credit",
        "cash",
        "pay_now",
        "PREPAID",
        "",
        null,
        undefined,
      ];

      for (const country of ["IN", "AE"] as const) {
        for (const value of invalidOptions) {
          assert.equal(
            isPaymentOptionAvailable(
              country,
              value as PaymentOption
            ),
            false
          );
        }
      }
    }
  );

  test(
    "LP12 - Unsupported payment providers are rejected",
    () => {
      configure(INDIA_PREPAID_ENABLED);

      for (const provider of [
        "",
        "stripe",
        "paypal",
        "RAZORPAY",
        "unknown",
      ]) {
        configure({
          PAYMENT_PROVIDER: provider,
        });

        assert.equal(
          isPrepaidAvailable("IN"),
          false
        );
      }

      delete env.PAYMENT_PROVIDER;

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );
    }
  );

  test(
    "LP13 - Razorpay sandbox must be explicitly enabled",
    () => {
      configure(INDIA_PREPAID_ENABLED);

      for (const value of [
        "false",
        "TRUE",
        "1",
        "",
        "yes",
      ]) {
        configure({
          RAZORPAY_SANDBOX_ENABLED: value,
        });

        assert.equal(
          isPrepaidAvailable("IN"),
          false
        );
      }

      delete env.RAZORPAY_SANDBOX_ENABLED;

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );
    }
  );

  test(
    "LP14 - Razorpay blocked in Vercel production",
    () => {
      configure({
        ...INDIA_PREPAID_ENABLED,
        VERCEL_ENV: "production",
        NODE_ENV: "production",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );

      configure({
        NODE_ENV: "development",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );
    }
  );

  test(
    "LP15 - Development provider blocked in production",
    () => {
      configure({
        ...INDIA_PREPAID_ENABLED,
        PAYMENT_PROVIDER: "dev",
        NODE_ENV: "production",
        VERCEL_ENV: "development",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );

      configure({
        NODE_ENV: "development",
        VERCEL_ENV: "production",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );
    }
  );

  test(
    "LP16 - India and UAE availability remain isolated",
    () => {
      configure({
        ...UAE_PREPAID_ENABLED,
        PREPAID_IN_ENABLED: "false",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );

      configure({
        PREPAID_IN_ENABLED: "true",
        PREPAID_AE_ENABLED: "false",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        true
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );
    }
  );

  // LP17-LP20 are reserved for API tests.

  test(
    "LP21 - Development provider available locally",
    () => {
      configure({
        ...INDIA_PREPAID_ENABLED,
        PAYMENT_PROVIDER: "dev",
        NODE_ENV: "development",
        VERCEL_ENV: "development",
        RAZORPAY_SANDBOX_ENABLED: "false",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        true
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );
    }
  );

  test(
    "LP22 - All flags cannot override implementation readiness",
    () => {
      configure(ALL_PAYMENT_FLAGS_ENABLED);

      assert.equal(
        isPrepaidAvailable("IN"),
        true
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );

      assert.equal(
        isPayAfterAvailable("IN"),
        false
      );

      assert.equal(
        isPayAfterAvailable("AE"),
        false
      );
    }
  );

  test(
    "LP23 - Generic availability matches individual functions",
    () => {
      configure(ALL_PAYMENT_FLAGS_ENABLED);

      for (const country of ["IN", "AE"] as const) {
        assert.equal(
          isPaymentOptionAvailable(
            country,
            "prepaid"
          ),
          isPrepaidAvailable(country)
        );

        assert.equal(
          isPaymentOptionAvailable(
            country,
            "pay_after"
          ),
          isPayAfterAvailable(country)
        );
      }
    }
  );

  test(
    "LP24 - Country availability summary is consistent",
    () => {
      configure(INDIA_PREPAID_ENABLED);

      assert.deepEqual(
        getPaymentAvailability("IN"),
        {
          country: "IN",
          prepaid: true,
          payAfter: false,
        }
      );

      assert.deepEqual(
        getPaymentAvailability("AE"),
        {
          country: "AE",
          prepaid: false,
          payAfter: false,
        }
      );
    }
  );

  test(
    "LP25 - Availability is evaluated dynamically",
    () => {
      configure(INDIA_PREPAID_ENABLED);

      assert.equal(
        isPrepaidAvailable("IN"),
        true
      );

      configure({
        PREPAID_ENABLED: "false",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );

      configure({
        PREPAID_ENABLED: "true",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        true
      );

      configure({
        PREPAID_IN_ENABLED: "false",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );
    }
  );

  test(
    "LP26 - Explicit sandbox allowed in local production build",
    () => {
      configure({
        ...INDIA_PREPAID_ENABLED,
        PAYMENT_PROVIDER: "razorpay",
        NODE_ENV: "production",
        RAZORPAY_SANDBOX_ENABLED: "true",
      });

      delete env.VERCEL_ENV;

      assert.equal(
        isPrepaidAvailable("IN"),
        true
      );
    }
  );

  test(
    "LP27 - Explicit sandbox allowed in Vercel preview",
    () => {
      configure({
        ...INDIA_PREPAID_ENABLED,
        NODE_ENV: "production",
        VERCEL_ENV: "preview",
        RAZORPAY_SANDBOX_ENABLED: "true",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        true
      );
    }
  );

  test(
    "LP28 - Vercel production remains blocked with all flags enabled",
    () => {
      configure({
        ...ALL_PAYMENT_FLAGS_ENABLED,
        PAYMENT_PROVIDER: "razorpay",
        NODE_ENV: "production",
        VERCEL_ENV: "production",
      });

      for (const country of ["IN", "AE"] as const) {
        assert.equal(
          isPrepaidAvailable(country),
          false
        );

        assert.equal(
          isPayAfterAvailable(country),
          false
        );
      }
    }
  );

  // ------------------------------------------------
  // ADDITIONAL STRIPE UAE AVAILABILITY TESTS
  // ------------------------------------------------

  test(
    "UA01 - UAE country flag alone is insufficient",
    () => {
      configure({
        PREPAID_AE_ENABLED: "true",
        STRIPE_SANDBOX_ENABLED: "true",
      });

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );
    }
  );

  test(
    "UA02 - Global prepaid flag alone is insufficient",
    () => {
      configure({
        PREPAID_ENABLED: "true",
        STRIPE_SANDBOX_ENABLED: "true",
      });

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );
    }
  );

  test(
    "UA03 - UAE sandbox respects implementation readiness",
    () => {
      configure(UAE_PREPAID_ENABLED);

      assert.equal(
        isStripeSandboxEnabled(),
        true
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );

      assert.equal(
        isPaymentOptionAvailable(
          "AE",
          "prepaid"
        ),
        EXPECT_UAE_READY
      );
    }
  );

  test(
    "UA04 - Disabled Stripe sandbox blocks UAE checkout",
    () => {
      configure({
        ...UAE_PREPAID_ENABLED,
        STRIPE_SANDBOX_ENABLED: "false",
      });

      assert.equal(
        isStripeSandboxEnabled(),
        false
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );
    }
  );

  test(
    "UA05 - Missing Stripe sandbox flag fails closed",
    () => {
      configure(UAE_PREPAID_ENABLED);

      delete env.STRIPE_SANDBOX_ENABLED;

      assert.equal(
        isStripeSandboxEnabled(),
        false
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );
    }
  );

  test(
    "UA06 - Invalid Stripe sandbox flags fail closed",
    () => {
      configure(UAE_PREPAID_ENABLED);

      for (const value of INVALID_FLAG_VALUES) {
        configure({
          STRIPE_SANDBOX_ENABLED: value,
        });

        assert.equal(
          isStripeSandboxEnabled(),
          false
        );

        assert.equal(
          isPrepaidAvailable("AE"),
          false
        );
      }
    }
  );

  test(
    "UA07 - Missing global prepaid flag blocks UAE",
    () => {
      configure(UAE_PREPAID_ENABLED);

      delete env.PREPAID_ENABLED;

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );
    }
  );

  test(
    "UA08 - Missing UAE prepaid flag fails closed",
    () => {
      configure(UAE_PREPAID_ENABLED);

      delete env.PREPAID_AE_ENABLED;

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );
    }
  );

  test(
    "UA09 - Invalid global prepaid flags block UAE",
    () => {
      for (const value of INVALID_FLAG_VALUES) {
        configure({
          ...UAE_PREPAID_ENABLED,
          PREPAID_ENABLED: value,
        });

        assert.equal(
          isPrepaidAvailable("AE"),
          false
        );
      }
    }
  );

  test(
    "UA10 - Invalid UAE prepaid flags fail closed",
    () => {
      for (const value of INVALID_FLAG_VALUES) {
        configure({
          ...UAE_PREPAID_ENABLED,
          PREPAID_AE_ENABLED: value,
        });

        assert.equal(
          isPrepaidAvailable("AE"),
          false
        );
      }
    }
  );

  test(
    "UA11 - Stripe sandbox blocked in Vercel production",
    () => {
      configure({
        ...UAE_PREPAID_ENABLED,
        VERCEL_ENV: "production",
        NODE_ENV: "production",
      });

      assert.equal(
        isStripeSandboxEnabled(),
        false
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );
    }
  );

  test(
    "UA12 - Development NODE_ENV cannot bypass Vercel production",
    () => {
      configure({
        ...UAE_PREPAID_ENABLED,
        VERCEL_ENV: "production",
        NODE_ENV: "development",
      });

      assert.equal(
        isStripeSandboxEnabled(),
        false
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );
    }
  );

  test(
    "UA13 - Stripe sandbox permitted in local production build",
    () => {
      configure({
        ...UAE_PREPAID_ENABLED,
        NODE_ENV: "production",
      });

      delete env.VERCEL_ENV;

      assert.equal(
        isStripeSandboxEnabled(),
        true
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );
    }
  );

  test(
    "UA14 - Stripe sandbox permitted in Vercel preview",
    () => {
      configure({
        ...UAE_PREPAID_ENABLED,
        NODE_ENV: "production",
        VERCEL_ENV: "preview",
      });

      assert.equal(
        isStripeSandboxEnabled(),
        true
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );
    }
  );

  test(
    "UA15 - India-only flags cannot enable UAE checkout",
    () => {
      configure({
        ...INDIA_PREPAID_ENABLED,
        STRIPE_SANDBOX_ENABLED: "true",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        true
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );
    }
  );

  test(
    "UA16 - UAE-only flags cannot enable India checkout",
    () => {
      configure(UAE_PREPAID_ENABLED);

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );
    }
  );

  test(
    "UA17 - Disabled Razorpay sandbox does not control UAE",
    () => {
      configure({
        ...ALL_PAYMENT_FLAGS_ENABLED,
        RAZORPAY_SANDBOX_ENABLED: "false",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );
    }
  );

  test(
    "UA18 - Disabled Stripe sandbox does not control India",
    () => {
      configure({
        ...ALL_PAYMENT_FLAGS_ENABLED,
        STRIPE_SANDBOX_ENABLED: "false",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        true
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );
    }
  );

  test(
    "UA19 - UAE availability is independent of India provider selection",
    () => {
      configure(UAE_PREPAID_ENABLED);

      for (const provider of [
        "razorpay",
        "dev",
        "stripe",
        "unknown",
        "",
      ]) {
        configure({
          PAYMENT_PROVIDER: provider,
        });

        assert.equal(
          isPrepaidAvailable("AE"),
          EXPECT_UAE_READY
        );
      }

      delete env.PAYMENT_PROVIDER;

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );
    }
  );

  test(
    "UA20 - Both prepaid markets respect independent readiness",
    () => {
      configure(ALL_PAYMENT_FLAGS_ENABLED);

      assert.equal(
        isPrepaidAvailable("IN"),
        true
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );
    }
  );

  test(
    "UA21 - Disabling global prepaid flag blocks both markets",
    () => {
      configure(ALL_PAYMENT_FLAGS_ENABLED);

      assert.equal(
        isPrepaidAvailable("IN"),
        true
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );

      configure({
        PREPAID_ENABLED: "false",
      });

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );
    }
  );

  test(
    "UA22 - Disabling UAE country flag takes effect dynamically",
    () => {
      configure(ALL_PAYMENT_FLAGS_ENABLED);

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );

      configure({
        PREPAID_AE_ENABLED: "false",
      });

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );

      assert.equal(
        isPrepaidAvailable("IN"),
        true
      );

      configure({
        PREPAID_AE_ENABLED: "true",
      });

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );
    }
  );

  test(
    "UA23 - Stripe sandbox availability is evaluated dynamically",
    () => {
      configure(UAE_PREPAID_ENABLED);

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );

      configure({
        STRIPE_SANDBOX_ENABLED: "false",
      });

      assert.equal(
        isStripeSandboxEnabled(),
        false
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );

      configure({
        STRIPE_SANDBOX_ENABLED: "true",
      });

      assert.equal(
        isStripeSandboxEnabled(),
        true
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );
    }
  );

  test(
    "UA24 - UAE country availability summary respects readiness",
    () => {
      configure(UAE_PREPAID_ENABLED);

      assert.deepEqual(
        getPaymentAvailability("AE"),
        {
          country: "AE",
          prepaid: EXPECT_UAE_READY,
          payAfter: false,
        }
      );
    }
  );

  test(
    "UA25 - UAE summary reflects disabled sandbox",
    () => {
      configure({
        ...UAE_PREPAID_ENABLED,
        STRIPE_SANDBOX_ENABLED: "false",
      });

      assert.deepEqual(
        getPaymentAvailability("AE"),
        {
          country: "AE",
          prepaid: false,
          payAfter: false,
        }
      );
    }
  );

  test(
    "UA26 - Pay-after remains unavailable with all flags enabled",
    () => {
      configure(ALL_PAYMENT_FLAGS_ENABLED);

      for (const country of ["IN", "AE"] as const) {
        assert.equal(
          isPayAfterAvailable(country),
          false
        );

        assert.equal(
          isPaymentOptionAvailable(
            country,
            "pay_after"
          ),
          false
        );
      }
    }
  );

  test(
    "UA27 - Vercel production transition disables Stripe",
    () => {
      configure(UAE_PREPAID_ENABLED);

      assert.equal(
        isStripeSandboxEnabled(),
        true
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );

      configure({
        VERCEL_ENV: "production",
      });

      assert.equal(
        isStripeSandboxEnabled(),
        false
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );

      configure({
        VERCEL_ENV: "preview",
      });

      assert.equal(
        isStripeSandboxEnabled(),
        true
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        EXPECT_UAE_READY
      );
    }
  );

  test(
    "UA28 - Synthetic environment resets between tests",
    () => {
      assert.equal(
        env.PREPAID_ENABLED,
        "false"
      );

      assert.equal(
        env.PREPAID_AE_ENABLED,
        "false"
      );

      assert.equal(
        env.STRIPE_SANDBOX_ENABLED,
        "false"
      );

      assert.equal(
        env.PRIVACY_DELETE_ENABLED,
        "false"
      );

      assert.equal(
        env.DATABASE_URL,
        undefined
      );

      assert.equal(
        isPrepaidAvailable("IN"),
        false
      );

      assert.equal(
        isPrepaidAvailable("AE"),
        false
      );
    }
  );
}

// --------------------------------------------------
// EXECUTION AND ENVIRONMENT RESTORATION
// --------------------------------------------------

try {
  main();
} finally {
  restoreEnvironment();
}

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
  "Original process environment restored."
);

console.log(
  "No database or payment provider operations invoked."
);

if (failed > 0) {
  process.exitCode = 1;
}