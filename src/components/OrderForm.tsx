"use client";

import { useState, useRef } from "react";
import Script from "next/script";
import type { CountryCode } from "@/config/prices";
import Turnstile from "./Turnstile";

type RazorpayPaymentResponse = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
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

type CheckoutResponse =
  | {
      provider: "dev";
      url: string;
    }
  | {
      provider: "razorpay";
      keyId: string;
      orderId: string;
      amount: number;
      currency: string;
      name: string;
      email: string;
      url: string;
    };

export default function OrderForm({
  country,
  priceText,
}: {
  country: CountryCode;
  priceText: string;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [razorpayReady, setRazorpayReady] =
    useState(false);

  const [scriptFailed, setScriptFailed] =
    useState(false);

  const [verifying, setVerifying] =
    useState(false);

  const submitting = useRef(false);

  const [token, setToken] =
    useState<string | null>(null);

  const [resetKey, setResetKey] =
    useState(0);

  const needsCheck = Boolean(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  );

  function releaseForm() {
    submitting.current = false;
    setLoading(false);
  }

  async function verifyPayment(
    response: RazorpayPaymentResponse,
    orderUrl: string
  ) {
    setVerifying(true);
    setError("");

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
          signal: AbortSignal.timeout(30000),
        }
      );
    } catch {
      // Do not ask the customer to pay again.
      // The order page displays the database status.
    }

    window.location.href = orderUrl;
  }

  async function submit(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    if (submitting.current) {
      return;
    }

    submitting.current = true;
    setLoading(true);
    setError("");

    try {
      const res = await fetch(
        "/api/checkout",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name,
            email,
            country,
            agreed,
            turnstileToken: token,
          }),
        }
      );

      const result = await res.json();

      if (!res.ok) {
        throw new Error(
          result.error ??
            "Something went wrong."
        );
      }

      const data =
        result as CheckoutResponse;

      if (data.provider === "dev") {
        window.location.href = data.url;
        return;
      }

      if (data.provider !== "razorpay") {
        throw new Error(
          "Unsupported payment provider."
        );
      }

      const Razorpay = (
        window as RazorpayWindow
      ).Razorpay;

      if (!Razorpay) {
        throw new Error(
          "Payment checkout could not load. Please refresh and try again."
        );
      }

      let paymentSubmitted = false;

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

          void verifyPayment(
            response,
            data.url
          );
        },

        modal: {
          ondismiss: () => {
            if (paymentSubmitted) {
              return;
            }

            setError(
              "Payment window closed. If you completed a payment, contact support before trying again."
            );

            releaseForm();
          },
        },
      });

      checkout.on(
        "payment.failed",
        () => {
          if (!paymentSubmitted) {
            setError(
              "Payment was unsuccessful. You can retry inside the payment window."
            );
          }
        }
      );

      checkout.open();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong."
      );

      releaseForm();
    } finally {
      setToken(null);
      setResetKey((k) => k + 1);
    }
  }

  return (
    <>
      {country === "IN" && (
        <Script
          src="https://checkout.razorpay.com/v1/checkout.js"
          strategy="afterInteractive"
          onReady={() => {
            setRazorpayReady(true);
            setScriptFailed(false);
          }}
          onError={() => {
            setScriptFailed(true);
            setRazorpayReady(false);
          }}
        />
      )}

      <form
        onSubmit={submit}
        className="mt-8 space-y-4 text-left"
      >
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-5">
          <p className="font-semibold">
            Professional resume rewrite
          </p>

          <p className="mt-1 text-3xl font-bold">
            {priceText}
          </p>

          <p className="mt-1 text-sm text-gray-600">
            One-time payment. After paying, you
            upload your resume and tell us the
            job you want.
          </p>
        </div>

        <div>
          <label
            htmlFor="name"
            className="text-sm font-medium"
          >
            Full name
          </label>

          <input
            id="name"
            required
            maxLength={100}
            autoComplete="name"
            value={name}
            disabled={loading}
            onChange={(e) =>
              setName(e.target.value)
            }
            className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="email"
            className="text-sm font-medium"
          >
            Email address
          </label>

          <input
            id="email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            value={email}
            disabled={loading}
            onChange={(e) =>
              setEmail(e.target.value)
            }
            className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
          />

          <p className="mt-1 text-xs text-gray-500">
            Your receipt and your private order
            link are sent here.
          </p>
        </div>

        <label className="flex items-start gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            required
            checked={agreed}
            disabled={loading}
            onChange={(e) =>
              setAgreed(e.target.checked)
            }
            className="mt-1"
          />

          <span>
            I agree to the{" "}
            <a
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              Terms
            </a>{" "}
            and the{" "}
            <a
              href="/refund-policy"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              Refund Policy
            </a>.
          </span>
        </label>

        <Turnstile
          onToken={setToken}
          resetKey={resetKey}
        />

        {scriptFailed && (
          <p className="text-sm text-red-600">
            Payment checkout could not load.
            Please refresh the page.
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="text-sm text-red-600"
          >
            {error}
          </p>
        )}

        {verifying && (
          <p
            role="status"
            className="text-sm text-indigo-600"
          >
            Confirming your payment securely.
            Please do not close this page.
          </p>
        )}

        <button
          type="submit"
          disabled={
            loading ||
            (needsCheck && !token) ||
            (country === "IN" &&
              !razorpayReady)
          }
          className="w-full rounded-lg bg-indigo-600 px-6 py-3 font-semibold text-white disabled:opacity-50"
        >
          {verifying
            ? "Verifying payment..."
            : loading
              ? "Please wait..."
              : "Pay " + priceText}
        </button>
      </form>
    </>
  );
}