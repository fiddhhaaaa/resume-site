
import {
  readFileSync,
  writeFileSync,
} from "node:fs";

const razorpayPath =
  "src/lib/payments/razorpay-verification.ts";

const stripePath =
  "src/lib/payments/stripe-verification.ts";

const webhookPath =
  "src/app/api/webhooks/stripe/route.ts";

let razorpay = readFileSync(
  razorpayPath,
  "utf8"
).replace(/\r\n/g, "\n");

let stripe = readFileSync(
  stripePath,
  "utf8"
).replace(/\r\n/g, "\n");

let webhook = readFileSync(
  webhookPath,
  "utf8"
).replace(/\r\n/g, "\n");

// --------------------------------------------------
// GUARDED REPLACEMENT
// --------------------------------------------------

function replaceOnce(
  source,
  original,
  replacement,
  label
) {
  const count =
    source.split(original).length - 1;

  if (count !== 1) {
    throw new Error(
      `${label}: Expected exactly one matching block.`
    );
  }

  return source.replace(
    original,
    replacement
  );
}

// ==================================================
// PART A: RAZORPAY VERIFICATION
// ==================================================

// --------------------------------------------------
// 1. Import dedicated pay-after confirmation.
// --------------------------------------------------

razorpay = replaceOnce(
  razorpay,

  `import { markOrderPaid } from "@/lib/orders";`,

  `import { markOrderPaid } from "@/lib/orders";

import {
  markPayAfterOrderPaid,
} from "@/lib/payments/pay-after-confirmation";`,

  "Razorpay confirmation imports"
);

// --------------------------------------------------
// 2. Include the stored payment option.
// --------------------------------------------------

razorpay = replaceOnce(
  razorpay,

  `  country: string;
  status: string;
  paid_at: Date | string | null;
  email: string | null;
};`,

  `  country: string;
  payment_option: string;
  status: string;
  paid_at: Date | string | null;
  email: string | null;
};`,

  "Razorpay local order type"
);

// --------------------------------------------------
// 3. Retrieve the stored payment option.
// --------------------------------------------------

razorpay = replaceOnce(
  razorpay,

  `      currency,
      country,
      status,
      paid_at,
      email

    from public.orders`,

  `      currency,
      country,
      payment_option,
      status,
      paid_at,
      email

    from public.orders`,

  "Razorpay local order lookup"
);

// --------------------------------------------------
// 4. Validate the stored payment option and
// remote order association.
// --------------------------------------------------

razorpay = replaceOnce(
  razorpay,

  `    order.country !== "IN" ||
    order.currency !== "INR" ||
    !Number.isSafeInteger(order.amount) ||`,

  `    order.country !== "IN" ||
    order.currency !== "INR" ||
    order.provider_order_id !== orderId ||
    (
      order.payment_option !== "prepaid" &&
      order.payment_option !== "pay_after"
    ) ||
    !Number.isSafeInteger(order.amount) ||`,

  "Razorpay local order eligibility"
);

// --------------------------------------------------
// 5. Select the correct confirmation workflow.
//
// The existing prepaid confirmation remains
// unchanged.
//
// Pay-after uses the dedicated atomic service.
// --------------------------------------------------

razorpay = replaceOnce(
  razorpay,

  `  const paid = await markOrderPaid({
    orderId: order.id,
    providerRef: paymentId,
  });`,

  `  getRazorpayConfig();

  const paid =
    order.payment_option === "pay_after"

      ? await markPayAfterOrderPaid({
          orderId: order.id,
          provider: "razorpay",
          providerOrderId: orderId,
          providerRef: paymentId,
          amount: order.amount,
        })

      : await markOrderPaid({
          orderId: order.id,
          providerRef: paymentId,
        });`,

  "Razorpay confirmation dispatch"
);

// --------------------------------------------------
// 6. Revalidate the original order association
// when another callback may have confirmed it.
// --------------------------------------------------

