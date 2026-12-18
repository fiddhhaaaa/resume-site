"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  orderId: string;
  name: string;
  phoneNumber: string | null;
};

export default function AdminContactActions({
  orderId,
  name,
  phoneNumber,
}: Props) {
  const router = useRouter();

  const [busy, setBusy] = useState(false);
  const [contacted, setContacted] =
    useState(false);

  const [error, setError] = useState("");

  const validPhone =
    phoneNumber !== null &&
    /^[+][1-9][0-9]{7,14}$/.test(
      phoneNumber
    );

  const message =
    `Hi ${name}, thank you for choosing Posting Global. ` +
    `We have received your payment for our resume writing service. ` +
    `Our team is ready to assist you with your resume preparation.`;

  const whatsappUrl =
    validPhone && phoneNumber
      ? `https://wa.me/${phoneNumber.slice(1)}?text=${encodeURIComponent(message)}`
      : null;

  async function markContacted() {
    if (busy || contacted || !validPhone) {
      return;
    }

    if (
      !window.confirm(
        "Confirm that you have contacted this customer?"
      )
    ) {
      return;
    }

    setBusy(true);
    setError("");

    try {
      const response = await fetch(
        `/api/admin/orders/${orderId}/contact`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
        }
      );

      if (response.status === 401) {
        window.location.replace("/admin/login");
        return;
      }

      const result = await response
        .json()
        .catch(() => null);

      if (!response.ok || !result?.ok) {
        setError(
          result?.error ||
            "Unable to record contact."
        );
        return;
      }

      setContacted(true);
      router.refresh();
    } catch {
      setError("Connection failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (contacted) {
    return (
      <span className="text-sm font-medium text-green-700">
        Contact recorded
      </span>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {whatsappUrl ? (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-700"
          >
            WhatsApp
          </a>
        ) : (
          <span className="text-sm text-amber-700">
            WhatsApp number unavailable
          </span>
        )}

        <button
          type="button"
          onClick={markContacted}
          disabled={busy || !validPhone}
          className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
        >
          {busy
            ? "Saving..."
            : "Mark contacted"}
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="text-sm text-red-600"
        >
          {error}
        </p>
      )}
    </div>
  );
}