"use client";

import { useState, useRef } from "react";
import type { FormEvent } from "react";
import Script from "next/script";

import type { CountryCode } from "@/config/prices";

import {
  openRazorpayCheckout,
  isRazorpayReady,
  type RazorpayCheckoutData,
} from "@/lib/payments/razorpay-client";

import Turnstile from "./Turnstile";

type CheckoutResponse =
  | {
      provider: "dev";
      url: string;
    }
  | RazorpayCheckoutData;

export default function OrderForm({
  country,
  priceText,
}: {
  country: CountryCode;
  priceText: string;
}) {
  const [name, setName] =
    useState("");

  const [email, setEmail] =
    useState("");

  const [agreed, setAgreed] =
    useState(false);

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const [razorpayReady, setRazorpayReady] =
    useState(false);

  const [scriptFailed, setScriptFailed] =
    useState(false);

  const [verifying, setVerifying] =
    useState(false);

  const [orderUrl, setOrderUrl] =
    useState<string | null>(null);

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

  async function submit(
    e: FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    if (submitting.current) {
      return;
    }

    if (orderUrl) {
      window.location.assign(orderUrl);

      return;
    }

    if (
      country === "IN" &&
      !isRazorpayReady()
    ) {
      setError(
        "Payment checkout is not ready. Please refresh and try again."
      );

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

          cache: "no-store",

          signal: AbortSignal.timeout(60000),
        }
      );

      const result = await res
        .json()
        .catch(() => null);

      if (!res.ok) {
        throw new Error(
          result?.error ??
            "Something went wrong."
        );
      }

      if (
        !result ||
        typeof result.url !== "string"
      ) {
        throw new Error(
          "Invalid checkout response."
        );
      }

      const data =
        result as CheckoutResponse;

      const destination = new URL(
        data.url,
        window.location.origin
      );

      if (
        destination.origin !==
          window.location.origin ||
        !/^\/order\/[A-Za-z0-9_-]{20,64}$/.test(
          destination.pathname
        )
      ) {
        throw new Error(
          "Invalid order redirect."
        );
      }

      if (data.provider === "dev") {
        window.location.assign(
          destination.toString()
        );

        return;
      }

      if (data.provider !== "razorpay") {
        throw new Error(
          "Unsupported payment provider."
        );
      }

      const existingOrderUrl =
        destination.toString();

      setOrderUrl(existingOrderUrl);

      openRazorpayCheckout(data, {
        onVerifying: () => {
          setVerifying(true);
          setError("");
        },

        onFailure: () => {
          setError(
            "Payment was unsuccessful. You can retry inside the payment window."
          );
        },

        onDismiss: () => {
          window.location.assign(
            existingOrderUrl
          );
        },
      });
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
            disabled={
              loading || Boolean(orderUrl)
            }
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
            disabled={
              loading || Boolean(orderUrl)
            }
            onChange={(e) =>
              setEmail(e.target.value)
            }
            className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
          />

          <p className="mt-1 text-xs text-gray-500">
            Your receipt and your private order
            link are sent here after payment
            confirmation.
          </p>
        </div>

        <label className="flex items-start gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            required
            checked={agreed}
            disabled={
              loading || Boolean(orderUrl)
            }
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

        {!orderUrl && (
          <Turnstile
            onToken={setToken}
            resetKey={resetKey}
          />
        )}

        {scriptFailed && (
          <p
            role="alert"
            className="text-sm text-red-600"
          >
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

        {orderUrl ? (
          <div className="space-y-3">
            <a
              href={orderUrl}
              className="block w-full rounded-lg bg-indigo-600 px-6 py-3 text-center font-semibold text-white"
            >
              View existing order
            </a>

            <p className="text-xs text-gray-500">
              Save your private order link.
              You can use it to check your
              payment status or retry payment.
            </p>
          </div>
        ) : (
          <button
            type="submit"
            disabled={
              loading ||
              (needsCheck && !token) ||
              (
                country === "IN" &&
                !razorpayReady
              )
            }
            className="w-full rounded-lg bg-indigo-600 px-6 py-3 font-semibold text-white disabled:opacity-50"
          >
            {loading
              ? "Please wait..."
              : "Pay " + priceText}
          </button>
        )}
      </form>
    </>
  );
}