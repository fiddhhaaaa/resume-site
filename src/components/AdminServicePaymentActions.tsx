"use client";

import { useRef, useState } from "react";

type Props = {
  publicReference: string;
  status: string;
  checkoutStatus: string;
  country: string;
  currency: string;
  amount: number;
  phoneNumber: string | null;
  customerConfirmed: boolean;
  termsAccepted: boolean;
  hasOrder: boolean;
  orderStatus: string | null;
  paymentConfirmed: boolean;
  paymentReviewRequired: boolean;
  checkoutAvailable: boolean;
};

export default function AdminServicePaymentActions(
  props: Props
) {
  const busy = useRef(false);

  const [loading, setLoading] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [paymentUrl, setPaymentUrl] = useState("");
  const [refreshRequired, setRefreshRequired] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const validPhone =
    typeof props.phoneNumber === "string" &&
    /^\+[1-9][0-9]{7,14}$/.test(props.phoneNumber);

  const validAmount =
    Number.isSafeInteger(props.amount) &&
    props.amount > 0 &&
    (
      (props.country === "IN" && props.currency === "INR") ||
      (props.country === "AE" && props.currency === "AED")
    );

  const price = validAmount
    ? new Intl.NumberFormat(
        props.country === "IN" ? "en-IN" : "en-AE",
        {
          style: "currency",
          currency: props.currency,
        }
      ).format(props.amount / 100)
    : "Invalid amount";

  const canCreate =
    props.status === "resume_ready" &&
    props.checkoutStatus === "not_started" &&
    !props.hasOrder;

  const canReuse =
    props.status === "awaiting_payment" &&
    props.checkoutStatus === "created" &&
    props.hasOrder &&
    props.orderStatus === "pending";

  const needsReview =
    props.paymentReviewRequired ||
    props.checkoutStatus === "creating" ||
    props.checkoutStatus === "review_required";

  const eligible =
    props.checkoutAvailable &&
    !props.paymentConfirmed &&
    !needsReview &&
    props.customerConfirmed &&
    props.termsAccepted &&
    validPhone &&
    validAmount &&
    (canCreate || canReuse);

  async function generatePaymentLink() {
    if (
      busy.current ||
      refreshRequired ||
      !eligible ||
      !confirmed
    ) {
      return;
    }

    const accepted = window.confirm(
      canReuse
        ? `Retrieve the existing payment link for ${price}?`
        : `Create a payment request for ${price}?\n\n` +
          "Confirm that the resume is ready and the customer " +
          "has agreed to this amount."
    );

    if (!accepted) return;

    busy.current = true;
    setLoading(true);
    setError("");
    setMessage("");
    setPaymentUrl("");

    try {
      const response = await fetch(
        "/api/admin/service-requests/payment-link",
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            publicReference: props.publicReference,
          }),
          cache: "no-store",
          signal: AbortSignal.timeout(60000),
        }
      );

      const result = await response.json().catch(() => null);

      if (
        !response.ok ||
        result?.ok !== true
      ) {
        setError(
          typeof result?.error === "string"
            ? result.error
            : "Unable to confirm payment-link creation."
        );

        setRefreshRequired(true);
        return;
      }

      if (
        result.publicReference !== props.publicReference ||
        result.country !== props.country ||
        result.currency !== props.currency ||
        result.amount !== props.amount ||
        typeof result.reused !== "boolean" ||
        typeof result.paymentUrl !== "string" ||
        response.status !== (result.reused ? 200 : 201)
      ) {
        throw new Error("Unexpected payment-link response.");
      }

      const url = new URL(result.paymentUrl);

      if (
        url.origin !== window.location.origin ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        !/^\/order\/[A-Za-z0-9_-]{20,64}$/.test(url.pathname)
      ) {
        throw new Error("Invalid private payment link.");
      }

      setPaymentUrl(url.toString());

      setMessage(
        result.reused
          ? "Existing payment link retrieved."
          : "Payment link created successfully."
      );

      setRefreshRequired(true);
      setConfirmed(false);
    } catch {
      setError(
        "Unable to confirm checkout creation. Refresh and " +
        "review the existing checkout state before trying again."
      );

      setRefreshRequired(true);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  function paymentMessage() {
    return [
      "Hi! Your resume is ready.",
      "",
      `Service amount: ${price}`,
      `Request reference: ${props.publicReference}`,
      "",
      "Please complete your payment using this secure link:",
      paymentUrl,
      "",
      "Your completed resume will be delivered after payment confirmation.",
      "",
      "Thank you,",
      "Posting Global",
    ].join("\n");
  }

  async function copyText(
    value: string,
    successMessage: string
  ) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(successMessage);
      setError("");
    } catch {
      setError(
        "Clipboard access is unavailable. Copy the link manually."
      );
    }
  }

  const canSharePaymentLink =
    Boolean(paymentUrl) &&
    eligible &&
    !props.paymentConfirmed &&
    !props.paymentReviewRequired;

  const whatsappUrl =
    canSharePaymentLink && validPhone
      ? `https://wa.me/${props.phoneNumber!.slice(1)}?text=${encodeURIComponent(
          paymentMessage()
        )}`
      : "";

  return (
    <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-5 sm:p-6">
      <p className="section-label">
        PAYMENT MANAGEMENT
      </p>

      <h2 className="mt-2 text-xl font-bold text-zinc-900">
        Customer payment link
      </h2>

      <div className="mt-4 rounded-lg bg-zinc-50 p-4">
        <p className="text-xs font-medium text-zinc-500">
          Agreed service amount
        </p>

        <p className="mt-1 text-2xl font-bold text-zinc-900">
          {price}
        </p>
      </div>

      {props.paymentReviewRequired ? (
        <p
          role="alert"
          className="mt-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-800"
        >
          The existing payment or service record requires
          administrative review. Do not request another
          payment or share another payment link.
        </p>
      ) : props.paymentConfirmed ? (
        <p className="mt-4 rounded-lg bg-green-50 p-4 text-sm text-green-800">
          Payment has been recorded.
          Do not request another payment.
        </p>
      ) : needsReview ? (
        <p
          role="alert"
          className="mt-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-800"
        >
          An existing checkout attempt requires review.
          Do not create another payment order.
        </p>
      ) : !props.checkoutAvailable ? (
        <p className="mt-4 rounded-lg bg-zinc-100 p-4 text-sm text-zinc-600">
          Pay-after checkout is currently disabled.
        </p>
      ) : !eligible ? (
        <p className="mt-4 text-sm text-zinc-600">
          Complete customer verification, terms acceptance
          and resume preparation before generating a payment link.
        </p>
      ) : (
        <div className="mt-5 space-y-4">
          <label className="flex items-start gap-3 rounded-lg border border-zinc-200 p-4">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={loading || refreshRequired}
              onChange={(event) =>
                setConfirmed(event.target.checked)
              }
              className="mt-1 accent-primary"
            />

            <span className="text-sm text-zinc-700">
              I confirm that the resume is ready,
              the customer details are correct and
              the customer agreed to pay {price}.
            </span>
          </label>

          <button
            type="button"
            disabled={
              loading ||
              refreshRequired ||
              !confirmed
            }
            onClick={generatePaymentLink}
            className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading
              ? "Preparing payment link..."
              : canReuse
                ? "Retrieve existing payment link"
                : "Generate payment link"}
          </button>
        </div>
      )}

      {canSharePaymentLink && (
        <div className="mt-5 space-y-4 rounded-xl border border-zinc-200 p-4">
          <label className="block text-sm font-semibold text-zinc-700">
            Private customer payment link

            <input
              readOnly
              value={paymentUrl}
              onFocus={(event) =>
                event.currentTarget.select()
              }
              className="form-input mt-2 font-mono text-xs"
            />
          </label>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() =>
                copyText(
                  paymentUrl,
                  "Payment link copied."
                )
              }
              className="btn-secondary"
            >
              Copy payment link
            </button>

            <button
              type="button"
              onClick={() =>
                copyText(
                  paymentMessage(),
                  "Payment message copied."
                )
              }
              className="btn-secondary"
            >
              Copy WhatsApp message
            </button>

            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700"
              >
                Share through WhatsApp
              </a>
            )}
          </div>

          <p className="text-xs text-zinc-500">
            Share this private link only with the verified
            customer. Opening WhatsApp does not confirm
            message delivery or payment.
          </p>
        </div>
      )}

      {message && (
        <p
          role="status"
          className="mt-4 rounded-lg bg-green-50 p-4 text-sm text-green-800"
        >
          {message}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-lg bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
        </p>
      )}

      {refreshRequired && (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="btn-secondary mt-4"
        >
          Refresh payment status
        </button>
      )}

      <p className="mt-4 text-xs text-zinc-500">
        Generating or sharing a payment link does not mark
        an order as paid. Payment confirmation is performed
        by the verified payment gateway workflow.
      </p>
    </section>
  );
}