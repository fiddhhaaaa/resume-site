import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  getPaymentAvailability,
  isPayAfterAvailable,
  isPaymentCheckoutAvailable,
  isPaymentOptionAvailable,
} from "../src/config/payment-availability";

const BASE_ENV = {
  NODE_ENV: "production",
  VERCEL_ENV: "production",

  PAYMENT_PROVIDER: "razorpay",

  PREPAID_ENABLED: "true",
  PREPAID_IN_ENABLED: "true",
  PREPAID_AE_ENABLED: "true",

  PAY_AFTER_ENABLED: "true",
  PAY_AFTER_IN_ENABLED: "true",
  PAY_AFTER_AE_ENABLED: "true",

  PAY_AFTER_IN_LIVE_READY: "true",
  PAY_AFTER_AE_LIVE_READY: "true",

  PAY_AFTER_IN_PREVIEW_READY: "false",
  PAY_AFTER_AE_PREVIEW_READY: "false",

  RAZORPAY_LIVE_ENABLED: "true",
  STRIPE_LIVE_ENABLED: "true",

  RAZORPAY_SANDBOX_ENABLED: "false",
  STRIPE_SANDBOX_ENABLED: "false",

  // Synthetic credentials only.
  RAZORPAY_KEY_ID: "rzp_live_Synthetic123",
  RAZORPAY_KEY_SECRET: "synthetic_secret",
  RAZORPAY_WEBHOOK_SECRET: "synthetic_webhook",

  STRIPE_SECRET_KEY: "rk_live_Synthetic123",
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:
    "pk_live_Synthetic123",
  STRIPE_WEBHOOK_SECRET: "whsec_Synthetic123",
} as const;

