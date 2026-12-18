import "server-only";

import Stripe from "stripe";

type CheckStatus =
  | "passed"
  | "failed"
  | "not-run";

export type StripeDiagnosticResult = {
  production: boolean;
  secretKeyConfigured: boolean;
  restrictedLiveKey: boolean;
  publishableKeyValid: boolean;
  webhookSecretValid: boolean;
  livePaymentsDisabled: boolean;
  sandboxDisabled: boolean;
  checkoutSessions: CheckStatus;
  paymentIntents: CheckStatus;
  charges: CheckStatus;
  connected: boolean;
  checkedAt: string;
};

function hasPrefix(
  value: string,
  prefix: string
): boolean {
  return (
    value.startsWith(prefix) &&
    value.length > prefix.length
  );
}

async function checkRead(
  operation: () => Promise<unknown>
): Promise<CheckStatus> {
  try {
    await operation();
    return "passed";
  } catch {
    return "failed";
  }
}

export async function runStripeDiagnostics():
  Promise<StripeDiagnosticResult> {
  const secretKey =
    process.env.STRIPE_SECRET_KEY?.trim() ?? "";

  const publishableKey =
    process.env
      .NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
      ?.trim() ?? "";

  const webhookSecret =
    process.env.STRIPE_WEBHOOK_SECRET
      ?.trim() ?? "";

  const result: StripeDiagnosticResult = {
    production:
      process.env.VERCEL_ENV === "production",

    secretKeyConfigured:
      secretKey.length > 0,

    restrictedLiveKey:
      hasPrefix(secretKey, "rk_live_"),

    publishableKeyValid:
      hasPrefix(publishableKey, "pk_live_"),

    webhookSecretValid:
      hasPrefix(webhookSecret, "whsec_"),

    livePaymentsDisabled:
      process.env.STRIPE_LIVE_ENABLED === "false",

    sandboxDisabled:
      process.env.STRIPE_SANDBOX_ENABLED === "false",

    checkoutSessions: "not-run",
    paymentIntents: "not-run",
    charges: "not-run",

    connected: false,

    checkedAt: new Date().toISOString(),
  };

  if (
    !result.production ||
    !result.restrictedLiveKey ||
    !result.publishableKeyValid ||
    !result.webhookSecretValid ||
    !result.livePaymentsDisabled ||
    !result.sandboxDisabled
  ) {
    return result;
  }

  try {
    const stripe = new Stripe(secretKey, {
      timeout: 8000,
      maxNetworkRetries: 0,
    });

    const [
      checkoutSessions,
      paymentIntents,
      charges,
    ] = await Promise.all([
      checkRead(() =>
        stripe.checkout.sessions.list({
          limit: 1,
        })
      ),

      checkRead(() =>
        stripe.paymentIntents.list({
          limit: 1,
        })
      ),

      checkRead(() =>
        stripe.charges.list({
          limit: 1,
        })
      ),
    ]);

    result.checkoutSessions =
      checkoutSessions;

    result.paymentIntents =
      paymentIntents;

    result.charges =
      charges;

    result.connected =
      checkoutSessions === "passed" &&
      paymentIntents === "passed" &&
      charges === "passed";
  } catch {
    console.error(
      "Stripe diagnostic initialization failed."
    );
  }

  result.checkedAt =
    new Date().toISOString();

  return result;
}