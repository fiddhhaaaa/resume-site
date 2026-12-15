"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import Script from "next/script";

import type { CountryCode } from "@/config/prices";

import {
  openRazorpayCheckout,
  isRazorpayReady,
  type RazorpayCheckoutData,
} from "@/lib/payments/razorpay-client";

import Turnstile from "@/components/Turnstile";

// --------------------------------------------------
// TYPES
// --------------------------------------------------

type Props = {
  country: CountryCode;
  priceText: string;
};

// --------------------------------------------------
// VALIDATION
// --------------------------------------------------

const EMAIL_RE =
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const PRIVATE_ORDER_PATH_RE =
  /^\/order\/[A-Za-z0-9_-]{20,64}$/;

// --------------------------------------------------
// PRIVATE ORDER URL VALIDATION
// --------------------------------------------------

function validateOrderUrl(
  value: unknown
): string {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > 2048
  ) {
    throw new Error(
      "Invalid order recovery address."
    );
  }

  const url = new URL(
    value,
    window.location.origin
  );

  if (
    url.origin !== window.location.origin ||
    !PRIVATE_ORDER_PATH_RE.test(url.pathname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "Invalid order recovery address."
    );
  }

  return url.toString();
}

// --------------------------------------------------
// STRIPE HOSTED CHECKOUT URL VALIDATION
// --------------------------------------------------

function validateStripeCheckoutUrl(
  value: unknown
): string {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > 8192
  ) {
    throw new Error(
      "Invalid Stripe checkout address."
    );
  }

  const url = new URL(value);

  if (
    url.protocol !== "https:" ||
    url.hostname !== "checkout.stripe.com" ||
    url.port ||
    url.username ||
    url.password ||
    !(
      url.pathname.startsWith("/c/pay/") ||
      url.pathname.startsWith("/g/pay/")
    )
  ) {
    throw new Error(
      "Invalid Stripe checkout address."
    );
  }

  return url.toString();
}

// --------------------------------------------------
// ORDER FORM
// --------------------------------------------------

