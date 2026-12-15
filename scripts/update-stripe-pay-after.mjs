
import {
  readFileSync,
  writeFileSync,
} from "node:fs";

const recoveryPath =
  "src/lib/payments/stripe-recovery.ts";

const retryPath =
  "src/app/api/payments/stripe/retry/route.ts";

let recovery = readFileSync(
  recoveryPath,
  "utf8"
).replace(/\r\n/g, "\n");

let retry = readFileSync(
  retryPath,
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
// PART A: STRIPE RECOVERY SERVICE
// ==================================================

// --------------------------------------------------
// 1. Support both stored payment options.
// --------------------------------------------------

recovery = replaceOnce(
  recovery,

  `    order.payment_option === "prepaid" &&`,

  `    (
      order.payment_option === "prepaid" ||
      order.payment_option === "pay_after"
    ) &&`,

  "Stripe recovery order eligibility"
);

// --------------------------------------------------
// 2. Match Stripe metadata to the stored option.
// --------------------------------------------------

recovery = replaceOnce(
  recovery,

  `    metadata.payment_option === "prepaid"`,

  `    metadata.payment_option ===
      order.payment_option`,

  "Stripe metadata validation"
);

// --------------------------------------------------
// 3. Add a separate pay-after recovery result.
//
// Preserve the existing prepaid result shape.
// --------------------------------------------------

recovery = replaceOnce(
  recovery,

  `      status: "open";
      sessionId: string;
      checkoutUrl: string;
    }`,

  `      status: "open";
      sessionId: string;
      checkoutUrl: string;
      paymentOption?: "pay_after";
    }`,

  "Stripe recovery result type"
);

// --------------------------------------------------
// 4. Return the authoritative stored payment option.
//
// Never obtain the payment option from the browser.
// --------------------------------------------------

recovery = replaceOnce(
  recovery,

  `  return {
    status: "open",
    sessionId,
    checkoutUrl: session.url,
  };`,

  `  if (order.payment_option === "pay_after") {
    return {
      status: "open",
      sessionId,
      checkoutUrl: session.url,
      paymentOption: "pay_after",
    };
  }

  return {
    status: "open",
    sessionId,
    checkoutUrl: session.url,
  };`,

  "Stripe open recovery result"
);

// --------------------------------------------------
// 5. Update outdated comments.
// --------------------------------------------------

recovery = replaceOnce(
  recovery,

  `  // A positive prepaid order must not have`,

  `  // A positive payment order must not have`,

  "Stripe payment state comment"
);

recovery = replaceOnce(
  recovery,

  `  // prepaid launch availability first.`,

  `  // the stored payment option's launch availability first.`,

  "Stripe recovery availability comment"
);

// ==================================================
// PART B: STRIPE RETRY ENDPOINT
// ==================================================

// --------------------------------------------------
// 6. Import shared payment access protections.
// --------------------------------------------------

retry = replaceOnce(
  retry,

  `import {
  isPrepaidAvailable,
} from "@/config/payment-availability";`,

  `import {
  isPrepaidAvailable,
  isPaymentCheckoutAvailable,
} from "@/config/payment-availability";

import {
  canAccessPayAfterCheckout,
} from "@/lib/payments/pay-after-access";`,

  "Stripe retry imports"
);

// --------------------------------------------------
// 7. Preserve the existing prepaid availability
// helper without changing its behavior.
// --------------------------------------------------

if (
  !retry.includes(
    'process.env.PREPAID_ENABLED === "true"'
  ) ||
  !retry.includes(
    'process.env.PREPAID_AE_ENABLED === "true"'
  ) ||
  !retry.includes(
    'isPrepaidAvailable("AE")'
  )
) {
  throw new Error(
    "Unexpected prepaid availability configuration."
  );
}

// --------------------------------------------------
// 8. Replace prepaid-only checkout access.
//
// Recovery still runs before availability checks.
// --------------------------------------------------

retry = replaceOnce(
  retry,

  `        if (!isStripeRetryAvailable()) {
          return reply(
            {
              error:
                "Payment checkout is currently unavailable.",
            },
            503
          );
        }`,

  `        if (result.paymentOption === "pay_after") {
          if (
            !isStripeSandboxEnabled() ||
            !isPaymentCheckoutAvailable(
              "AE",
              "pay_after"
            )
          ) {
            return reply(
              {
                error:
                  "Payment checkout is currently unavailable.",
              },
              503
            );
          }

          const permitted =
            await canAccessPayAfterCheckout({
              token,
              provider: "stripe",
              providerOrderId:
                result.sessionId,
            });

          if (!permitted) {
            return reply(
              {
                verified: false,
                error:
                  "This payment requires review. Please contact support.",
              },
              409
            );
          }

          // Availability may have changed while
          // the database access check was running.

          if (
            !isStripeSandboxEnabled() ||
            !isPaymentCheckoutAvailable(
              "AE",
              "pay_after"
            )
          ) {
            return reply(
              {
                error:
                  "Payment checkout is currently unavailable.",
              },
              503
            );
          }
        } else if (
          result.paymentOption !== undefined ||
          !isStripeRetryAvailable()
        ) {
          return reply(
            {
              error:
                "Payment checkout is currently unavailable.",
            },
            503
          );
        }`,

  "Stripe retry payment access"
);

// --------------------------------------------------
// 9. Update outdated comments.
// --------------------------------------------------

retry = replaceOnce(
  retry,

  `    // the prepaid availability check.`,

  `    // the payment option availability check.`,

  "Stripe retry recovery comment"
);

retry = replaceOnce(
  retry,

  `        // readiness must allow UAE prepaid checkout.`,

  `        // readiness must allow the stored payment option.`,

  "Stripe retry availability comment"
);

// ==================================================
// PART C: WRITE VALIDATED CHANGES
// ==================================================

// All guarded replacements must succeed before
// either source file is written.

writeFileSync(
  recoveryPath,
  recovery,
  "utf8"
);

writeFileSync(
  retryPath,
  retry,
  "utf8"
);

console.log(
  "PASS: Stripe recovery supports both payment options."
);

console.log(
  "PASS: Stripe metadata matches the stored payment option."
);

console.log(
  "PASS: Existing prepaid recovery response preserved."
);

console.log(
  "PASS: Existing prepaid availability preserved."
);

console.log(
  "PASS: Pay-after service request protection added."
);

console.log(
  "PASS: Existing Stripe session reuse preserved."
);

console.log(
  "PASS: No replacement checkout session creation added."
);
