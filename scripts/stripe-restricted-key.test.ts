import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  getStripeModeConfig,
  getStripeModeClient,
  getStripeConfig,
} from "@/lib/payments/stripe";

beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("STRIPE_LIVE_ENABLED", "true");
  vi.stubEnv("STRIPE_SANDBOX_ENABLED", "false");

  vi.stubEnv(
    "STRIPE_SECRET_KEY",
    "rk_live_synthetic123"
  );

  vi.stubEnv(
    "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
    "pk_live_synthetic123"
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Stripe restricted live key security", () => {
  it("RK01 - accepts restricted live keys", () => {
    expect(getStripeModeConfig().mode).toBe("live");
  });

  it("RK02 - preserves standard live key support", () => {
    vi.stubEnv(
      "STRIPE_SECRET_KEY",
      "sk_live_synthetic123"
    );

    expect(getStripeModeConfig().mode).toBe("live");
  });

  it("RK03 - initializes Stripe client with restricted key", () => {
    expect(() => getStripeModeClient()).not.toThrow();
  });

  it.each([
    "",
    "rk_live_",
    "sk_live_",
    "rk_test_synthetic123",
    "sk_test_synthetic123",
    "pk_live_synthetic123",
    "invalid_key",
  ])("RK04 - rejects invalid live credential: %s", (key) => {
    vi.stubEnv("STRIPE_SECRET_KEY", key);

    expect(() => getStripeModeConfig()).toThrow(
      "Stripe live secret key is not configured."
    );
  });

  it("RK05 - rejects live keys in preview", () => {
    vi.stubEnv("VERCEL_ENV", "preview");

    expect(() => getStripeModeConfig()).toThrow();
  });

  it("RK06 - rejects live keys locally", () => {
    vi.stubEnv("VERCEL_ENV", undefined);

    expect(() => getStripeModeConfig()).toThrow();
  });

  it("RK07 - rejects disabled live mode", () => {
    vi.stubEnv("STRIPE_LIVE_ENABLED", "false");

    expect(() => getStripeModeConfig()).toThrow();
  });

  it("RK08 - rejects conflicting payment flags", () => {
    vi.stubEnv("STRIPE_SANDBOX_ENABLED", "true");

    expect(() => getStripeModeConfig()).toThrow();
  });

  it("RK09 - rejects test publishable keys in live mode", () => {
    vi.stubEnv(
      "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
      "pk_test_synthetic123"
    );

    expect(() => getStripeModeConfig()).toThrow(
      "Invalid Stripe live publishable key."
    );
  });

  it("RK10 - sandbox helper cannot use live credentials", () => {
    expect(() => getStripeConfig()).toThrow();
  });

  it("RK11 - preserves standard sandbox support", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("STRIPE_LIVE_ENABLED", "false");
    vi.stubEnv("STRIPE_SANDBOX_ENABLED", "true");

    vi.stubEnv(
      "STRIPE_SECRET_KEY",
      "sk_test_synthetic123"
    );

    vi.stubEnv(
      "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
      "pk_test_synthetic123"
    );

    expect(getStripeModeConfig().mode).toBe("test");
  });

  it("RK12 - preserves restricted sandbox key rejection", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("STRIPE_LIVE_ENABLED", "false");
    vi.stubEnv("STRIPE_SANDBOX_ENABLED", "true");

    vi.stubEnv(
      "STRIPE_SECRET_KEY",
      "rk_test_synthetic123"
    );

    vi.stubEnv(
      "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
      "pk_test_synthetic123"
    );

    expect(() => getStripeModeConfig()).toThrow(
      "Stripe test secret key is not configured."
    );
  });
});