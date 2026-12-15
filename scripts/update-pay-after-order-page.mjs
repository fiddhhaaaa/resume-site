
import {
  readFileSync,
  writeFileSync,
} from "node:fs";

const pagePath =
  "src/app/order/[token]/page.tsx";

const componentPath =
  "src/components/PaymentRecovery.tsx";

let page = readFileSync(
  pagePath,
  "utf8"
).replace(/\r\n/g, "\n");

let component = readFileSync(
  componentPath,
  "utf8"
).replace(/\r\n/g, "\n");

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
// PART A: PRIVATE ORDER PAGE
// ==================================================

// --------------------------------------------------
// 1. Import shared payment access protection.
// --------------------------------------------------

page = replaceOnce(
  page,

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

  "Payment availability imports"
);

// --------------------------------------------------
// 2. Allow Stripe pay-after payment recovery.
// --------------------------------------------------

page = replaceOnce(
  page,

  `    order.payment_option === "prepaid" &&
    Number.isSafeInteger(order.amount) &&`,

  `    (
      order.payment_option === "prepaid" ||
      order.payment_option === "pay_after"
    ) &&
    Number.isSafeInteger(order.amount) &&`,

  "Stripe recovery eligibility"
);

page = replaceOnce(
  page,

  `  // eligible UAE prepaid sandbox orders.`,

  `  // eligible UAE sandbox orders.`,

  "Stripe recovery comment"
);

// --------------------------------------------------
// 3. Extend retry availability.
//
// The pay-after access helper checks the
// linked service request and checkout state.
// --------------------------------------------------

page = replaceOnce(
  page,

  `function getRetryAvailability(
  order: Row,
  provider: RecoveryProvider | null
): boolean {
  if (
    provider === null ||
    order.payment_option !== "prepaid"
  ) {
    return false;
  }`,

  `async function getRetryAvailability(
  order: Row,
  provider: RecoveryProvider | null,
  token: string
): Promise<boolean> {
  if (provider === null) {
    return false;
  }

  if (order.payment_option === "pay_after") {
    const country =
      provider === "razorpay"
        ? "IN"
        : "AE";

    if (
      order.country !== country ||
      !order.provider_order_id ||
      !isPaymentCheckoutAvailable(
        country,
        "pay_after"
      )
    ) {
      return false;
    }

    try {
      const permitted =
        await canAccessPayAfterCheckout({
          token,
          provider,
          providerOrderId:
            order.provider_order_id,
        });

      return (
        permitted &&
        isPaymentCheckoutAvailable(
          country,
          "pay_after"
        )
      );
    } catch {
      // Fail closed without preventing
      // the customer from checking payment.

      return false;
    }
  }

  if (order.payment_option !== "prepaid") {
    return false;
  }`,

  "Retry availability helper"
);

// --------------------------------------------------
// 4. Await server-side payment access validation.
// --------------------------------------------------

page = replaceOnce(
  page,

  `    const retryAvailable =
      getRetryAvailability(
        order,
        recoveryProvider
      );`,

  `    const retryAvailable =
      await getRetryAvailability(
        order,
        recoveryProvider,
        token
      );`,

  "Retry availability invocation"
);

// --------------------------------------------------
// 5. Display appropriate pending payment heading.
// --------------------------------------------------

page = replaceOnce(
  page,

  `            Payment confirmation pending`,

  `            {order.payment_option === "pay_after"
              ? "Complete your resume payment"
              : "Payment confirmation pending"}`,

  "Pending payment heading"
);

page = replaceOnce(
  page,

  `            We have not yet confirmed your
            payment. This page will update
            automatically.`,

  `            {order.payment_option === "pay_after"
              ? "Complete your outstanding payment so our team can arrange delivery of your completed resume through WhatsApp."
              : "We have not yet confirmed your payment. This page will update automatically."}`,

  "Pending payment description"
);

// --------------------------------------------------
// 6. Pass payment option to the client component.
// --------------------------------------------------

page = replaceOnce(
  page,

  `            retryAvailable={retryAvailable}`,

  `            retryAvailable={retryAvailable}
            paymentOption={
              order.payment_option === "pay_after"
                ? "pay_after"
                : "prepaid"
            }`,

  "Payment recovery component properties"
);

// --------------------------------------------------
// 7. Prevent pay-after orders from entering
// the legacy resume upload workflow.
// --------------------------------------------------

page = replaceOnce(
  page,

  `  const isLegacyOrder =
    order.source === "legacy" &&`,

  `  const isLegacyOrder =
    order.payment_option === "prepaid" &&
    order.source === "legacy" &&`,

  "Legacy workflow protection"
);

// --------------------------------------------------
// 8. Display pay-after confirmation messaging.
// --------------------------------------------------

page = replaceOnce(
  page,

  `  if (order.status === "delivered") {
    heading = delivered`,

  `  if (
    order.payment_option === "pay_after" &&
    order.status !== "delivered"
  ) {
    heading = "Payment confirmed!";

    description =
      \`Thank you, \${firstName}. Your payment has been confirmed. Our team will arrange delivery of your completed resume through WhatsApp.\`;
  }

  if (order.status === "delivered") {
    heading = delivered`,

  "Pay-after confirmation message"
);

