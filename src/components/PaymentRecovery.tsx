
"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Script from "next/script";

import {
  openRazorpayCheckout,
  type RazorpayCheckoutData,
} from "@/lib/payments/razorpay-client";

// --------------------------------------------------
// COMPONENT TYPES
// --------------------------------------------------

type RecoveryProvider =
  | "razorpay"
  | "stripe";

type PaymentRecoveryProps = {
  token: string;

  provider?: RecoveryProvider;

  retryAvailable?: boolean;

  paymentOption?: "prepaid" | "pay_after";
};

// --------------------------------------------------
// PROVIDER ENDPOINTS
// --------------------------------------------------

const RECOVERY_ENDPOINTS = {
  razorpay: {
    reconcile:
      "/api/payments/razorpay/reconcile",

    retry:
      "/api/payments/razorpay/retry",
  },

  stripe: {
    reconcile:
      "/api/payments/stripe/reconcile",

    retry:
      "/api/payments/stripe/retry",
  },
} as const;

const CONFIRMED_STATUSES = [
  "paid",
  "submitted",
  "in_progress",
  "delivered",
];

// --------------------------------------------------
// CLIENT-SIDE STRIPE URL VALIDATION
//
// Do not import the server-only Stripe
// checkout service into a client component.
// --------------------------------------------------

function isStripeHostedCheckoutUrl(
  value: unknown
): value is string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 8192
  ) {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      url.hostname === "checkout.stripe.com" &&
      url.port === "" &&
      url.username === "" &&
      url.password === "" &&
      (
      url.pathname.startsWith("/c/pay/") ||
      url.pathname.startsWith("/g/pay/")
    )
    );
  } catch {
    return false;
  }
}

// --------------------------------------------------
// RESPONSE MESSAGE VALIDATION
// --------------------------------------------------

function safeMessage(
  value: unknown,
  fallback: string
): string {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.length > 500
  ) {
    return fallback;
  }

  return value;
}

// --------------------------------------------------
// PAYMENT RECOVERY COMPONENT
// --------------------------------------------------

