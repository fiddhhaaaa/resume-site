"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Script from "next/script";

import {
  openRazorpayCheckout,
  type RazorpayCheckoutData,
} from "@/lib/payments/razorpay-client";

export default function PaymentRecovery({
  token,
}: {
  token: string;
}) {
  const router = useRouter();

  const [loading, setLoading] =
    useState(false);

  const [retrying, setRetrying] =
    useState(false);

  const [verifying, setVerifying] =
    useState(false);

  const [razorpayReady, setRazorpayReady] =
    useState(false);

  const [scriptFailed, setScriptFailed] =
    useState(false);

  const [message, setMessage] =
    useState("");

  const [error, setError] =
    useState("");

  const [confirmed, setConfirmed] =
    useState(false);

  const busy = useRef(false);

  function release() {
    busy.current = false;

    setLoading(false);
    setRetrying(false);
    setVerifying(false);
  }

  async function checkPayment() {
    if (busy.current || confirmed) {
      return;
    }

    busy.current = true;

    setLoading(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch(
        "/api/payments/razorpay/reconcile",
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify({ token }),

          cache: "no-store",

          signal: AbortSignal.timeout(60000),
        }
      );

      const result = await response
        .json()
        .catch(() => null);

      if (!response.ok) {
        throw new Error(
          result?.error ??
            "Unable to check payment status."
        );
      }

      if (result?.verified === true) {
        setConfirmed(true);

        setMessage(
          "Payment confirmed successfully. Updating your order..."
        );

        router.refresh();

        return;
      }

      if (result?.status === "pending") {
        setMessage(
          "Your payment has not been confirmed yet. If money was deducted, please do not pay again."
        );

        router.refresh();

        return;
      }

      throw new Error(
        "Unable to confirm payment status."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to check payment status."
      );
    } finally {
      release();
    }
  }

  async function retryPayment() {
    if (
      busy.current ||
      confirmed ||
      !razorpayReady
    ) {
      return;
    }

    busy.current = true;

    setRetrying(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch(
        "/api/payments/razorpay/retry",
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify({ token }),

          cache: "no-store",

          signal: AbortSignal.timeout(60000),
        }
      );

      const result = await response
        .json()
        .catch(() => null);

      if (!response.ok) {
        throw new Error(
          result?.error ??
            "Unable to retry payment."
        );
      }

      if (result?.status === "paid") {
        setConfirmed(true);

        setMessage(
          "Your payment is already confirmed."
        );

        release();

        router.refresh();

        return;
      }

      if (result?.status === "pending") {
        setMessage(
          result.message ??
            "An existing payment is being processed. Please do not pay again."
        );

        release();

        router.refresh();

        return;
      }

      if (
        result?.status !== "retry" ||
        result?.provider !== "razorpay"
      ) {
        throw new Error(
          "Invalid payment retry response."
        );
      }

      const data =
        result as RazorpayCheckoutData;

      openRazorpayCheckout(data, {
        onVerifying: () => {
          setVerifying(true);
          setError("");

          setMessage(
            "Confirming your payment securely..."
          );
        },

        onFailure: () => {
          setError(
            "Payment was unsuccessful. You can retry inside the payment window."
          );
        },

        onDismiss: () => {
          setError("");

          setMessage(
            "Payment window closed. Check your payment status before trying again."
          );

          release();

          router.refresh();
        },
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to retry payment."
      );

      release();
    }
  }

  const disabled =
    loading ||
    retrying ||
    verifying ||
    confirmed;

  return (
    <>
      <Script
        src="https://checkout.razorpay.com/v1/checkout.js"
        strategy="afterInteractive"

        onReady={() => {
          setRazorpayReady(true);
          setScriptFailed(false);
        }}

        onError={() => {
          setRazorpayReady(false);
          setScriptFailed(true);
        }}
      />

      <div className="mt-6 space-y-4 rounded-xl border border-gray-200 bg-gray-50 p-5">
        <div>
          <h2 className="font-semibold text-gray-900">
            Already completed your payment?
          </h2>

          <p className="mt-2 text-sm text-gray-600">
            Check whether your payment has been
            confirmed before making another attempt.
          </p>
        </div>

        <button
          type="button"
          onClick={checkPayment}
          disabled={disabled}
          className="w-full rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading
            ? "Checking payment..."
            : "Check payment status"}
        </button>

        <div className="border-t border-gray-200 pt-4">
          <h2 className="font-semibold text-gray-900">
            Payment failed or cancelled?
          </h2>

          <p className="mt-2 text-sm text-gray-600">
            You can retry using your existing order.
            If money was deducted, check your payment
            status first.
          </p>

          <button
            type="button"
            onClick={retryPayment}
            disabled={
              disabled ||
              !razorpayReady
            }
            className="mt-3 w-full rounded-lg border border-indigo-600 px-5 py-3 text-sm font-semibold text-indigo-600 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {verifying
              ? "Verifying payment..."
              : retrying
                ? "Please wait..."
                : "Retry payment"}
          </button>
        </div>

        {scriptFailed && (
          <p
            role="alert"
            className="text-sm text-red-600"
          >
            Payment checkout could not load.
            Please refresh the page.
          </p>
        )}

        {message && (
          <p
            role="status"
            className="rounded-lg bg-indigo-50 p-3 text-sm text-indigo-700"
          >
            {message}
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-3 text-sm text-red-600"
          >
            {error}
          </p>
        )}

        <p className="text-xs text-gray-500">
          Checking payment status does not charge
          you again. Payment retries reuse your
          existing order.
        </p>
      </div>
    </>
  );
}