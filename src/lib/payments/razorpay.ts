import { Buffer } from "node:buffer";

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

// --------------------------------------------------
// CENTRALIZED RAZORPAY SANDBOX PROTECTION
// --------------------------------------------------

export function isRazorpaySandboxEnabled(): boolean {
  // Require the explicitly configured provider.

  if (
    process.env.PAYMENT_PROVIDER !== "razorpay"
  ) {
    return false;
  }

  // Never permit sandbox payments on
  // the Vercel production deployment.

  if (
    process.env.VERCEL_ENV === "production"
  ) {
    return false;
  }

  // Require explicit sandbox approval
  // in every environment.
  //
  // Missing, empty or invalid values
  // must fail closed.

  if (
    process.env.RAZORPAY_SANDBOX_ENABLED !== "true"
  ) {
    return false;
  }

  return true;
}

export function assertRazorpaySandboxEnabled(): void {
  if (!isRazorpaySandboxEnabled()) {
    throw new Error(
      "Razorpay sandbox is disabled in this environment"
    );
  }
}

// --------------------------------------------------
// RAZORPAY CONFIGURATION
// --------------------------------------------------

export function getRazorpayConfig() {
  assertRazorpaySandboxEnabled();

  const keyId =
    process.env.RAZORPAY_KEY_ID?.trim();

  const keySecret =
    process.env.RAZORPAY_KEY_SECRET?.trim();

  if (!keyId || !keySecret) {
    throw new Error(
      "Razorpay credentials are not configured"
    );
  }

  // Only test credentials are permitted
  // during sandbox development.

  if (!keyId.startsWith("rzp_test_")) {
    throw new Error(
      "Only Razorpay test keys are permitted"
    );
  }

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