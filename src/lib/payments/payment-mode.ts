import "server-only";

export type PaymentMode = "test" | "live";

export type OrderPaymentMode = PaymentMode | "dev";

export type GatewayProvider = "razorpay" | "stripe";

export function getPaymentMode(
  provider: GatewayProvider
): PaymentMode | null {
  const environment = process.env.VERCEL_ENV;

  if (
    provider !== "razorpay" &&
    provider !== "stripe"
  ) {
    return null;
  }

  const sandboxFlag =
    provider === "razorpay"
      ? process.env.RAZORPAY_SANDBOX_ENABLED
      : process.env.STRIPE_SANDBOX_ENABLED;

  const liveFlag =
    provider === "razorpay"
      ? process.env.RAZORPAY_LIVE_ENABLED
      : process.env.STRIPE_LIVE_ENABLED;

  for (const flag of [sandboxFlag, liveFlag]) {
    if (
      flag !== undefined &&
      flag !== "true" &&
      flag !== "false"
    ) {
      return null;
    }
  }

  const sandboxEnabled = sandboxFlag === "true";
  const liveEnabled = liveFlag === "true";

  if (sandboxEnabled && liveEnabled) {
    return null;
  }

  if (environment === "production") {
    return liveEnabled && !sandboxEnabled
      ? "live"
      : null;
  }

  if (
    environment !== undefined &&
    environment !== "preview" &&
    environment !== "development"
  ) {
    return null;
  }

  if (liveEnabled) {
    return null;
  }

  return sandboxEnabled ? "test" : null;
}

export function requirePaymentMode(
  provider: GatewayProvider
): PaymentMode {
  const mode = getPaymentMode(provider);

  if (mode === null) {
    throw new Error(
      "Payment mode is unavailable."
    );
  }

  return mode;
}

export function resolveOrderPaymentMode(
  provider: GatewayProvider | "dev"
): OrderPaymentMode {
  if (provider === "dev") {
    if (
      process.env.NODE_ENV === "production" ||
      process.env.VERCEL_ENV === "production" ||
      process.env.PAYMENT_PROVIDER !== "dev"
    ) {
      throw new Error(
        "Development payments are unavailable."
      );
    }

    return "dev";
  }

  return requirePaymentMode(provider);
}

export function assertOrderPaymentMode(
  provider: GatewayProvider | "dev",
  storedMode: unknown
): void {
  const configuredMode =
    resolveOrderPaymentMode(provider);

  if (storedMode !== configuredMode) {
    throw new Error(
      "Order payment mode mismatch."
    );
  }
}

export function matchesStripeSessionMode(
  sessionId: unknown,
  mode: PaymentMode
): boolean {
  if (typeof sessionId !== "string") {
    return false;
  }

  if (mode === "test") {
    return /^cs_test_[A-Za-z0-9]{1,256}$/.test(
      sessionId
    );
  }

  if (mode === "live") {
    return /^cs_live_[A-Za-z0-9]{1,256}$/.test(
      sessionId
    );
  }

  return false;
}

export function matchesRazorpayKeyMode(
  keyId: unknown,
  mode: PaymentMode
): boolean {
  if (typeof keyId !== "string") {
    return false;
  }

  if (mode === "test") {
    return /^rzp_test_[A-Za-z0-9]+$/.test(keyId);
  }

  if (mode === "live") {
    return /^rzp_live_[A-Za-z0-9]+$/.test(keyId);
  }

  return false;
}

export function matchesStripeLiveMode(
  livemode: unknown,
  mode: PaymentMode
): boolean {
  return (
    (mode === "test" && livemode === false) ||
    (mode === "live" && livemode === true)
  );
}