import "server-only";

import { Buffer } from "node:buffer";

import {
  getPaymentMode,
  requirePaymentMode,
  matchesRazorpayKeyMode,
  type PaymentMode,
} from "@/lib/payments/payment-mode";

type RazorpayOrderInput = {
  id: string;
  amount: number;
  currency: string;
};

type RazorpayOrderResponse = {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
};

export type RazorpayConfig = {
  keyId: string;
  keySecret: string;
  mode: PaymentMode;
};

// --------------------------------------------------
// PAYMENT MODE PROTECTION
// --------------------------------------------------

export function isRazorpaySandboxEnabled(): boolean {
  return (
    process.env.PAYMENT_PROVIDER === "razorpay" &&
    getPaymentMode("razorpay") === "test"
  );
}

export function isRazorpayLiveEnabled(): boolean {
  return (
    process.env.PAYMENT_PROVIDER === "razorpay" &&
    getPaymentMode("razorpay") === "live"
  );
}

export function assertRazorpaySandboxEnabled(): void {
  if (!isRazorpaySandboxEnabled()) {
    throw new Error(
      "Razorpay sandbox is disabled in this environment"
    );
  }
}

// --------------------------------------------------
// MODE-AWARE CONFIGURATION
// --------------------------------------------------

export function getRazorpayModeConfig(): RazorpayConfig {
  if (
    process.env.PAYMENT_PROVIDER !== "razorpay"
  ) {
    throw new Error(
      "Razorpay provider is unavailable."
    );
  }

  const mode = requirePaymentMode("razorpay");

  const keyId =
    process.env.RAZORPAY_KEY_ID?.trim();

  const keySecret =
    process.env.RAZORPAY_KEY_SECRET?.trim();

  if (!keyId || !keySecret) {
    throw new Error(
      "Razorpay credentials are not configured"
    );
  }

  if (!matchesRazorpayKeyMode(keyId, mode)) {
    throw new Error(
      mode === "test" ? "Only Razorpay test keys are permitted" : "Only Razorpay live keys are permitted"
    );
  }

  return {
    keyId,
    keySecret,
    mode,
  };
}

// --------------------------------------------------
// EXISTING SANDBOX CONFIGURATION
// --------------------------------------------------

export function getRazorpayConfig() {
  assertRazorpaySandboxEnabled();

  const { keyId, keySecret } =
    getRazorpayModeConfig();

  return {
    keyId,
    keySecret,
  };
}

// --------------------------------------------------
// RAZORPAY API REQUEST
// --------------------------------------------------

export async function razorpayRequest<T>(
  path: string,
  method: "GET" | "POST",
  body?: Record<string, unknown>
): Promise<T> {
  const { keyId, keySecret } =
    getRazorpayConfig();

  const authorization = Buffer.from(
    keyId + ":" + keySecret
  ).toString("base64");

  const response = await fetch(
    "https://api.razorpay.com/v1" + path,
    {
      method,

      headers: {
        Authorization:
          "Basic " + authorization,

        "Content-Type":
          "application/json",

        Accept:
          "application/json",
      },

      body: body
        ? JSON.stringify(body)
        : undefined,

      cache: "no-store",

      signal: AbortSignal.timeout(15000),
    }
  );

  if (!response.ok) {
    throw new Error(
      "Razorpay API request failed with status " +
        response.status
    );
  }

  return (await response.json()) as T;
}

export async function razorpayModeRequest<T>(
  path: string,
  method: "GET" | "POST",
  body?: Record<string, unknown>
): Promise<T> {
  const { keyId, keySecret } =
    getRazorpayModeConfig();

  const authorization = Buffer.from(
    keyId + ":" + keySecret
  ).toString("base64");

  const response = await fetch(
    "https://api.razorpay.com/v1" + path,
    {
      method,

      headers: {
        Authorization:
          "Basic " + authorization,

        "Content-Type":
          "application/json",

        Accept:
          "application/json",
      },

      body: body
        ? JSON.stringify(body)
        : undefined,

      cache: "no-store",

      signal: AbortSignal.timeout(15000),
    }
  );

  if (!response.ok) {
    throw new Error(
      "Razorpay API request failed with status " +
        response.status
    );
  }

  return (await response.json()) as T;
}

// --------------------------------------------------
// CREATE RAZORPAY ORDER
// --------------------------------------------------

export async function createRazorpayOrder(
  order: RazorpayOrderInput
): Promise<RazorpayOrderResponse> {
  if (
    !Number.isSafeInteger(order.amount) ||
    order.amount <= 0
  ) {
    throw new Error(
      "Invalid Razorpay order amount"
    );
  }

  if (order.currency !== "INR") {
    throw new Error(
      "Razorpay India requires INR"
    );
  }

  if (
    !/^[0-9a-f-]{36}$/i.test(order.id)
  ) {
    throw new Error(
      "Invalid internal order ID"
    );
  }

  const result =
    await razorpayRequest<RazorpayOrderResponse>(
      "/orders",
      "POST",
      {
        amount: order.amount,
        currency: order.currency,
        receipt: order.id,
      }
    );

  if (
    typeof result.id !== "string" ||
    !result.id.startsWith("order_") ||
    result.entity !== "order" ||
    result.amount !== order.amount ||
    result.currency !== order.currency ||
    result.receipt !== order.id ||
    result.status !== "created"
  ) {
    throw new Error(
      "Invalid Razorpay order response"
    );
  }

  return result;
}

export async function createRazorpayModeOrder(
  order: RazorpayOrderInput
): Promise<RazorpayOrderResponse> {
  if (
    !Number.isSafeInteger(order.amount) ||
    order.amount <= 0
  ) {
    throw new Error(
      "Invalid Razorpay order amount"
    );
  }

  if (order.currency !== "INR") {
    throw new Error(
      "Razorpay India requires INR"
    );
  }

  if (
    !/^[0-9a-f-]{36}$/i.test(order.id)
  ) {
    throw new Error(
      "Invalid internal order ID"
    );
  }

  const result =
    await razorpayModeRequest<RazorpayOrderResponse>(
      "/orders",
      "POST",
      {
        amount: order.amount,
        currency: order.currency,
        receipt: order.id,
      }
    );

  if (
    typeof result.id !== "string" ||
    !result.id.startsWith("order_") ||
    result.entity !== "order" ||
    result.amount !== order.amount ||
    result.currency !== order.currency ||
    result.receipt !== order.id ||
    result.status !== "created"
  ) {
    throw new Error(
      "Invalid Razorpay order response"
    );
  }

  return result;
}
