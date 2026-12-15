import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import nock from "nock";

// --------------------------------------------------
// EXPECTED IMPLEMENTATION READINESS
// --------------------------------------------------

// This is a test expectation only.
// It does not override application availability.
//
// Keep false until Step 5F.4.

const EXPECT_UAE_READY = true;

const UNAVAILABLE =
  "Prepaid checkout is currently unavailable.";

// --------------------------------------------------
// DATABASE ISOLATION
// --------------------------------------------------

const testState = vi.hoisted(() => ({
  databaseAttempts: 0,
}));

vi.mock("@/lib/db", () => ({
  db: () => {
    testState.databaseAttempts++;

    throw new Error(
      "Database access is prohibited during preflight."
    );
  },
}));

// --------------------------------------------------
// TEST STATE
// --------------------------------------------------

let networkAttempts = 0;

let resolvePaymentProvider:
  typeof import(
    "@/lib/payments/index"
  ).resolvePaymentProvider;

let isPrepaidAvailable:
  typeof import(
    "@/config/payment-availability"
  ).isPrepaidAvailable;

// --------------------------------------------------
// SYNTHETIC ENVIRONMENT
// --------------------------------------------------

function configureEnvironment(): void {
  vi.stubEnv("NODE_ENV", "test");

  vi.stubEnv(
    "VERCEL_ENV",
    "development"
  );

  vi.stubEnv(
    "SITE_URL",
    "https://posting-global.test"
  );

  vi.stubEnv(
    "DATABASE_URL",
    undefined
  );

  vi.stubEnv(
    "NOCK_OFF",
    undefined
  );

  vi.stubEnv(
    "PAYMENT_PROVIDER",
    "razorpay"
  );

  vi.stubEnv(
    "RAZORPAY_SANDBOX_ENABLED",
    "true"
  );

  vi.stubEnv(
    "RAZORPAY_KEY_ID",
    "rzp_test_synthetic"
  );

  vi.stubEnv(
    "RAZORPAY_KEY_SECRET",
    "synthetic_razorpay_secret"
  );

  vi.stubEnv(
    "STRIPE_SANDBOX_ENABLED",
    "true"
  );

  vi.stubEnv(
    "STRIPE_SECRET_KEY",
    "sk_test_fake1"
  );

  vi.stubEnv(
    "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
    "pk_test_synthetic_dispatcher"
  );

  vi.stubEnv(
    "STRIPE_WEBHOOK_SECRET",
    undefined
  );

  vi.stubEnv(
    "PREPAID_ENABLED",
    "true"
  );

  vi.stubEnv(
    "PREPAID_IN_ENABLED",
    "true"
  );

  vi.stubEnv(
    "PREPAID_AE_ENABLED",
    "true"
  );

  vi.stubEnv(
    "PAY_AFTER_ENABLED",
    "false"
  );

  vi.stubEnv(
    "PAY_AFTER_IN_ENABLED",
    "false"
  );

  vi.stubEnv(
    "PAY_AFTER_AE_ENABLED",
    "false"
  );

  vi.stubEnv(
    "PRIVACY_DELETE_ENABLED",
    "false"
  );
}

// --------------------------------------------------
// NETWORK ISOLATION
// --------------------------------------------------

function recordUnexpectedNetwork(): void {
  networkAttempts++;
}

beforeAll(() => {
  if (!nock.isActive()) {
    nock.activate();
  }

  nock.disableNetConnect();

  nock.emitter.on(
    "no match",
    recordUnexpectedNetwork
  );
});

beforeEach(async () => {
  configureEnvironment();

  testState.databaseAttempts = 0;
  networkAttempts = 0;

  nock.cleanAll();

  vi.stubGlobal(
    "fetch",
    async () => {
      networkAttempts++;

      throw new Error(
        "Unexpected network request."
      );
    }
  );

  // Import actual application modules.
  // Payment availability is not mocked.

  const availability = await import(
    "@/config/payment-availability"
  );

  isPrepaidAvailable =
    availability.isPrepaidAvailable;

  const dispatcher = await import(
    "@/lib/payments/index"
  );

  resolvePaymentProvider =
    dispatcher.resolvePaymentProvider;
});

