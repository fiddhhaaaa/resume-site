import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type {
  CountryCode,
} from "../src/config/prices";

import {
  getPaymentAvailability,
  isPayAfterAvailable,
  isPaymentCheckoutAvailable,
  isPaymentOptionAvailable,
  isPrepaidAvailable,
} from "../src/config/payment-availability";

const READY_ENVIRONMENT = {
  NODE_ENV: "production",
  VERCEL_ENV: "preview",

  PAYMENT_PROVIDER: "razorpay",

  RAZORPAY_SANDBOX_ENABLED: "true",
  STRIPE_SANDBOX_ENABLED: "false",

  PAY_AFTER_IN_PREVIEW_READY: "true",

  PAY_AFTER_ENABLED: "true",
  PAY_AFTER_IN_ENABLED: "true",
  PAY_AFTER_AE_ENABLED: "false",

  PREPAID_ENABLED: "true",
  PREPAID_IN_ENABLED: "true",
  PREPAID_AE_ENABLED: "false",
} as const;

function expectIndiaBlocked(): void {
  expect(
    isPayAfterAvailable("IN")
  ).toBe(false);

  expect(
    isPaymentCheckoutAvailable(
      "IN",
      "pay_after"
    )
  ).toBe(false);

  expect(
    isPaymentOptionAvailable(
      "IN",
      "pay_after"
    )
  ).toBe(false);

  expect(
    getPaymentAvailability("IN").payAfter
  ).toBe(false);
}

function expectIndiaAvailable(): void {
  expect(
    isPayAfterAvailable("IN")
  ).toBe(true);

  expect(
    isPaymentCheckoutAvailable(
      "IN",
      "pay_after"
    )
  ).toBe(true);

  expect(
    isPaymentOptionAvailable(
      "IN",
      "pay_after"
    )
  ).toBe(true);

  expect(
    getPaymentAvailability("IN").payAfter
  ).toBe(true);
}

function expectUAEBlocked(): void {
  expect(
    isPayAfterAvailable("AE")
  ).toBe(false);

  expect(
    isPaymentCheckoutAvailable(
      "AE",
      "pay_after"
    )
  ).toBe(false);

  expect(
    isPaymentOptionAvailable(
      "AE",
      "pay_after"
    )
  ).toBe(false);

  expect(
    getPaymentAvailability("AE").payAfter
  ).toBe(false);
}

beforeEach(() => {
  for (
    const [key, value] of
    Object.entries(READY_ENVIRONMENT)
  ) {
    vi.stubEnv(key, value);
  }

  // Do not use actual payment credentials or
  // database configuration during these tests.

  vi.stubEnv("DATABASE_URL", undefined);
  vi.stubEnv("RAZORPAY_KEY_ID", undefined);
  vi.stubEnv("RAZORPAY_KEY_SECRET", undefined);
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", undefined);
  vi.stubEnv("STRIPE_SECRET_KEY", undefined);
  vi.stubEnv(
    "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
    undefined
  );
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", undefined);
});

