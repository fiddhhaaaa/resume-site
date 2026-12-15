
import {
  readFileSync,
  writeFileSync,
} from "node:fs";

const path =
  "src/app/api/payments/razorpay/retry/route.ts";

let source = readFileSync(
  path,
  "utf8"
).replace(/\r\n/g, "\n");

function replaceOnce(
  original,
  replacement
) {
  const count =
    source.split(original).length - 1;

  if (count !== 1) {
    throw new Error(
      "Expected exactly one matching code block. No file changes written."
    );
  }

  source = source.replace(
    original,
    replacement
  );
}

// --------------------------------------------------
// 1. Import shared payment access protection.
// --------------------------------------------------

replaceOnce(
  `import {
  isPrepaidAvailable,
} from "@/config/payment-availability";`,

  `import {
  isPrepaidAvailable,
  isPaymentCheckoutAvailable,
} from "@/config/payment-availability";

import {
  canAccessPayAfterCheckout,
} from "@/lib/payments/pay-after-access";`
);

// --------------------------------------------------
// 2. Protect against payment option changes.
// --------------------------------------------------

replaceOnce(
  `    current.amount === original.amount &&
    current.provider_order_id ===`,

  `    current.amount === original.amount &&
    current.payment_option === original.payment_option &&
    current.provider_order_id ===`
);

// --------------------------------------------------
// 3. Replace prepaid-only checkout restrictions.
// --------------------------------------------------

const startMarker =
  "    // 15. Enforce stored payment option.";

const endMarker =
  "    // 17. Return checkout information.";

const start = source.indexOf(
  startMarker
);

const end = source.indexOf(
  endMarker
);

if (
  start < 0 ||
  end <= start ||
  source.indexOf(
    startMarker,
    start + 1
  ) !== -1 ||
  source.indexOf(
    endMarker,
    end + 1
  ) !== -1
) {
  throw new Error(
    "Expected payment restriction block not found."
  );
}

const oldBlock = source.slice(
  start,
  end
);

if (
  !oldBlock.includes(
    'order.payment_option !== "prepaid"'
  ) ||
  !oldBlock.includes(
    'current.payment_option !== "prepaid"'
  ) ||
  !oldBlock.includes(
    'if (!isPrepaidAvailable("IN"))'
  )
) {
  throw new Error(
    "Unexpected existing payment restriction logic."
  );
}

const replacement = `    // 15. Enforce stored payment option.
    //
    // Never trust payment options supplied
    // by the browser.
    //
    // Existing captured payment recovery
    // remains independent of launch flags.
    // --------------------------------------------------

    if (
      order.payment_option !==
        current.payment_option ||
      (
        current.payment_option !== "prepaid" &&
        current.payment_option !== "pay_after"
      )
    ) {
      return reply(
        {
          error:
            "Payment retry is unavailable for this payment option. Please contact support.",
        },
        409
      );
    }

    // --------------------------------------------------
    // 16. Enforce checkout availability.
    // --------------------------------------------------

    if (current.payment_option === "prepaid") {
      if (!isPrepaidAvailable("IN")) {
        return reply(
          {
            error:
              "New payment attempts are currently unavailable. You can still check your existing payment status.",
          },
          503
        );
      }
    } else {
      if (
        !isPaymentCheckoutAvailable(
          "IN",
          "pay_after"
        )
      ) {
        return reply(
          {
            error:
              "New payment attempts are currently unavailable. You can still check your existing payment status.",
          },
          503
        );
      }

      const permitted =
        await canAccessPayAfterCheckout({
          token: current.token,
          provider: "razorpay",
          providerOrderId: orderId,
        });

      if (!permitted) {
        return reply(
          {
            error:
              "This payment requires review. Please contact support.",
          },
          409
        );
      }

      if (
        !isPaymentCheckoutAvailable(
          "IN",
          "pay_after"
        )
      ) {
        return reply(
          {
            error:
              "New payment attempts are currently unavailable. You can still check your existing payment status.",
          },
          503
        );
      }
    }

    if (!isRazorpaySandboxEnabled()) {
      return reply(
        {
          error:
            "Payment retry is unavailable.",
        },
        503
      );
    }

    // --------------------------------------------------
`;

source =
  source.slice(0, start) +
  replacement +
  source.slice(end);

// --------------------------------------------------
// 4. Write only after all checks pass.
// --------------------------------------------------

writeFileSync(
  path,
  source,
  "utf8"
);

console.log(
  "PASS: Razorpay payment access updated."
);

console.log(
  "PASS: Existing prepaid availability preserved."
);

console.log(
  "PASS: Pay-after service request protection added."
);

console.log(
  "PASS: Existing payment recovery preserved."
);
