import "server-only";

import { Buffer } from "node:buffer";

import {
  matchesRazorpayKeyMode,
} from "@/lib/payments/payment-mode";

type CheckStatus =
  | "passed"
  | "failed"
  | "not-run";

export type RazorpayDiagnosticResult = {
  production: boolean;
  providerConfigured: boolean;
  keyIdValid: boolean;
  keySecretConfigured: boolean;
  webhookSecretConfigured: boolean;
  livePaymentsDisabled: boolean;
  sandboxDisabled: boolean;
  ordersRead: CheckStatus;
  paymentsRead: CheckStatus;
  connected: boolean;
  checkedAt: string;
};

async function checkRead(
  resource: "orders" | "payments",
  authorization: string
): Promise<CheckStatus> {
  try {
    const response = await fetch(
      "https://api.razorpay.com/v1/" +
        resource +
        "?count=1",
      {
        method: "GET",

        headers: {
          Authorization:
            "Basic " + authorization,

          Accept: "application/json",
        },

        cache: "no-store",

        redirect: "error",

        signal: AbortSignal.timeout(8000),
      }
    );

    if (!response.ok) {
      return "failed";
    }

    const data = await response.json();

    if (
      !data ||
      data.entity !== "collection" ||
      !Array.isArray(data.items)
    ) {
      return "failed";
    }

    return "passed";
  } catch {
    return "failed";
  }
}

export async function runRazorpayDiagnostics():
  Promise<RazorpayDiagnosticResult> {
  const keyId =
    process.env.RAZORPAY_KEY_ID?.trim() ?? "";

  const keySecret =
    process.env.RAZORPAY_KEY_SECRET?.trim() ?? "";

  const webhookSecret =
    process.env.RAZORPAY_WEBHOOK_SECRET?.trim() ?? "";

  const result: RazorpayDiagnosticResult = {
    production:
      process.env.VERCEL_ENV === "production",

    providerConfigured:
      process.env.PAYMENT_PROVIDER === "razorpay",

    keyIdValid:
      matchesRazorpayKeyMode(keyId, "live"),

    keySecretConfigured:
      keySecret.length > 0,

    webhookSecretConfigured:
      webhookSecret.length > 0,

    livePaymentsDisabled:
      process.env.RAZORPAY_LIVE_ENABLED === "false",

    sandboxDisabled:
      process.env.RAZORPAY_SANDBOX_ENABLED === "false",

    ordersRead: "not-run",

    paymentsRead: "not-run",

    connected: false,

    checkedAt: new Date().toISOString(),
  };

  if (
    !result.production ||
    !result.providerConfigured ||
    !result.keyIdValid ||
    !result.keySecretConfigured ||
    !result.webhookSecretConfigured ||
    !result.livePaymentsDisabled ||
    !result.sandboxDisabled
  ) {
    return result;
  }

  const authorization = Buffer.from(
    keyId + ":" + keySecret
  ).toString("base64");

  const [
    ordersRead,
    paymentsRead,
  ] = await Promise.all([
    checkRead("orders", authorization),

    checkRead("payments", authorization),
  ]);

  result.ordersRead = ordersRead;

  result.paymentsRead = paymentsRead;

  result.connected =
    ordersRead === "passed" &&
    paymentsRead === "passed";

  result.checkedAt =
    new Date().toISOString();

  return result;
}