describe("India pay-after Preview readiness", () => {
  it("allows explicitly approved India Preview sandbox", () => {
    expectIndiaAvailable();
    expectUAEBlocked();
  });

  it("preserves India prepaid availability", () => {
    expect(
      isPrepaidAvailable("IN")
    ).toBe(true);

    expect(
      isPaymentCheckoutAvailable(
        "IN",
        "prepaid"
      )
    ).toBe(true);
  });

  it.each([
    "PAY_AFTER_IN_PREVIEW_READY",
    "PAY_AFTER_ENABLED",
    "PAY_AFTER_IN_ENABLED",
    "RAZORPAY_SANDBOX_ENABLED",
  ])(
    "blocks India when %s is missing",
    (key) => {
      vi.stubEnv(key, undefined);

      expectIndiaBlocked();
    }
  );

  const requiredFlags = [
    "PAY_AFTER_IN_PREVIEW_READY",
    "PAY_AFTER_ENABLED",
    "PAY_AFTER_IN_ENABLED",
    "RAZORPAY_SANDBOX_ENABLED",
  ];

  const invalidValues = [
    "false",
    "",
    "TRUE",
    "True",
    "1",
    "yes",
    "on",
    " true",
    "true ",
    "undefined",
    "null",
  ];

  const invalidFlagCases =
    requiredFlags.flatMap((flag) =>
      invalidValues.map(
        (value) => [flag, value] as const
      )
    );

  it.each(invalidFlagCases)(
    "rejects invalid %s value %j",
    (flag, value) => {
      vi.stubEnv(flag, value);

      expectIndiaBlocked();
    }
  );

  it.each([
    "production",
    "development",
    "test",
    "unknown",
    "Preview",
    "PREVIEW",
    " preview",
    "preview ",
    "",
    undefined,
  ])(
    "blocks deployment environment %j",
    (environment) => {
      vi.stubEnv(
        "VERCEL_ENV",
        environment
      );

      expectIndiaBlocked();
      expectUAEBlocked();
    }
  );

  it.each([
    "dev",
    "stripe",
    "paypal",
    "RAZORPAY",
    "unknown",
    "",
    undefined,
  ])(
    "rejects unsupported provider %j",
    (provider) => {
      vi.stubEnv(
        "PAYMENT_PROVIDER",
        provider
      );

      expectIndiaBlocked();
    }
  );

  it("blocks Vercel Production even with development NODE_ENV", () => {
    vi.stubEnv(
      "VERCEL_ENV",
      "production"
    );

    vi.stubEnv(
      "NODE_ENV",
      "development"
    );

    expectIndiaBlocked();
    expectUAEBlocked();
  });

  it("blocks local production builds", () => {
    vi.stubEnv(
      "VERCEL_ENV",
      undefined
    );

    vi.stubEnv(
      "NODE_ENV",
      "production"
    );

    expectIndiaBlocked();
  });

  it("evaluates readiness dynamically", () => {
    expectIndiaAvailable();

    vi.stubEnv(
      "PAY_AFTER_IN_PREVIEW_READY",
      "false"
    );

    expectIndiaBlocked();

    vi.stubEnv(
      "PAY_AFTER_IN_PREVIEW_READY",
      "true"
    );

    expectIndiaAvailable();
  });

  it("evaluates the global kill switch dynamically", () => {
    expectIndiaAvailable();

    vi.stubEnv(
      "PAY_AFTER_ENABLED",
      "false"
    );

    expectIndiaBlocked();

    vi.stubEnv(
      "PAY_AFTER_ENABLED",
      "true"
    );

    expectIndiaAvailable();
  });

  it("evaluates the India country switch dynamically", () => {
    expectIndiaAvailable();

    vi.stubEnv(
      "PAY_AFTER_IN_ENABLED",
      "false"
    );

    expectIndiaBlocked();

    vi.stubEnv(
      "PAY_AFTER_IN_ENABLED",
      "true"
    );

    expectIndiaAvailable();
  });

  it("blocks requests when Razorpay sandbox is disabled", () => {
    expectIndiaAvailable();

    vi.stubEnv(
      "RAZORPAY_SANDBOX_ENABLED",
      "false"
    );

    expectIndiaBlocked();
  });

  it("does not require prepaid activation for pay-after", () => {
    vi.stubEnv(
      "PREPAID_ENABLED",
      "false"
    );

    vi.stubEnv(
      "PREPAID_IN_ENABLED",
      "false"
    );

    expectIndiaAvailable();

    expect(
      isPrepaidAvailable("IN")
    ).toBe(false);
  });

  it("does not disable prepaid when pay-after readiness is disabled", () => {
    vi.stubEnv(
      "PAY_AFTER_IN_PREVIEW_READY",
      "false"
    );

    expectIndiaBlocked();

    expect(
      isPrepaidAvailable("IN")
    ).toBe(true);
  });

  it.each([
    "US",
    "GB",
    "SA",
    "in",
    "",
    "__proto__",
    "constructor",
    null,
    undefined,
  ])(
    "rejects unsupported country %j",
    (value) => {
      const country =
        value as CountryCode;

      expect(
        isPayAfterAvailable(country)
      ).toBe(false);

      expect(
        isPaymentCheckoutAvailable(
          country,
          "pay_after"
        )
      ).toBe(false);
    }
  );
});

describe("UAE pay-after isolation", () => {
  it("keeps UAE pay-after disabled with all service flags enabled", () => {
    vi.stubEnv(
      "PAY_AFTER_AE_ENABLED",
      "true"
    );

    vi.stubEnv(
      "STRIPE_SANDBOX_ENABLED",
      "true"
    );

    vi.stubEnv(
      "STRIPE_SECRET_KEY",
      "sk_test_fake9"
    );

    vi.stubEnv(
      "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
      "pk_test_synthetic_readiness"
    );

    expectIndiaAvailable();
    expectUAEBlocked();
  });

  it("cannot enable UAE through India readiness", () => {
    vi.stubEnv(
      "PAY_AFTER_IN_ENABLED",
      "false"
    );

    vi.stubEnv(
      "PAY_AFTER_AE_ENABLED",
      "true"
    );

    expectIndiaBlocked();
    expectUAEBlocked();
  });

  it("preserves UAE prepaid sandbox availability", () => {
    vi.stubEnv(
      "PREPAID_AE_ENABLED",
      "true"
    );

    vi.stubEnv(
      "STRIPE_SANDBOX_ENABLED",
      "true"
    );

    vi.stubEnv(
      "STRIPE_SECRET_KEY",
      "sk_test_fake9"
    );

    vi.stubEnv(
      "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
      "pk_test_synthetic_readiness"
    );

    expect(
      isPrepaidAvailable("AE")
    ).toBe(true);

    expectUAEBlocked();
    expectIndiaAvailable();
  });

  it("keeps both pay-after markets blocked in Production", () => {
    vi.stubEnv(
      "VERCEL_ENV",
      "production"
    );

    vi.stubEnv(
      "PAY_AFTER_AE_ENABLED",
      "true"
    );

    vi.stubEnv(
      "STRIPE_SANDBOX_ENABLED",
      "true"
    );

    expectIndiaBlocked();
    expectUAEBlocked();
  });
});