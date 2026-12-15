"use client";

import { useRef, useState } from "react";

type Props = {
  orderId: string;
  orderStatus: string;
  phoneNumber: string | null;
  paymentConfirmed: boolean;
  deliveryEligible: boolean;
  deliveredAt: string | null;
};

export default function AdminWhatsAppDelivery(
  props: Props
) {
  const busy = useRef(false);

  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshRequired, setRefreshRequired] = useState(false);
  const [delivered, setDelivered] = useState(
    Boolean(props.deliveredAt)
  );

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const validPhone =
    typeof props.phoneNumber === "string" &&
    /^\+[1-9][0-9]{7,14}$/.test(props.phoneNumber);

  const eligible =
    props.deliveryEligible &&
    props.paymentConfirmed &&
    validPhone &&
    !delivered &&
    ["paid", "in_progress"].includes(
      props.orderStatus
    );

  async function recordDelivery() {
    if (
      busy.current ||
      refreshRequired ||
      !eligible ||
      !confirmed
    ) {
      return;
    }

    const accepted = window.confirm(
      "Confirm final WhatsApp delivery?\n\n" +
      "Only continue if the completed resume has already " +
      "been sent to the correct customer.\n\n" +
      "This action records delivery permanently."
    );

    if (!accepted) return;

    busy.current = true;
    setLoading(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/admin/orders/${encodeURIComponent(
          props.orderId
        )}/whatsapp-delivery`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          signal: AbortSignal.timeout(30000),
        }
      );

      const result = await response.json().catch(() => null);

      if (
        !response.ok ||
        result?.ok !== true ||
        result?.status !== "delivered" ||
        typeof result?.deliveredAt !== "string" ||
        !Number.isFinite(
          new Date(result.deliveredAt).getTime()
        )
      ) {
        setError(
          typeof result?.error === "string"
            ? result.error
            : "Unable to confirm delivery. Refresh the order."
        );

        setRefreshRequired(true);
        return;
      }

      setDelivered(true);
      setConfirmed(false);
      setRefreshRequired(true);

      setMessage(
        "Final WhatsApp delivery successfully recorded."
      );
    } catch {
      setError(
        "Unable to confirm the delivery update. " +
        "Refresh before trying again."
      );

      setRefreshRequired(true);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  const whatsappUrl = validPhone
    ? `https://wa.me/${props.phoneNumber!.slice(1)}`
    : "";

  return (
    <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-5 sm:p-6">
      <p className="section-label">
        FINAL DELIVERY
      </p>

      <h2 className="mt-2 text-xl font-bold text-zinc-900">
        WhatsApp resume delivery
      </h2>

      {delivered ? (
        <div className="mt-4 rounded-lg border border-green-200 bg-green-50 p-4">
          <p className="font-semibold text-green-800">
            Resume delivered through WhatsApp
          </p>

          <p className="mt-2 text-sm text-green-700">
            Final delivery has been recorded.
            Existing deliveries cannot be overwritten.
          </p>

          {props.deliveredAt && (
            <p className="mt-2 text-xs text-green-700">
              Recorded at:{" "}
              {new Date(
                props.deliveredAt
              ).toLocaleString("en-GB", {
                timeZone: "UTC",
              })}{" "}
              UTC
            </p>
          )}
        </div>
      ) : !props.paymentConfirmed ? (
        <p className="mt-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
          Final resume delivery is locked until
          payment is confirmed.
        </p>
      ) : !eligible ? (
        <p className="mt-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
          This order is not eligible for WhatsApp delivery.
          Review its payment, customer and service information.
        </p>
      ) : (
        <div className="mt-5 space-y-5">
          <div className="rounded-lg bg-green-50 p-4">
            <p className="font-semibold text-green-800">
              Payment confirmed
            </p>

            <p className="mt-2 text-sm text-green-700">
              You may now send the completed resume
              to the verified customer.
            </p>
          </div>

          <div className="rounded-lg border border-zinc-200 p-4">
            <p className="text-xs font-medium text-zinc-500">
              Customer WhatsApp number
            </p>

            <p className="mt-1 font-semibold text-zinc-900">
              {props.phoneNumber}
            </p>

            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700"
              >
                Open customer WhatsApp
              </a>
            )}
          </div>

          <div className="rounded-lg bg-zinc-50 p-4">
            <h3 className="text-sm font-semibold text-zinc-800">
              Delivery instructions
            </h3>

            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-zinc-600">
              <li>
                Open the verified customer's WhatsApp chat.
              </li>

              <li>
                Attach the correct completed resume files.
              </li>

              <li>
                Send the files and verify that they were sent.
              </li>

              <li>
                Return here and record final delivery.
              </li>
            </ol>
          </div>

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
              I confirm that I have already sent the correct
              completed resume files to this customer
              through WhatsApp.
            </span>
          </label>

          <button
            type="button"
            onClick={recordDelivery}
            disabled={
              loading ||
              refreshRequired ||
              !confirmed
            }
            className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading
              ? "Recording delivery..."
              : "Confirm final WhatsApp delivery"}
          </button>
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
          Refresh delivery status
        </button>
      )}

      <p className="mt-4 text-xs text-zinc-500">
        This action records delivery only.
        It does not automatically send WhatsApp messages,
        upload resume files or modify payment information.
      </p>
    </section>
  );
}