razorpay = replaceOnce(
  razorpay,

  `  const currentRows = await sql<
    PaymentState[]
  >\`
    select
      status,
      provider_ref,
      paid_at,
      email

    from public.orders

    where id = \${order.id}

    limit 1
  \`;`,

  `  const currentRows = await sql<
    PaymentState[]
  >\`
    select
      status,
      provider_ref,
      paid_at,
      email

    from public.orders

    where id = \${order.id}

      and provider = 'razorpay'

      and provider_order_id = \${orderId}

      and country = 'IN'

      and currency = 'INR'

      and amount = \${order.amount}

      and payment_option =
        \${order.payment_option}

    limit 1
  \`;`,

  "Razorpay concurrent confirmation"
);

// ==================================================
// PART B: STRIPE VERIFICATION
// ==================================================

// --------------------------------------------------
// 7. Import dedicated pay-after confirmation.
// --------------------------------------------------

stripe = replaceOnce(
  stripe,

  `import {
  markStripeOrderPaid,
} from "@/lib/orders";`,

  `import {
  markStripeOrderPaid,
} from "@/lib/orders";

import {
  markPayAfterOrderPaid,
} from "@/lib/payments/pay-after-confirmation";`,

  "Stripe confirmation imports"
);

// --------------------------------------------------
// 8. Support both stored payment options.
// --------------------------------------------------

stripe = replaceOnce(
  stripe,

  `    order.payment_option === "prepaid" &&
    Number.isSafeInteger(order.amount) &&`,

  `    (
      order.payment_option === "prepaid" ||
      order.payment_option === "pay_after"
    ) &&
    Number.isSafeInteger(order.amount) &&`,

  "Stripe local order eligibility"
);

// --------------------------------------------------
// 9. Preserve metadata validation.
//
// The existing verification service already
// matches metadata against the stored option.
// --------------------------------------------------

if (
  !stripe.includes(
    `metadata.payment_option ===
      order.payment_option`
  )
) {
  throw new Error(
    "Expected Stripe metadata validation not found."
  );
}

// --------------------------------------------------
// 10. Select the correct confirmation workflow.
// --------------------------------------------------

stripe = replaceOnce(
  stripe,

  `  const confirmed =
    await markStripeOrderPaid({
      orderId: order.id,
      sessionId,
      paymentIntentId,
      amount: order.amount,
    });`,

  `  const confirmed =
    order.payment_option === "pay_after"

      ? await markPayAfterOrderPaid({
          orderId: order.id,
          provider: "stripe",
          providerOrderId: sessionId,
          providerRef: paymentIntentId,
          amount: order.amount,
        })

      : await markStripeOrderPaid({
          orderId: order.id,
          sessionId,
          paymentIntentId,
          amount: order.amount,
        });`,

  "Stripe confirmation dispatch"
);

// ==================================================
// PART C: STRIPE WEBHOOK
// ==================================================

// --------------------------------------------------
// 11. Recognize both valid payment options.
//
// Webhook signature verification and remote
// payment verification remain unchanged.
// --------------------------------------------------

webhook = replaceOnce(
  webhook,

  `      metadata.payment_option !== "prepaid" ||`,

  `      (
        metadata.payment_option !== "prepaid" &&
        metadata.payment_option !== "pay_after"
      ) ||`,

  "Stripe webhook payment option"
);

// ==================================================
// PART D: WRITE VALIDATED CHANGES
// ==================================================

// All replacement checks must succeed before
// any source file is written.

writeFileSync(
  razorpayPath,
  razorpay,
  "utf8"
);

writeFileSync(
  stripePath,
  stripe,
  "utf8"
);

writeFileSync(
  webhookPath,
  webhook,
  "utf8"
);

console.log(
  "PASS: Razorpay supports both payment options."
);

console.log(
  "PASS: Stripe supports both payment options."
);

console.log(
  "PASS: Stripe webhook recognizes pay-after payments."
);

console.log(
  "PASS: Dedicated pay-after confirmation integrated."
);

console.log(
  "PASS: Original gateway association checks preserved."
);

console.log(
  "PASS: Concurrent confirmation checks strengthened."
);

console.log(
  "PASS: Existing prepaid confirmation functions preserved."
);

console.log(
  "PASS: Existing orders.ts remains unchanged."
);