afterEach(() => {
  try {
    expect(networkAttempts).toBe(0);

    expect(
      testState.databaseAttempts
    ).toBe(0);

    expect(
      process.env.DATABASE_URL
    ).toBeUndefined();
  } finally {
    nock.cleanAll();

    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

afterAll(() => {
  nock.emitter.removeListener(
    "no match",
    recordUnexpectedNetwork
  );

  nock.cleanAll();

  nock.enableNetConnect();

  if (nock.isActive()) {
    nock.restore();
  }
});

// --------------------------------------------------
// ASSERTION HELPERS
// --------------------------------------------------

function expectIndiaUnavailable(): void {
  expect(
    isPrepaidAvailable("IN")
  ).toBe(false);

  expect(() => {
    resolvePaymentProvider("IN");
  }).toThrow(UNAVAILABLE);
}

function expectUaeUnavailable(): void {
  expect(
    isPrepaidAvailable("AE")
  ).toBe(false);

  expect(() => {
    resolvePaymentProvider("AE");
  }).toThrow(UNAVAILABLE);
}

function expectIndiaReady(): void {
  expect(
    isPrepaidAvailable("IN")
  ).toBe(true);

  expect(
    resolvePaymentProvider("IN")
  ).toBe("razorpay");
}

function expectUaeReadiness(): void {
  expect(
    isPrepaidAvailable("AE")
  ).toBe(EXPECT_UAE_READY);

  if (EXPECT_UAE_READY) {
    expect(
      resolvePaymentProvider("AE")
    ).toBe("stripe");
  } else {
    expect(() => {
      resolvePaymentProvider("AE");
    }).toThrow(UNAVAILABLE);
  }
}

// --------------------------------------------------
// CORE DISPATCHER PREFLIGHT TESTS
// --------------------------------------------------

describe(
  "Actual payment dispatcher preflight",
  () => {
    it(
      "MP01 - Actual India availability is preserved",
      () => {
        expect(
          isPrepaidAvailable("IN")
        ).toBe(true);
      }
    );

    it(
      "MP02 - Actual UAE availability respects implementation readiness",
      () => {
        expect(
          isPrepaidAvailable("AE")
        ).toBe(EXPECT_UAE_READY);
      }
    );

    it(
      "MP03 - India dispatcher selects Razorpay",
      () => {
        expect(
          resolvePaymentProvider("IN")
        ).toBe("razorpay");
      }
    );

    it(
      "MP04 - UAE dispatcher respects actual implementation readiness",
      () => {
        expectUaeReadiness();
      }
    );

    it(
      "MP05 - Both markets respect actual provider availability",
      () => {
        expectIndiaReady();

        expectUaeReadiness();
      }
    );

    it(
      "MP06 - Disabled global prepaid flag blocks both markets",
      () => {
        vi.stubEnv(
          "PREPAID_ENABLED",
          "false"
        );

        expectIndiaUnavailable();

        expectUaeUnavailable();
      }
    );

    it(
      "MP07 - Disabled UAE country flag remains enforced",
      () => {
        vi.stubEnv(
          "PREPAID_AE_ENABLED",
          "false"
        );

        expectUaeUnavailable();

        expectIndiaReady();
      }
    );

    it(
      "MP08 - Disabled Stripe sandbox blocks UAE independently",
      () => {
        vi.stubEnv(
          "STRIPE_SANDBOX_ENABLED",
          "false"
        );

        expectUaeUnavailable();

        expectIndiaReady();
      }
    );

    it(
      "MP09 - Vercel production blocks sandbox dispatchers",
      () => {
        vi.stubEnv(
          "VERCEL_ENV",
          "production"
        );

        expectIndiaUnavailable();

        expectUaeUnavailable();
      }
    );

    it(
      "MP10 - Live Stripe credentials cannot select Stripe",
      () => {
        vi.stubEnv(
          "STRIPE_SECRET_KEY",
          "sk_live_fake2"
        );

        expect(() => {
          resolvePaymentProvider("AE");
        }).toThrow(
          EXPECT_UAE_READY
            ? "Stripe test secret key is not configured."
            : UNAVAILABLE
        );

        expectIndiaReady();
      }
    );

    it(
      "MP11 - UAE availability responds dynamically to country flag changes",
      () => {
        expectUaeReadiness();

        vi.stubEnv(
          "PREPAID_AE_ENABLED",
          "false"
        );

        expectUaeUnavailable();

        vi.stubEnv(
          "PREPAID_AE_ENABLED",
          "true"
        );

        expectUaeReadiness();
      }
    );

    it(
      "MP12 - Synthetic configuration resets between tests",
      () => {
        expect(
          process.env.PREPAID_ENABLED
        ).toBe("true");

        expect(
          process.env.PREPAID_IN_ENABLED
        ).toBe("true");

        expect(
          process.env.PREPAID_AE_ENABLED
        ).toBe("true");

        expect(
          process.env.STRIPE_SANDBOX_ENABLED
        ).toBe("true");

        expect(
          process.env.STRIPE_SECRET_KEY
        ).toBe(
          "sk_test_fake1"
        );

        expect(
          process.env.VERCEL_ENV
        ).toBe("development");

        expectIndiaReady();

        expectUaeReadiness();
      }
    );
  }
);

// --------------------------------------------------
// ADDITIONAL MARKET ISOLATION TESTS
// --------------------------------------------------

describe(
  "Payment dispatcher market isolation",
  () => {
    it(
      "MP13 - Disabled India country flag does not control UAE",
      () => {
        vi.stubEnv(
          "PREPAID_IN_ENABLED",
          "false"
        );

        expectIndiaUnavailable();

        expectUaeReadiness();
      }
    );

    it(
      "MP14 - Disabled Razorpay sandbox does not control UAE",
      () => {
        vi.stubEnv(
          "RAZORPAY_SANDBOX_ENABLED",
          "false"
        );

        expectIndiaUnavailable();

        expectUaeReadiness();
      }
    );

    it(
      "MP15 - Missing Stripe sandbox flag fails closed",
      () => {
        vi.stubEnv(
          "STRIPE_SANDBOX_ENABLED",
          undefined
        );

        expectUaeUnavailable();

        expectIndiaReady();
      }
    );

    it(
      "MP16 - Invalid Stripe sandbox flags fail closed",
      () => {
        for (const value of [
          "",
          "TRUE",
          "True",
          "1",
          "yes",
          "on",
          " true",
          "true ",
        ]) {
          vi.stubEnv(
            "STRIPE_SANDBOX_ENABLED",
            value
          );

          expectUaeUnavailable();

          expectIndiaReady();
        }
      }
    );

    it(
      "MP17 - Missing global prepaid flag blocks both markets",
      () => {
        vi.stubEnv(
          "PREPAID_ENABLED",
          undefined
        );

        expectIndiaUnavailable();

        expectUaeUnavailable();
      }
    );

    it(
      "MP18 - Missing UAE country flag fails closed",
      () => {
        vi.stubEnv(
          "PREPAID_AE_ENABLED",
          undefined
        );

        expectUaeUnavailable();

        expectIndiaReady();
      }
    );

    it(
      "MP19 - Invalid UAE country flags fail closed",
      () => {
        for (const value of [
          "",
          "TRUE",
          "True",
          "1",
          "yes",
          " true",
          "true ",
        ]) {
          vi.stubEnv(
            "PREPAID_AE_ENABLED",
            value
          );

          expectUaeUnavailable();

          expectIndiaReady();
        }
      }
    );

    it(
      "MP20 - UAE provider selection is independent of India provider configuration",
      () => {
        vi.stubEnv(
          "PAYMENT_PROVIDER",
          "unsupported_provider"
        );

        expectUaeReadiness();
      }
    );
  }
);

// --------------------------------------------------
// ADDITIONAL STRIPE CONFIGURATION TESTS
// --------------------------------------------------

describe(
  "Stripe dispatcher credential protection",
  () => {
    it(
      "MP21 - Missing Stripe secret key cannot select Stripe",
      () => {
        vi.stubEnv(
          "STRIPE_SECRET_KEY",
          undefined
        );

        expect(() => {
          resolvePaymentProvider("AE");
        }).toThrow(
          EXPECT_UAE_READY
            ? "Stripe test secret key is not configured."
            : UNAVAILABLE
        );

        expectIndiaReady();
      }
    );

    it(
      "MP22 - Invalid Stripe secret keys cannot select Stripe",
      () => {
        for (const value of [
          "",
          "invalid_key",
          "sk_test_",
          "sk_live_fake2",
          "rk_test_fake3",
        ]) {
          vi.stubEnv(
            "STRIPE_SECRET_KEY",
            value
          );

          expect(() => {
            resolvePaymentProvider("AE");
          }).toThrow(
            EXPECT_UAE_READY
              ? "Stripe test secret key is not configured."
              : UNAVAILABLE
          );
        }

        expectIndiaReady();
      }
    );

    it(
      "MP23 - Live Stripe publishable key cannot select Stripe",
      () => {
        vi.stubEnv(
          "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
          "pk_live_synthetic"
        );

        expect(() => {
          resolvePaymentProvider("AE");
        }).toThrow(
          EXPECT_UAE_READY
            ? "Invalid Stripe test publishable key."
            : UNAVAILABLE
        );

        expectIndiaReady();
      }
    );

    it(
      "MP24 - Missing optional Stripe publishable key respects readiness",
      () => {
        vi.stubEnv(
          "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
          undefined
        );

        expectUaeReadiness();
      }
    );

    it(
      "MP25 - Provider selection does not require Stripe webhook secret",
      () => {
        vi.stubEnv(
          "STRIPE_WEBHOOK_SECRET",
          undefined
        );

        expectUaeReadiness();
      }
    );
  }
);

// --------------------------------------------------
// ADDITIONAL ENVIRONMENT PROTECTION TESTS
// --------------------------------------------------

describe(
  "Payment dispatcher environment protection",
  () => {
    it(
      "MP26 - Local production build respects sandbox readiness",
      () => {
        vi.stubEnv(
          "NODE_ENV",
          "production"
        );

        vi.stubEnv(
          "VERCEL_ENV",
          "development"
        );

        expectIndiaReady();

        expectUaeReadiness();
      }
    );

    it(
      "MP27 - Vercel preview respects sandbox readiness",
      () => {
        vi.stubEnv(
          "NODE_ENV",
          "production"
        );

        vi.stubEnv(
          "VERCEL_ENV",
          "preview"
        );

        expectIndiaReady();

        expectUaeReadiness();
      }
    );

    it(
      "MP28 - Development NODE_ENV cannot bypass Vercel production",
      () => {
        vi.stubEnv(
          "NODE_ENV",
          "development"
        );

        vi.stubEnv(
          "VERCEL_ENV",
          "production"
        );

        expectIndiaUnavailable();

        expectUaeUnavailable();
      }
    );

    it(
      "MP29 - Stripe sandbox changes take effect dynamically",
      () => {
        expectUaeReadiness();

        vi.stubEnv(
          "STRIPE_SANDBOX_ENABLED",
          "false"
        );

        expectUaeUnavailable();

        expectIndiaReady();

        vi.stubEnv(
          "STRIPE_SANDBOX_ENABLED",
          "true"
        );

        expectUaeReadiness();
      }
    );

    it(
      "MP30 - Vercel production transition disables both providers",
      () => {
        expectIndiaReady();

        expectUaeReadiness();

        vi.stubEnv(
          "VERCEL_ENV",
          "production"
        );

        expectIndiaUnavailable();

        expectUaeUnavailable();

        vi.stubEnv(
          "VERCEL_ENV",
          "development"
        );

        expectIndiaReady();

        expectUaeReadiness();
      }
    );
  }
);