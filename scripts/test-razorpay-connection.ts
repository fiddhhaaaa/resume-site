import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import {
  getRazorpayConfig,
  createRazorpayOrder,
  razorpayRequest,
} from "../src/lib/payments/razorpay";

async function main() {
  console.log("Razorpay connection test");
  console.log("------------------------");

  const config = getRazorpayConfig();

  assert.ok(
    config.keyId.startsWith("rzp_test_")
  );

  console.log("PASS: Test-mode credentials");

  const internalOrderId = randomUUID();

  const order = await createRazorpayOrder({
    id: internalOrderId,
    amount: 60000,
    currency: "INR",
  });

  assert.ok(order.id.startsWith("order_"));

  console.log("PASS: Razorpay order created");

  assert.equal(order.amount, 60000);

  console.log("PASS: Correct amount - INR 600");

  assert.equal(order.currency, "INR");

  console.log("PASS: Correct currency");

  assert.equal(order.receipt, internalOrderId);

  console.log("PASS: Internal order reference");

  assert.equal(order.status, "created");

  console.log("PASS: Initial order status");

  const fetched = await razorpayRequest<{
    id: string;
    amount: number;
    currency: string;
    receipt: string;
    status: string;
  }>(
    "/orders/" + order.id,
    "GET"
  );

  assert.equal(fetched.id, order.id);
  assert.equal(fetched.amount, 60000);
  assert.equal(fetched.currency, "INR");
  assert.equal(fetched.receipt, internalOrderId);
  assert.equal(fetched.status, "created");

  console.log("PASS: Server-side order retrieval");

  console.log("------------------------");
  console.log("RESULT: 7/7 checks passed");
  console.log("Razorpay Order ID: " + order.id);
  console.log("No real payment was collected.");
}

main().catch((error: unknown) => {
  console.error(
    "FAILED:",
    error instanceof Error
      ? error.message
      : "Unknown error"
  );

  process.exitCode = 1;
});