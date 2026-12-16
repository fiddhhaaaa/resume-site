import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  getPaymentMode,
  requirePaymentMode,
  resolveOrderPaymentMode,
  assertOrderPaymentMode,
  matchesStripeSessionMode,
  matchesStripeLiveMode,
  matchesRazorpayKeyMode,
} from "@/lib/payments/payment-mode";

const providers = [
  "razorpay",
  "stripe",
] as const;

beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("PAYMENT_PROVIDER", "razorpay");

  vi.stubEnv("RAZORPAY_SANDBOX_ENABLED", "true");
  vi.stubEnv("RAZORPAY_LIVE_ENABLED", "false");

  vi.stubEnv("STRIPE_SANDBOX_ENABLED", "true");
  vi.stubEnv("STRIPE_LIVE_ENABLED", "false");
});

describe.each(providers)(
  "%s payment mode security",
  (provider) => {
    const sandboxFlag =
      provider.toUpperCase() + "_SANDBOX_ENABLED";

    const liveFlag =
      provider.toUpperCase() + "_LIVE_ENABLED";

    it("allows preview sandbox", () => {
      expect(getPaymentMode(provider)).toBe("test");
    });

    it("allows local sandbox", () => {
      vi.stubEnv("VERCEL_ENV", undefined);

      expect(getPaymentMode(provider)).toBe("test");
    });

    it("blocks production sandbox", () => {
      vi.stubEnv("VERCEL_ENV", "production");

      expect(getPaymentMode(provider)).toBeNull();
    });

    it("allows explicitly configured production live mode", () => {
      vi.stubEnv("VERCEL_ENV", "production");
      vi.stubEnv(sandboxFlag, "false");
      vi.stubEnv(liveFlag, "true");

      expect(getPaymentMode(provider)).toBe("live");
    });

    it("blocks live mode in preview", () => {
      vi.stubEnv(sandboxFlag, "false");
      vi.stubEnv(liveFlag, "true");

      expect(getPaymentMode(provider)).toBeNull();
    });

    it("blocks live mode locally", () => {
      vi.stubEnv("VERCEL_ENV", undefined);
      vi.stubEnv(sandboxFlag, "false");
      vi.stubEnv(liveFlag, "true");

      expect(getPaymentMode(provider)).toBeNull();
    });

    it("rejects conflicting flags", () => {
      vi.stubEnv(liveFlag, "true");

      expect(getPaymentMode(provider)).toBeNull();
    });

    it("rejects invalid sandbox flags", () => {
      vi.stubEnv(sandboxFlag, "TRUE");

      expect(getPaymentMode(provider)).toBeNull();
    });

    it("rejects invalid live flags", () => {
      vi.stubEnv(liveFlag, "yes");

      expect(getPaymentMode(provider)).toBeNull();
    });

    it("rejects unknown environments", () => {
      vi.stubEnv("VERCEL_ENV", "unknown");

      expect(getPaymentMode(provider)).toBeNull();
    });

    it("fails closed when disabled", () => {
      vi.stubEnv(sandboxFlag, "false");

      expect(() =>
        requirePaymentMode(provider)
      ).toThrow();
    });

    it("accepts matching stored mode", () => {
      expect(() =>
        assertOrderPaymentMode(provider, "test")
      ).not.toThrow();
    });

    it.each([
      "live",
      "dev",
      null,
      undefined,
      "unknown",
    ])("rejects incorrect stored mode: %s", (mode) => {
      expect(() =>
        assertOrderPaymentMode(provider, mode)
      ).toThrow();
    });
  }
);

describe("Gateway identifier isolation", () => {
  it("validates Stripe test sessions", () => {
    expect(
      matchesStripeSessionMode("cs_test_Example123", "test")
    ).toBe(true);
  });

  it("validates Stripe live sessions", () => {
    expect(
      matchesStripeSessionMode("cs_live_Example123", "live")
    ).toBe(true);
  });

  it("rejects cross-mode Stripe sessions", () => {
    expect(
      matchesStripeSessionMode("cs_test_Example123", "live")
    ).toBe(false);

    expect(
      matchesStripeSessionMode("cs_live_Example123", "test")
    ).toBe(false);
  });

  it("rejects malformed Stripe sessions", () => {
    expect(
      matchesStripeSessionMode("cs_test_", "test")
    ).toBe(false);
  });

  it("validates Razorpay test keys", () => {
    expect(
      matchesRazorpayKeyMode("rzp_test_Example123", "test")
    ).toBe(true);
  });

  it("validates Razorpay live keys", () => {
    expect(
      matchesRazorpayKeyMode("rzp_live_Example123", "live")
    ).toBe(true);
  });

  it("rejects cross-mode Razorpay keys", () => {
    expect(
      matchesRazorpayKeyMode("rzp_test_Example123", "live")
    ).toBe(false);

    expect(
      matchesRazorpayKeyMode("rzp_live_Example123", "test")
    ).toBe(false);
  });

  it("validates Stripe livemode", () => {
    expect(matchesStripeLiveMode(false, "test")).toBe(true);
    expect(matchesStripeLiveMode(true, "live")).toBe(true);

    expect(matchesStripeLiveMode(true, "test")).toBe(false);
    expect(matchesStripeLiveMode(false, "live")).toBe(false);

    expect(matchesStripeLiveMode("true", "live")).toBe(false);
  });
});

describe("Development payment isolation", () => {
  it("allows explicitly configured development payments", () => {
    vi.stubEnv("PAYMENT_PROVIDER", "dev");

    expect(resolveOrderPaymentMode("dev")).toBe("dev");
  });

  it("rejects unconfigured development payments", () => {
    expect(() =>
      resolveOrderPaymentMode("dev")
    ).toThrow();
  });

  it("blocks development payments on Vercel production", () => {
    vi.stubEnv("PAYMENT_PROVIDER", "dev");
    vi.stubEnv("VERCEL_ENV", "production");

    expect(() =>
      resolveOrderPaymentMode("dev")
    ).toThrow();
  });

  it("blocks development payments under production NODE_ENV", () => {
    vi.stubEnv("PAYMENT_PROVIDER", "dev");
    vi.stubEnv("NODE_ENV", "production");

    expect(() =>
      resolveOrderPaymentMode("dev")
    ).toThrow();
  });
});