beforeEach(() => {
  for (const [key, value] of Object.entries(BASE_ENV)) {
    vi.stubEnv(key, value);
  }

  vi.stubEnv("DATABASE_URL", undefined);
  vi.stubEnv("KNOWLEDGE_DATABASE_URL", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function expectMarket(
  country: "IN" | "AE",
  available: boolean
): void {
  expect(
    isPayAfterAvailable(country)
  ).toBe(available);

  expect(
    isPaymentCheckoutAvailable(
      country,
      "pay_after"
    )
  ).toBe(available);

  expect(
    isPaymentOptionAvailable(
      country,
      "pay_after"
    )
  ).toBe(available);

  expect(
    getPaymentAvailability(country).payAfter
  ).toBe(available);
}

function usePreview(): void {
  vi.stubEnv("VERCEL_ENV", "preview");

  vi.stubEnv("RAZORPAY_LIVE_ENABLED", "false");
  vi.stubEnv("STRIPE_LIVE_ENABLED", "false");

  vi.stubEnv("RAZORPAY_SANDBOX_ENABLED", "true");
  vi.stubEnv("STRIPE_SANDBOX_ENABLED", "true");

  vi.stubEnv("PAY_AFTER_IN_LIVE_READY", "false");
  vi.stubEnv("PAY_AFTER_AE_LIVE_READY", "false");

  vi.stubEnv("PAY_AFTER_IN_PREVIEW_READY", "true");
  vi.stubEnv("PAY_AFTER_AE_PREVIEW_READY", "true");

  vi.stubEnv(
    "RAZORPAY_KEY_ID",
    "rzp_test_Synthetic123"
  );

  vi.stubEnv(
    "STRIPE_SECRET_KEY",
    "sk_test_Synthetic123"
  );

  vi.stubEnv(
    "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
    "pk_test_Synthetic123"
  );
}

describe("Production pay-after launch", () => {
  it("enables both production markets", () => {
    expectMarket("IN", true);
    expectMarket("AE", true);
  });

  it("preserves both prepaid markets", () => {
    expect(
      getPaymentAvailability("IN").prepaid
    ).toBe(true);

    expect(
      getPaymentAvailability("AE").prepaid
    ).toBe(true);
  });

  it.each([
    "PAY_AFTER_IN_LIVE_READY",
    "PAY_AFTER_IN_ENABLED",
    "RAZORPAY_LIVE_ENABLED",
  ])("blocks India without %s", (flag) => {
    vi.stubEnv(flag, undefined);

    expectMarket("IN", false);
    expectMarket("AE", true);
  });

  it.each([
    "PAY_AFTER_AE_LIVE_READY",
    "PAY_AFTER_AE_ENABLED",
    "STRIPE_LIVE_ENABLED",
  ])("blocks UAE without %s", (flag) => {
    vi.stubEnv(flag, undefined);

    expectMarket("IN", true);
    expectMarket("AE", false);
  });

  it("honors the global kill switch", () => {
    vi.stubEnv("PAY_AFTER_ENABLED", "false");

    expectMarket("IN", false);
    expectMarket("AE", false);
  });

  it("rejects conflicting Razorpay modes", () => {
    vi.stubEnv(
      "RAZORPAY_SANDBOX_ENABLED",
      "true"
    );

    expectMarket("IN", false);
    expectMarket("AE", true);
  });

  it("rejects conflicting Stripe modes", () => {
    vi.stubEnv(
      "STRIPE_SANDBOX_ENABLED",
      "true"
    );

    expectMarket("IN", true);
    expectMarket("AE", false);
  });

  it("rejects simulated India payments", () => {
    vi.stubEnv("PAYMENT_PROVIDER", "dev");

    expectMarket("IN", false);
    expectMarket("AE", true);
  });

  it("rejects sandbox payments in Production", () => {
    vi.stubEnv("RAZORPAY_LIVE_ENABLED", "false");
    vi.stubEnv("STRIPE_LIVE_ENABLED", "false");

    vi.stubEnv("RAZORPAY_SANDBOX_ENABLED", "true");
    vi.stubEnv("STRIPE_SANDBOX_ENABLED", "true");

    expectMarket("IN", false);
    expectMarket("AE", false);
  });

  it("does not accept Preview readiness in Production", () => {
    vi.stubEnv("PAY_AFTER_IN_LIVE_READY", "false");
    vi.stubEnv("PAY_AFTER_AE_LIVE_READY", "false");

    vi.stubEnv("PAY_AFTER_IN_PREVIEW_READY", "true");
    vi.stubEnv("PAY_AFTER_AE_PREVIEW_READY", "true");

    expectMarket("IN", false);
    expectMarket("AE", false);
  });

  it("allows pay-after independently of prepaid", () => {
    vi.stubEnv("PREPAID_ENABLED", "false");

    expectMarket("IN", true);
    expectMarket("AE", true);

    expect(
      getPaymentAvailability("IN").prepaid
    ).toBe(false);

    expect(
      getPaymentAvailability("AE").prepaid
    ).toBe(false);
  });

  it.each([
    "development",
    "unknown",
    "",
    undefined,
  ])("rejects environment %j", (environment) => {
    vi.stubEnv("VERCEL_ENV", environment);

    expectMarket("IN", false);
    expectMarket("AE", false);
  });

  it.each([
    "TRUE",
    "1",
    "yes",
    " true",
    "true ",
    "",
    "false",
  ])("rejects invalid readiness %j", (value) => {
    vi.stubEnv("PAY_AFTER_IN_LIVE_READY", value);
    vi.stubEnv("PAY_AFTER_AE_LIVE_READY", value);

    expectMarket("IN", false);
    expectMarket("AE", false);
  });
});

describe("Preview pay-after launch", () => {
  beforeEach(() => {
    usePreview();
  });

  it("enables both sandbox markets", () => {
    expectMarket("IN", true);
    expectMarket("AE", true);
  });

  it("requires independent UAE readiness", () => {
    vi.stubEnv(
      "PAY_AFTER_AE_PREVIEW_READY",
      "false"
    );

    expectMarket("IN", true);
    expectMarket("AE", false);
  });

  it("requires independent India readiness", () => {
    vi.stubEnv(
      "PAY_AFTER_IN_PREVIEW_READY",
      "false"
    );

    expectMarket("IN", false);
    expectMarket("AE", true);
  });

  it("rejects live payments in Preview", () => {
    vi.stubEnv("RAZORPAY_SANDBOX_ENABLED", "false");
    vi.stubEnv("STRIPE_SANDBOX_ENABLED", "false");

    vi.stubEnv("RAZORPAY_LIVE_ENABLED", "true");
    vi.stubEnv("STRIPE_LIVE_ENABLED", "true");

    expectMarket("IN", false);
    expectMarket("AE", false);
  });

  it("does not accept live readiness in Preview", () => {
    vi.stubEnv("PAY_AFTER_IN_PREVIEW_READY", "false");
    vi.stubEnv("PAY_AFTER_AE_PREVIEW_READY", "false");

    vi.stubEnv("PAY_AFTER_IN_LIVE_READY", "true");
    vi.stubEnv("PAY_AFTER_AE_LIVE_READY", "true");

    expectMarket("IN", false);
    expectMarket("AE", false);
  });
});