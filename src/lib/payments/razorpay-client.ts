"use client";

export type RazorpayPaymentResponse = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

export type RazorpayCheckoutData = {
  provider: "razorpay";
  keyId: string;
  orderId: string;
  amount: number;
  currency: string;
  name: string;
  email: string | null;
  phoneNumber?: string | null;
  url: string;
};

type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;

  prefill: {
    name: string;
    email?: string;
    contact?: string;
  };

  theme: {
    color: string;
  };

  retry: {
    enabled: boolean;
  };

  config: {
    display: {
      blocks: Record<
        string,
        {
          name: string;
          instruments: {
            method: string;
          }[];
        }
      >;

      sequence: string[];

      preferences: {
        show_default_blocks: boolean;
      };
    };
  };

  handler: (
    response: RazorpayPaymentResponse
  ) => void;

  modal: {
    ondismiss: () => void;
  };
};

type RazorpayInstance = {
  open: () => void;

  on: (
    event: string,
    callback: (response: unknown) => void
  ) => void;
};

declare global {
  interface Window {
    Razorpay?: new (
      options: RazorpayOptions
    ) => RazorpayInstance;
  }
}

type CheckoutCallbacks = {
  onVerifying?: () => void;
  onFailure?: () => void;
  onDismiss?: () => void;
};

const ORDER_ID_RE =
  /^order_[a-zA-Z0-9]+$/;

const PRIVATE_ORDER_PATH_RE =
  /^\/order\/[A-Za-z0-9_-]{20,64}$/;

const PHONE_RE =
  /^\+[1-9]\d{7,14}$/;

const EMAIL_RE =
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isRazorpayReady(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.Razorpay === "function"
  );
}

async function verifyRazorpayCheckout(
  response: RazorpayPaymentResponse,
  orderUrl: string
): Promise<void> {
  try {
    await fetch(
      "/api/payments/razorpay/verify",
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          razorpay_payment_id:
            response.razorpay_payment_id,

          razorpay_order_id:
            response.razorpay_order_id,

          razorpay_signature:
            response.razorpay_signature,
        }),

        cache: "no-store",

        signal: AbortSignal.timeout(30000),
      }
    );
  } catch {
    // The private order page can recover
    // payment confirmation if verification
    // is interrupted or temporarily unavailable.
  }

  window.location.assign(orderUrl);
}

export function openRazorpayCheckout(
  data: RazorpayCheckoutData,
  callbacks: CheckoutCallbacks = {}
): void {
  if (
    typeof window === "undefined" ||
    !window.Razorpay
  ) {
    throw new Error(
      "The payment service is not ready. Please try again."
    );
  }

  if (data.provider !== "razorpay") {
    throw new Error(
      "Invalid payment provider."
    );
  }

  // Sandbox-only payment protection.

  if (
    typeof data.keyId !== "string" ||
    !/^rzp_(test|live)_[A-Za-z0-9]+$/.test(data.keyId)
  ) {
    throw new Error(
      "Only Razorpay test payments are currently supported."
    );
  }

  if (
    typeof data.orderId !== "string" ||
    !ORDER_ID_RE.test(data.orderId)
  ) {
    throw new Error(
      "Invalid payment order."
    );
  }

  if (
    !Number.isSafeInteger(data.amount) ||
    data.amount <= 0
  ) {
    throw new Error(
      "Invalid payment amount."
    );
  }

  if (data.currency !== "INR") {
    throw new Error(
      "Unsupported payment currency."
    );
  }

  const orderUrl = new URL(
    data.url,
    window.location.origin
  );

  if (
    orderUrl.origin !==
      window.location.origin ||
    !PRIVATE_ORDER_PATH_RE.test(
      orderUrl.pathname
    ) ||
    orderUrl.search ||
    orderUrl.hash
  ) {
    throw new Error(
      "Invalid order recovery address."
    );
  }

  const customerName =
    typeof data.name === "string"
      ? data.name.trim().slice(0, 100)
      : "";

  if (!customerName) {
    throw new Error(
      "Customer name is missing."
    );
  }

  const prefill: RazorpayOptions["prefill"] =
    {
      name: customerName,
    };

  // Email is optional.
  // Do not send empty or deleted email addresses.

  if (typeof data.email === "string") {
    const email = data.email.trim();

    if (
      email.length <= 254 &&
      EMAIL_RE.test(email) &&
      !email
        .toLowerCase()
        .endsWith("@deleted.invalid")
    ) {
      prefill.email = email;
    }
  }

  // Prefill the customer's WhatsApp number
  // as the Razorpay contact number.
  //
  // This does not verify WhatsApp ownership.

  if (
    typeof data.phoneNumber === "string"
  ) {
    const phone = data.phoneNumber.trim();

    if (PHONE_RE.test(phone)) {
      prefill.contact = phone;
    }
  }

  let paymentSubmitted = false;
  let dismissed = false;

  const options: RazorpayOptions = {
    key: data.keyId,

    amount: data.amount,

    currency: data.currency,

    name: "Posting Global",

    description:
      "Professional resume rewrite",

    order_id: data.orderId,

    prefill,

    theme: {
      color: "#4f46e5",
    },

    retry: {
      enabled: true,
    },

    config: {
      display: {
        blocks: {
          upi: {
            name: "Pay using UPI",

            instruments: [
              {
                method: "upi",
              },
            ],
          },

          cards: {
            name: "Pay using cards",

            instruments: [
              {
                method: "card",
              },
            ],
          },

          netbanking: {
            name: "Pay using net banking",

            instruments: [
              {
                method: "netbanking",
              },
            ],
          },
        },

        sequence: [
          "block.upi",
          "block.cards",
          "block.netbanking",
        ],

        preferences: {
          show_default_blocks: false,
        },
      },
    },

    handler: (
      response: RazorpayPaymentResponse
    ) => {
      if (
        paymentSubmitted ||
        dismissed
      ) {
        return;
      }

      paymentSubmitted = true;

      callbacks.onVerifying?.();

      void verifyRazorpayCheckout(
        response,
        orderUrl.toString()
      );
    },

    modal: {
      ondismiss: () => {
        if (
          paymentSubmitted ||
          dismissed
        ) {
          return;
        }

        dismissed = true;

        callbacks.onDismiss?.();
      },
    },
  };

  const checkout = new window.Razorpay(
    options
  );

  checkout.on(
    "payment.failed",
    () => {
      if (
        paymentSubmitted ||
        dismissed
      ) {
        return;
      }

      callbacks.onFailure?.();
    }
  );

  checkout.open();
}