export default function OrderForm({
  country,
  priceText,
}: Props) {
  const isIndia = country === "IN";
  const isUAE = country === "AE";

  const available = isIndia || isUAE;

  const requiresRazorpay = isIndia;

  const [name, setName] = useState("");

  const [phoneNumber, setPhoneNumber] =
    useState(
      isUAE ? "+971" : "+91"
    );

  const [email, setEmail] = useState("");

  const [agreed, setAgreed] =
    useState(false);

  const [loading, setLoading] =
    useState(false);

  const [verifying, setVerifying] =
    useState(false);

  const [error, setError] =
    useState("");

  const [razorpayReady, setRazorpayReady] =
    useState(false);

  const [scriptFailed, setScriptFailed] =
    useState(false);

  const [orderUrl, setOrderUrl] =
    useState("");

  const [token, setToken] =
    useState<string | null>(null);

  const [resetKey, setResetKey] =
    useState(0);

  const submitting = useRef(false);

  const needsCheck = Boolean(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  );

  const paymentReady =
    !requiresRazorpay ||
    razorpayReady;

  const paymentScriptFailed =
    requiresRazorpay &&
    scriptFailed;

  const locked =
    loading ||
    verifying ||
    Boolean(orderUrl);

  const inputClass =
    "mt-2 w-full rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-zinc-50";

  // --------------------------------------------------
  // FORM STATE MANAGEMENT
  // --------------------------------------------------

  function releaseForm() {
    submitting.current = false;
    setLoading(false);
    setVerifying(false);
  }

  function resetSecurityCheck() {
    setToken(null);

    setResetKey(
      (previous) => previous + 1
    );
  }

  // --------------------------------------------------
  // CHECKOUT SUBMISSION
  // --------------------------------------------------

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (submitting.current) {
      return;
    }

    // Never create another order after
    // receiving a valid private order URL.

    if (orderUrl) {
      window.location.assign(orderUrl);
      return;
    }

    setError("");

    if (!available) {
      setError(
        "Online checkout is not available for this billing country."
      );

      return;
    }

    // --------------------------------------------------
    // CUSTOMER NAME
    // --------------------------------------------------

    const customerName = name
      .normalize("NFC")
      .trim()
      .replace(/\s+/g, " ");

    if (
      !customerName ||
      customerName.length > 100 ||
      /[\u0000-\u001F\u007F-\u009F]/.test(name)
    ) {
      setError(
        "Please enter your full name."
      );

      return;
    }

    // --------------------------------------------------
    // WHATSAPP NUMBER
    // --------------------------------------------------

    const customerPhone =
      phoneNumber.trim();

    if (
      !/^\+[0-9 ()-]+$/.test(
        customerPhone
      ) ||
      customerPhone.length > 40
    ) {
      setError(
        "Please enter your WhatsApp number with its international country code."
      );

      return;
    }

    // --------------------------------------------------
    // OPTIONAL EMAIL
    // --------------------------------------------------

    const customerEmail = email
      .trim()
      .toLowerCase();

    if (
      customerEmail &&
      (
        customerEmail.length > 254 ||
        !EMAIL_RE.test(customerEmail) ||
        /[\u0000-\u001F\u007F-\u009F]/.test(
          customerEmail
        ) ||
        customerEmail.endsWith(
          "@deleted.invalid"
        )
      )
    ) {
      setError(
        "Please enter a valid email address or leave it empty."
      );

      return;
    }

    // --------------------------------------------------
    // TERMS AND SECURITY VERIFICATION
    // --------------------------------------------------

    if (!agreed) {
      setError(
        "Please accept the terms before continuing."
      );

      return;
    }

    if (needsCheck && !token) {
      setError(
        "Please complete the security verification."
      );

      return;
    }

    // Only India requires the Razorpay
    // browser checkout library.

    if (
      requiresRazorpay &&
      !isRazorpayReady()
    ) {
      setError(
        "The payment service is not ready. Please refresh the page."
      );

      return;
    }

    submitting.current = true;

    setLoading(true);

    let recoveryUrl = "";

    try {
      // --------------------------------------------------
      // CREATE CHECKOUT
      //
      // The server independently selects
      // the provider, currency and amount.
      // --------------------------------------------------

      const response = await fetch(
        "/api/checkout",
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            name: customerName,
            phoneNumber: customerPhone,
            email: customerEmail,
            country,
            paymentOption: "prepaid",
            agreed,
            turnstileToken: token ?? "",
          }),

          cache: "no-store",

          signal:
            AbortSignal.timeout(60000),
        }
      );

      const parsed: unknown =
        await response.json();

      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed)
      ) {
        throw new Error(
          "Invalid checkout response."
        );
      }

      const data =
        parsed as Record<string, unknown>;

      if (!response.ok) {
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : "Unable to start checkout."
        );
      }

      // --------------------------------------------------
      // VALIDATE PRIVATE ORDER ADDRESS
      // --------------------------------------------------

      recoveryUrl =
        validateOrderUrl(data.url);

      setOrderUrl(recoveryUrl);

      // --------------------------------------------------
      // VALIDATE COUNTRY AND PROVIDER
      //
      // Never redirect UAE customers
      // to Razorpay or India customers
      // to Stripe.
      // --------------------------------------------------

      if (
        (isIndia &&
          data.provider !== "razorpay" &&
          data.provider !== "dev") ||
        (isUAE &&
          data.provider !== "stripe")
      ) {
        throw new Error(
          "Unexpected payment provider."
        );
      }

      // --------------------------------------------------
      // LOCAL DEVELOPMENT CHECKOUT
      // --------------------------------------------------

      if (data.provider === "dev") {
        window.location.assign(
          recoveryUrl
        );

        return;
      }

      // --------------------------------------------------
      // STRIPE CHECKOUT — UAE
      // --------------------------------------------------

      if (data.provider === "stripe") {
        const checkoutUrl =
          validateStripeCheckoutUrl(
            data.checkoutUrl
          );

        // Redirect only to the validated
        // Stripe-hosted checkout page.
        //
        // A redirect does not confirm payment.

        window.location.assign(
          checkoutUrl
        );

        return;
      }

      // --------------------------------------------------
      // RAZORPAY CHECKOUT — INDIA
      // --------------------------------------------------

      if (
        data.provider !== "razorpay"
      ) {
        throw new Error(
          "Unsupported payment provider."
        );
      }

      if (
        typeof data.keyId !== "string" ||
        typeof data.orderId !== "string" ||
        typeof data.amount !== "number" ||
        !Number.isSafeInteger(data.amount) ||
        data.amount <= 0 ||
        data.currency !== "INR" ||
        typeof data.name !== "string" ||
        (
          data.email !== null &&
          typeof data.email !== "string"
        ) ||
        (
          data.phoneNumber !== null &&
          typeof data.phoneNumber !== "string"
        )
      ) {
        throw new Error(
          "Invalid Razorpay checkout response."
        );
      }

      const razorpayData: RazorpayCheckoutData = {
        provider: "razorpay",
        keyId: data.keyId,
        orderId: data.orderId,
        amount: data.amount,
        currency: data.currency,
        name: data.name,
        email: data.email,
        phoneNumber: data.phoneNumber,
        url: recoveryUrl,
      };

      openRazorpayCheckout(
        razorpayData,
        {
          onVerifying: () => {
            setVerifying(true);
            setError("");
          },

          onFailure: () => {
            setError(
              "Payment was not completed. You can retry inside the payment window."
            );
          },

          onDismiss: () => {
            window.location.assign(
              recoveryUrl
            );
          },
        }
      );
    } catch (caught) {
      // If a local order already exists,
      // direct the customer to that order
      // instead of creating another one.

      if (recoveryUrl) {
        setError(
          "Your order has been created. Open your private order page to check your payment status."
        );
      } else {
        setError(
          caught instanceof Error
            ? caught.message
            : "Unable to start checkout. Please try again."
        );
      }

      releaseForm();
    } finally {
      resetSecurityCheck();
    }
  }

  // --------------------------------------------------
  // UNSUPPORTED BILLING COUNTRY
  // --------------------------------------------------

  if (!available) {
    return (
      <section className="premium-card p-6">
        <h2 className="text-xl font-bold text-zinc-900">
          Online checkout unavailable
        </h2>

        <p className="mt-3 text-sm leading-relaxed text-zinc-600">
          Online payment is currently
          unavailable for this billing country.
          Contact our team for assistance
          with your resume requirements.
        </p>

        <a
          href="/contact"
          className="btn-primary mt-5 inline-flex"
        >
          Contact our team
        </a>

        <a
          href="/pricing"
          className="mt-4 block text-sm font-medium text-primary"
        >
          Back to pricing
        </a>
      </section>
    );
  }

  // --------------------------------------------------
  // CUSTOMER ORDER FORM
  // --------------------------------------------------

  return (
    <>
      {requiresRazorpay && (
        <Script
          src="https://checkout.razorpay.com/v1/checkout.js"
          strategy="afterInteractive"
          onReady={() => {
            setRazorpayReady(
              isRazorpayReady()
            );

            setScriptFailed(false);
          }}
          onError={() => {
            setRazorpayReady(false);
            setScriptFailed(true);
          }}
        />
      )}

      <form
        onSubmit={handleSubmit}
        className="premium-card space-y-5 p-5 sm:p-7"
      >
        {/* SERVICE AND PRICE */}

        <section className="rounded-xl border border-indigo-100 bg-indigo-50 p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-indigo-900">
                Prepaid resume service
              </p>

              <p className="mt-1 text-xs text-indigo-700">
                {isUAE
                  ? "UAE · AED"
                  : "India · INR"}
              </p>
            </div>

            <p className="text-2xl font-extrabold text-indigo-900">
              {priceText}
            </p>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-indigo-800">
            Our executive will contact you
            through WhatsApp after your
            payment is confirmed.
          </p>
        </section>

        {/* CUSTOMER NAME */}

        <div>
          <label
            htmlFor="customer-name"
            className="text-sm font-semibold text-zinc-800"
          >
            Full name *
          </label>

          <input
            id="customer-name"
            name="name"
            type="text"
            autoComplete="name"
            placeholder="Enter your full name"
            value={name}
            onChange={(event) =>
              setName(event.target.value)
            }
            maxLength={100}
            disabled={locked}
            required
            className={inputClass}
          />
        </div>

        {/* WHATSAPP NUMBER */}

        <div>
          <label
            htmlFor="customer-phone"
            className="text-sm font-semibold text-zinc-800"
          >
            WhatsApp number *
          </label>

          <input
            id="customer-phone"
            name="phoneNumber"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder={
              isUAE
                ? "+971 50 123 4567"
                : "+91 98765 43210"
            }
            value={phoneNumber}
            onChange={(event) =>
              setPhoneNumber(
                event.target.value
              )
            }
            maxLength={40}
            disabled={locked}
            aria-describedby="phone-help"
            required
            className={inputClass}
          />

          <p
            id="phone-help"
            className="mt-2 text-xs leading-relaxed text-zinc-500"
          >
            Include your international
            country code, such as +91 for
            India or +971 for UAE. Make sure
            this number can receive WhatsApp
            messages.
          </p>
        </div>

        {/* OPTIONAL EMAIL */}

        <div>
          <label
            htmlFor="customer-email"
            className="text-sm font-semibold text-zinc-800"
          >
            Email address{" "}
            <span className="font-normal text-zinc-500">
              (optional)
            </span>
          </label>

          <input
            id="customer-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="Enter your email address"
            value={email}
            onChange={(event) =>
              setEmail(event.target.value)
            }
            maxLength={254}
            disabled={locked}
            className={inputClass}
          />

          <p className="mt-2 text-xs leading-relaxed text-zinc-500">
            Email is optional. Our primary
            communication channel for this
            service is WhatsApp.
          </p>
        </div>

        {/* SERVICE WORKFLOW */}

        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
          <h3 className="text-sm font-semibold text-zinc-900">
            What happens after payment?
          </h3>

          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-zinc-600">
            <li>
              Receive your order reference.
            </li>

            <li>
              Our executive contacts you
              through WhatsApp.
            </li>

            <li>
              Share your resume and job
              requirements with our team.
            </li>

            <li>
              Receive your completed resume
              through WhatsApp.
            </li>
          </ol>
        </div>

        {/* TERMS ACCEPTANCE */}

        <div className="flex items-start gap-3">
          <input
            id="customer-agreement"
            type="checkbox"
            checked={agreed}
            onChange={(event) =>
              setAgreed(
                event.target.checked
              )
            }
            disabled={locked}
            required
            className="mt-1 h-4 w-4 shrink-0 accent-indigo-600"
          />

          <label
            htmlFor="customer-agreement"
            className="text-xs leading-relaxed text-zinc-600"
          >
            I agree to the{" "}
            <a
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-primary underline"
            >
              Terms and Conditions
            </a>{" "}
            and applicable refund
            conditions. I understand that
            Posting Global will contact me
            through WhatsApp regarding
            this order.
          </label>
        </div>

        {/* PRIVACY POLICY */}

        <p className="text-xs leading-relaxed text-zinc-500">
          Your information will be handled
          according to our{" "}
          <a
            href="/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-primary underline"
          >
            Privacy Policy
          </a>
          .
        </p>

        {/* SECURITY VERIFICATION */}

        {needsCheck && !orderUrl && (
          <Turnstile
            resetKey={resetKey}
            onToken={setToken}
          />
        )}

        {/* PAYMENT SCRIPT ERROR */}

        {paymentScriptFailed && !orderUrl && (
          <div
            role="alert"
            className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
          >
            Unable to load the payment
            service. Please refresh this
            page and try again.
          </div>
        )}

        {/* GENERAL ERROR */}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm leading-relaxed text-red-700"
          >
            {error}
          </div>
        )}

        {/* PAYMENT VERIFICATION */}

        {verifying && (
          <div
            role="status"
            className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800"
          >
            Verifying your payment.
            Please do not close this page
            or make another payment.
          </div>
        )}

        {/* CHECKOUT BUTTON OR RECOVERY LINK */}

        {orderUrl ? (
          <div className="space-y-3">
            <a
              href={orderUrl}
              className="btn-primary flex w-full justify-center"
            >
              Open my order
            </a>

            <p className="text-xs leading-relaxed text-zinc-500">
              Save your private order link
              to check your payment status.
              Do not share this link with
              other people.
            </p>
          </div>
        ) : (
          <button
            type="submit"
            disabled={
              loading ||
              verifying ||
              !agreed ||
              !paymentReady ||
              paymentScriptFailed ||
              (needsCheck && !token)
            }
            className="btn-primary w-full disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading
              ? "Preparing payment..."
              : !paymentReady
                ? "Loading payment service..."
                : `Proceed to payment — ${priceText}`}
          </button>
        )}

        {/* PAYMENT PROVIDER INFORMATION */}

        <p className="text-center text-xs leading-relaxed text-zinc-500">
          Secure payment through{" "}
          {isUAE ? "Stripe" : "Razorpay"}.
          Payment card details are not
          collected by this form.
        </p>
      </form>
    </>
  );
}