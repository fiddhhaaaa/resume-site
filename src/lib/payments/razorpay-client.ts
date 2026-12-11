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
  email: string;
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
    email: string;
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
    handler: () => void
  ) => void;
};

type RazorpayWindow = Window & {
  Razorpay?: new (
    options: RazorpayOptions
  ) => RazorpayInstance;
};

type CheckoutCallbacks = {
  onVerifying: () => void;
  onFailure: () => void;
  onDismiss: () => void;
};

export function isRazorpayReady(): boolean {
  return Boolean(
    (window as RazorpayWindow).Razorpay
  );
}

export async function verifyRazorpayCheckout(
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
          razorpay_order_id:
            response.razorpay_order_id,

          razorpay_payment_id:
            response.razorpay_payment_id,

          razorpay_signature:
            response.razorpay_signature,
        }),

        cache: "no-store",

        signal: AbortSignal.timeout(30000),
      }
    );
  } catch {
    // Payment may already have been completed.
    // Redirect to the existing order page for recovery.
  }

  window.location.assign(orderUrl);
}

export function openRazorpayCheckout(
  data: RazorpayCheckoutData,
  callbacks: CheckoutCallbacks
): void {
  const Razorpay = (
    window as RazorpayWindow
  ).Razorpay;

  if (!Razorpay) {
    throw new Error(
      "Payment checkout could not load. Please refresh and try again."
    );
  }

  if (
    !data.keyId.startsWith("rzp_test_") ||
    !/^order_[A-Za-z0-9]+$/.test(
      data.orderId
    ) ||
    !Number.isSafeInteger(data.amount) ||
    data.amount <= 0 ||
    data.currency !== "INR"
  ) {
    throw new Error(
      "Invalid payment configuration."
    );
  }

  const orderUrl = new URL(
    data.url,
    window.location.origin
  );

  if (
    orderUrl.origin !== window.location.origin ||
    !/^\/order\/[A-Za-z0-9_-]{20,64}$/.test(
      orderUrl.pathname
    )
  ) {
    throw new Error(
      "Invalid order redirect."
    );
  }

  let paymentSubmitted = false;
  let dismissed = false;

  const checkout = new Razorpay({
    key: data.keyId,
    amount: data.amount,
    currency: data.currency,

    name: "Posting Global",

    description:
      "Professional resume rewrite",

    order_id: data.orderId,

    prefill: {
      name: data.name,
      email: data.email,
    },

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
            name: "UPI",

            instruments: [
              { method: "upi" },
            ],
          },

          cards: {
            name: "Cards",

            instruments: [
              { method: "card" },
            ],
          },

          netbanking: {
            name: "Netbanking",

            instruments: [
              { method: "netbanking" },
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

    handler: (response) => {
      if (paymentSubmitted) {
        return;
      }

      paymentSubmitted = true;

      callbacks.onVerifying();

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

        callbacks.onDismiss();
      },
    },
  });

  checkout.on(
    "payment.failed",
    () => {
      if (
        !paymentSubmitted &&
        !dismissed
      ) {
        callbacks.onFailure();
      }
    }
  );

  checkout.open();
}