export default function PaymentRecovery({
  token,
  provider = "razorpay",
  retryAvailable = false,
  paymentOption = "prepaid",
}: PaymentRecoveryProps) {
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

  const [retryBlocked, setRetryBlocked] =
    useState(false);

  const busy = useRef(false);

  const confirmedRef = useRef(false);

  const isRazorpay =
    provider === "razorpay";

  const isStripe =
    provider === "stripe";

  const isPayAfter =
    paymentOption === "pay_after";

  const endpoints =
    RECOVERY_ENDPOINTS[provider];

  // --------------------------------------------------
  // RELEASE ACTIVE OPERATION
  // --------------------------------------------------

  function release() {
    busy.current = false;

    setLoading(false);
    setRetrying(false);
    setVerifying(false);
  }

  // --------------------------------------------------
  // HANDLE CONFIRMED PAYMENT
  //
  // Only call after receiving a successful
  // server-authorized confirmation response.
  // --------------------------------------------------

  function handleConfirmedPayment() {
    confirmedRef.current = true;

    setConfirmed(true);

    setRetryBlocked(true);

    setError("");

    setMessage(
      "Payment confirmed successfully. Updating your order..."
    );

    router.refresh();
  }

  // --------------------------------------------------
  // CHECK EXISTING PAYMENT STATUS
  //
  // Recovery remains independent of
  // new checkout availability.
  // --------------------------------------------------

  async function checkPayment() {
    if (
      busy.current ||
      confirmedRef.current ||
      !endpoints
    ) {
      return;
    }

    busy.current = true;

    setLoading(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch(
        endpoints.reconcile,
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify({ token }),

          cache: "no-store",

          credentials: "same-origin",

          redirect: "error",

          signal: AbortSignal.timeout(60000),
        }
      );

      const result = await response
        .json()
        .catch(() => null);

      if (!response.ok) {
        if (
          response.status === 404 ||
          response.status === 409
        ) {
          setRetryBlocked(true);
        }

        if (response.status === 503) {
          router.refresh();
        }

        throw new Error(
          safeMessage(
            result?.error,
            "Unable to check payment status."
          )
        );
      }

      // ------------------------------------------------
      // Confirmed payment.
      // ------------------------------------------------

      if (
        response.status === 200 &&
        result?.verified === true &&
        CONFIRMED_STATUSES.includes(
          result.status
        )
      ) {
        handleConfirmedPayment();

        return;
      }

      // ------------------------------------------------
      // Payment has not been confirmed yet.
      //
      // A pending response does not authorize
      // another payment attempt.
      //
      // The retry endpoint must independently
      // verify whether retry is safe.
      // ------------------------------------------------

      if (
        result?.status === "pending" &&
        result?.verified !== true
      ) {
        setMessage(
          safeMessage(
            result.message,
            "Your payment has not been confirmed yet. If money was deducted, please do not pay again."
          )
        );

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

  // --------------------------------------------------
  // RETRY EXISTING PAYMENT
  //
  // Client-side availability is an additional
  // protection. The server-side retry API
  // remains the authoritative security boundary.
  // --------------------------------------------------

  async function retryPayment() {
    if (
      !retryAvailable ||
      retryBlocked ||
      !endpoints
    ) {
      return;
    }

    if (
      busy.current ||
      confirmedRef.current ||
      (isRazorpay && !razorpayReady)
    ) {
      return;
    }

    busy.current = true;

    setRetrying(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch(
        endpoints.retry,
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify({ token }),

          cache: "no-store",

          credentials: "same-origin",

          redirect: "error",

          signal: AbortSignal.timeout(60000),
        }
      );

      const result = await response
        .json()
        .catch(() => null);

      // ------------------------------------------------
      // Handle unavailable or unsafe retry.
      // ------------------------------------------------

      if (!response.ok) {
        if (
          response.status === 404 ||
          response.status === 409
        ) {
          setRetryBlocked(true);
        }

        if (response.status === 503) {
          router.refresh();
        }

        throw new Error(
          safeMessage(
            result?.error,
            "Unable to retry payment."
          )
        );
      }

      // ------------------------------------------------
      // Existing payment already confirmed.
      //
      // Razorpay returns status "paid".
      //
      // Stripe returns verified: true with
      // the current confirmed order status.
      // ------------------------------------------------

      const razorpayConfirmed =
        isRazorpay &&
        result?.status === "paid";

      const stripeConfirmed =
        isStripe &&
        result?.verified === true &&
        CONFIRMED_STATUSES.includes(
          result.status
        );

      if (
        response.status === 200 &&
        (
          razorpayConfirmed ||
          stripeConfirmed
        )
      ) {
        handleConfirmedPayment();

        release();

        return;
      }

      // ------------------------------------------------
      // Existing payment still being processed.
      //
      // Never open checkout in this state.
      // ------------------------------------------------

      if (
        result?.status === "pending" &&
        result?.verified !== true
      ) {
        setMessage(
          safeMessage(
            result.message,
            "An existing payment is being processed. Please do not pay again."
          )
        );

        release();

        return;
      }

      // ------------------------------------------------
      // STRIPE HOSTED CHECKOUT
      //
      // Resume only the existing session
      // authorized by the Stripe retry API.
      //
      // Never create a client-side session.
      // Never accept a customer-supplied URL.
      // ------------------------------------------------

      if (isStripe) {
        if (
          response.status !== 200 ||
          result?.provider !== "stripe" ||
          result?.status !== "open" ||
          result?.verified !== false ||
          !isStripeHostedCheckoutUrl(
            result?.checkoutUrl
          )
        ) {
          throw new Error(
            "Invalid Stripe payment retry response."
          );
        }

        setMessage(
          "Opening your existing secure payment session..."
        );

        // Keep the operation locked while
        // navigating away from the order page.

        window.location.assign(
          result.checkoutUrl
        );

        return;
      }

      // ------------------------------------------------
      // RAZORPAY CHECKOUT
      //
      // Preserve the existing Razorpay
      // checkout and verification workflow.
      // ------------------------------------------------

      if (
        !isRazorpay ||
        response.status !== 200 ||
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
            "Payment was unsuccessful. Check your payment status before making another attempt."
          );
        },

        onDismiss: () => {
          setError("");

          setMessage(
            "Payment window closed. Check your payment status before trying again."
          );

          release();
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

  // --------------------------------------------------
  // SHARED BUTTON STATE
  // --------------------------------------------------

  const disabled =
    loading ||
    retrying ||
    verifying ||
    confirmed;

  const checkoutReady =
    isStripe ||
    (
      isRazorpay &&
      razorpayReady
    );

  const canRetry =
    retryAvailable &&
    !retryBlocked;

  // --------------------------------------------------
  // CUSTOMER INTERFACE
  // --------------------------------------------------

  return (
    <>
      {/* Razorpay requires a checkout script.
          Stripe uses hosted checkout instead. */}

      {isRazorpay && canRetry && (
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
      )}

      <div className="mt-6 space-y-4 rounded-xl border border-gray-200 bg-gray-50 p-5">

        {/* Existing payment recovery */}

        <div>
          <h2 className="font-semibold text-gray-900">
            Already completed your payment?
          </h2>

          <p className="mt-2 text-sm text-gray-600">
            Check whether your payment has been
            confirmed. If money was deducted,
            do not make another payment until
            the existing payment has been checked.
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
            : confirmed
              ? "Payment confirmed"
              : "Check payment status"}
        </button>

        {/* Payment status messages */}

        {message && (
          <p
            role="status"
            className="rounded-lg bg-indigo-50 p-3 text-sm text-indigo-700"
          >
            {message}
          </p>
        )}

        {/* Payment error messages */}

        {error && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-3 text-sm text-red-600"
          >
            {error}
          </p>
        )}

        {/* Payment retry availability */}

        {!confirmed && (
          <>
            {canRetry ? (
              <div className="border-t border-gray-200 pt-4">

                <h2 className="font-semibold text-gray-900">
                  {isPayAfter
                    ? "Complete your payment"
                    : "Payment failed or cancelled?"}
                </h2>

                <p className="mt-2 text-sm text-gray-600">
                  {isPayAfter
                    ? "Continue to secure checkout to complete your outstanding resume payment."
                    : isStripe
                      ? "You can resume your existing payment session if it is still available. Expired sessions require assistance from our support team."
                      : "You can retry using your existing order."}
                  {" "}
                  If money was deducted,
                  check your payment status first.
                </p>

                <button
                  type="button"
                  onClick={retryPayment}
                  disabled={
                    disabled ||
                    !checkoutReady
                  }
                  className="mt-3 w-full rounded-lg border border-indigo-600 px-5 py-3 text-sm font-semibold text-indigo-600 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {verifying
                    ? "Verifying payment..."
                    : retrying
                      ? "Please wait..."
                      : isPayAfter
                        ? "Pay now"
                        : isStripe
                          ? "Resume payment"
                          : "Retry payment"}
                </button>

              </div>
            ) : (
              <div className="border-t border-gray-200 pt-4">

                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">

                  <h2 className="text-sm font-semibold text-amber-900">
                    {retryBlocked
                      ? "Payment retry requires assistance"
                      : "New payment attempts are currently unavailable"}
                  </h2>

                  <p className="mt-2 text-xs leading-relaxed text-amber-800">
                    You can still check and confirm
                    an existing payment. If your
                    payment was unsuccessful or
                    cancelled, please contact our
                    support team for assistance.
                  </p>

                </div>

              </div>
            )}
          </>
        )}

        {/* Razorpay checkout script failure */}

        {isRazorpay &&
          canRetry &&
          scriptFailed && (
            <p
              role="alert"
              className="text-sm text-red-600"
            >
              Payment checkout could not load.
              Please refresh the page. You can
              still check your existing payment
              status.
            </p>
          )}

        {/* Customer reassurance */}

        <p className="text-xs leading-relaxed text-gray-500">
          Checking payment status does not
          charge you again.

          {canRetry && !confirmed && (
            <>
              {" "}
              {isStripe
                ? "Resuming payment uses your existing checkout session."
                : "Payment retries reuse your existing order."}
            </>
          )}
        </p>

      </div>
    </>
  );
}