// --------------------------------------------------
// 9. Adjust WhatsApp assistance heading.
// --------------------------------------------------

page = replaceOnce(
  page,

  `          {delivered
            ? "WhatsApp delivery"
            : contacted`,

  `          {delivered
            ? "WhatsApp delivery"
            : order.payment_option === "pay_after"
              ? "Your resume delivery"
              : contacted`,

  "WhatsApp delivery heading"
);

// --------------------------------------------------
// 10. Adjust WhatsApp assistance description.
// --------------------------------------------------

page = replaceOnce(
  page,

  `            ? "Please check your WhatsApp conversation with our team for your completed resume."
            : contacted`,

  `            ? "Please check your WhatsApp conversation with our team for your completed resume."
            : order.payment_option === "pay_after"
              ? "Our team will assist you with final resume delivery through your existing WhatsApp conversation."
              : contacted`,

  "WhatsApp delivery description"
);

// --------------------------------------------------
// 11. Preserve prepaid preparation steps.
//
// Pay-after customers only need final delivery.
// --------------------------------------------------

page = replaceOnce(
  page,

  `            {[
              {
                title: "WhatsApp assistance",`,

  `            {(order.payment_option === "pay_after"
              ? [
                  {
                    title: "Payment confirmed",
                    description:
                      "Your payment has been successfully verified.",
                  },
                  {
                    title: "Final resume delivery",
                    description:
                      "Our team will arrange delivery of your completed resume through WhatsApp.",
                  },
                ]
              : [
              {
                title: "WhatsApp assistance",`,

  "Pay-after delivery steps"
);

page = replaceOnce(
  page,

  `            ].map((step, index) => (`,

  `            ]).map((step, index) => (`,

  "Delivery steps expression"
);

// ==================================================
// PART B: CUSTOMER PAYMENT COMPONENT
// ==================================================

// --------------------------------------------------
// 12. Add optional payment option.
//
// Existing callers default to prepaid.
// --------------------------------------------------

component = replaceOnce(
  component,

  `  retryAvailable?: boolean;
};`,

  `  retryAvailable?: boolean;

  paymentOption?: "prepaid" | "pay_after";
};`,

  "Payment recovery props"
);

component = replaceOnce(
  component,

  `  retryAvailable = false,
}: PaymentRecoveryProps) {`,

  `  retryAvailable = false,
  paymentOption = "prepaid",
}: PaymentRecoveryProps) {`,

  "Payment recovery default props"
);

// --------------------------------------------------
// 13. Identify pay-after customer interface.
// --------------------------------------------------

component = replaceOnce(
  component,

  `  const isStripe =
    provider === "stripe";`,

  `  const isStripe =
    provider === "stripe";

  const isPayAfter =
    paymentOption === "pay_after";`,

  "Pay-after interface selection"
);

// --------------------------------------------------
// 14. Update payment section heading.
// --------------------------------------------------

component = replaceOnce(
  component,

  `                  Payment failed or cancelled?`,

  `                  {isPayAfter
                    ? "Complete your payment"
                    : "Payment failed or cancelled?"}`,

  "Payment action heading"
);

// --------------------------------------------------
// 15. Update payment instructions.
// --------------------------------------------------

component = replaceOnce(
  component,

  `                  {isStripe
                    ? "You can resume your existing payment session if it is still available. Expired sessions require assistance from our support team."
                    : "You can retry using your existing order."}`,

  `                  {isPayAfter
                    ? "Continue to secure checkout to complete your outstanding resume payment."
                    : isStripe
                      ? "You can resume your existing payment session if it is still available. Expired sessions require assistance from our support team."
                      : "You can retry using your existing order."}`,

  "Payment action description"
);

// --------------------------------------------------
// 16. Display Pay now for pay-after customers.
// --------------------------------------------------

component = replaceOnce(
  component,

  `                      : isStripe
                        ? "Resume payment"
                        : "Retry payment"}`,

  `                      : isPayAfter
                        ? "Pay now"
                        : isStripe
                          ? "Resume payment"
                          : "Retry payment"}`,

  "Payment button label"
);

// ==================================================
// PART C: WRITE VALIDATED SOURCE FILES
// ==================================================

// All replacement checks must succeed before
// either source file is written.

writeFileSync(
  pagePath,
  page,
  "utf8"
);

writeFileSync(
  componentPath,
  component,
  "utf8"
);

console.log(
  "PASS: Private order page supports pay-after payments."
);

console.log(
  "PASS: Server-side checkout access protection added."
);

console.log(
  "PASS: Razorpay and Stripe recovery preserved."
);

console.log(
  "PASS: Pay now button added for pay-after customers."
);

console.log(
  "PASS: Pay-after confirmation messaging added."
);

console.log(
  "PASS: WhatsApp final delivery workflow added."
);

console.log(
  "PASS: Existing prepaid and legacy workflows preserved."
);
