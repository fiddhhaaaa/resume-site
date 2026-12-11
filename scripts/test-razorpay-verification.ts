import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

import {
  verifyHmac,
  isRazorpayOrderId,
  isRazorpayPaymentId,
  matchesCapturedPayment,
} from "../src/lib/payments/razorpay-verification";

let passed = 0;

function test(
  name: string,
  fn: () => void
) {
  fn();
  passed += 1;
  console.log("PASS: " + name);
}

const secret = "synthetic-test-secret";
const orderId = "order_Test123";
const paymentId = "pay_Test456";

const payload =
  orderId + "|" + paymentId;

const signature = createHmac(
  "sha256",
  secret
)
  .update(payload)
  .digest("hex");

const order = {
  id: "synthetic-order",
  provider_order_id: orderId,
  provider_ref: null,
  amount: 60000,
  currency: "INR",
  country: "IN",
  status: "pending",
};

const payment = {
  id: paymentId,
  entity: "payment",
  order_id: orderId,
  amount: 60000,
  currency: "INR",
  status: "captured",
  captured: true,
  amount_refunded: 0,
};

console.log(
  "Razorpay verification security tests"
);

console.log("------------------------");

test("Valid HMAC signature", () => {
  assert.equal(
    verifyHmac(
      payload,
      signature,
      secret
    ),
    true
  );
});

test("Incorrect secret rejected", () => {
  assert.equal(
    verifyHmac(
      payload,
      signature,
      "wrong-secret"
    ),
    false
  );
});

test("Modified payload rejected", () => {
  assert.equal(
    verifyHmac(
      payload + "changed",
      signature,
      secret
    ),
    false
  );
});

test("Malformed signature rejected", () => {
  assert.equal(
    verifyHmac(
      payload,
      "invalid",
      secret
    ),
    false
  );
});

test("Missing signature rejected", () => {
  assert.equal(
    verifyHmac(
      payload,
      null,
      secret
    ),
    false
  );
});

test("Empty secret rejected", () => {
  assert.equal(
    verifyHmac(
      payload,
      signature,
      ""
    ),
    false
  );
});

test("Valid order ID accepted", () => {
  assert.equal(
    isRazorpayOrderId(orderId),
    true
  );
});

test("Invalid order ID rejected", () => {
  assert.equal(
    isRazorpayOrderId("../orders"),
    false
  );
});

test("Valid payment ID accepted", () => {
  assert.equal(
    isRazorpayPaymentId(paymentId),
    true
  );
});

test("Invalid payment ID rejected", () => {
  assert.equal(
    isRazorpayPaymentId(orderId),
    false
  );
});

test("Captured payment accepted", () => {
  assert.equal(
    matchesCapturedPayment(
      order,
      payment,
      paymentId
    ),
    true
  );
});

test("Incorrect amount rejected", () => {
  assert.equal(
    matchesCapturedPayment(
      order,
      { ...payment, amount: 100 },
      paymentId
    ),
    false
  );
});

test("Incorrect currency rejected", () => {
  assert.equal(
    matchesCapturedPayment(
      order,
      { ...payment, currency: "AED" },
      paymentId
    ),
    false
  );
});

test("Incorrect order ID rejected", () => {
  assert.equal(
    matchesCapturedPayment(
      order,
      {
        ...payment,
        order_id: "order_Other123",
      },
      paymentId
    ),
    false
  );
});

test("Incorrect payment ID rejected", () => {
  assert.equal(
    matchesCapturedPayment(
      order,
      payment,
      "pay_Other123"
    ),
    false
  );
});

test("Authorized payment rejected", () => {
  assert.equal(
    matchesCapturedPayment(
      order,
      {
        ...payment,
        status: "authorized",
        captured: false,
      },
      paymentId
    ),
    false
  );
});

test("Failed payment rejected", () => {
  assert.equal(
    matchesCapturedPayment(
      order,
      {
        ...payment,
        status: "failed",
        captured: false,
      },
      paymentId
    ),
    false
  );
});

test("Refunded payment rejected", () => {
  assert.equal(
    matchesCapturedPayment(
      order,
      {
        ...payment,
        amount_refunded: 60000,
      },
      paymentId
    ),
    false
  );
});

test("Partially refunded payment rejected", () => {
  assert.equal(
    matchesCapturedPayment(
      order,
      {
        ...payment,
        amount_refunded: 100,
      },
      paymentId
    ),
    false
  );
});

test("Uncaptured flag rejected", () => {
  assert.equal(
    matchesCapturedPayment(
      order,
      {
        ...payment,
        captured: false,
      },
      paymentId
    ),
    false
  );
});

test("Incorrect market rejected", () => {
  assert.equal(
    matchesCapturedPayment(
      { ...order, country: "AE" },
      payment,
      paymentId
    ),
    false
  );
});

test("Incorrect entity rejected", () => {
  assert.equal(
    matchesCapturedPayment(
      order,
      {
        ...payment,
        entity: "order",
      },
      paymentId
    ),
    false
  );
});

test("Original webhook body accepted", () => {
  const raw = JSON.stringify({
    event: "payment.captured",
  });

  const signed = createHmac(
    "sha256",
    secret
  )
    .update(raw)
    .digest("hex");

  assert.equal(
    verifyHmac(raw, signed, secret),
    true
  );
});

test("Modified webhook body rejected", () => {
  const raw = JSON.stringify({
    event: "payment.captured",
  });

  const signed = createHmac(
    "sha256",
    secret
  )
    .update(raw)
    .digest("hex");

  assert.equal(
    verifyHmac(
      raw + " ",
      signed,
      secret
    ),
    false
  );
});

console.log("------------------------");
console.log(
  "RESULT: " + passed + "/24 checks passed"
);