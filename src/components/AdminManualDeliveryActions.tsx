"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { PaidCustomer } from "@/lib/admin/paid-customers";

const FIELD =
  "w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-primary";

export default function AdminManualDeliveryActions({
  customer,
}: {
  customer: PaidCustomer;
}) {
  const router = useRouter();

  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [name, setName] = useState(customer.name);
  const [email, setEmail] = useState(customer.email ?? "");
  const [phoneNumber, setPhoneNumber] = useState(
    customer.phone_number ?? ""
  );

  const [delivered, setDelivered] = useState(
    customer.delivered_at !== null
  );

  function openEditor() {
    setName(customer.name);
    setEmail(customer.email ?? "");
    setPhoneNumber(customer.phone_number ?? "");
    setDelivered(customer.delivered_at !== null);
    setError("");
    setEditing(true);
  }

  async function request(
    method: "PATCH" | "DELETE",
    body: Record<string, unknown>
  ) {
    setBusy(true);
    setError("");

    try {
      const response = await fetch(
        "/api/admin/customers/manual",
        {
          method,
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        }
      );

      const data = await response
        .json()
        .catch(() => null);

      if (!response.ok || data?.ok !== true) {
        throw new Error(
          data?.error || "Unable to update customer."
        );
      }

      setEditing(false);
      router.refresh();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to update customer."
      );
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) return;

    await request("PATCH", {
      id: customer.id,
      name,
      email,
      phoneNumber,
      delivered,
    });
  }

  async function remove() {
    if (busy) return;

    const confirmed = window.confirm(
      `Delete the manual customer record for ${customer.name}? This will not refund or cancel the actual payment.`
    );

    if (!confirmed) return;

    await request("DELETE", {
      id: customer.id,
    });
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={openEditor}
          className="rounded-lg border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
        >
          Edit
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={remove}
          className="rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
        >
          {busy && !editing ? "Deleting..." : "Delete"}
        </button>
      </div>

      {!editing && error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby={`edit-${customer.id}`}
            onSubmit={save}
            className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2
              id={`edit-${customer.id}`}
              className="text-xl font-semibold"
            >
              Edit customer
            </h2>

            <fieldset disabled={busy} className="space-y-4">
              <label className="block space-y-1">
                <span className="text-sm font-medium">
                  Customer name
                </span>

                <input
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={FIELD}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-sm font-medium">
                  Email address
                </span>

                <input
                  required
                  type="email"
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={FIELD}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-sm font-medium">
                  WhatsApp number
                </span>

                <input
                  required
                  type="tel"
                  maxLength={25}
                  value={phoneNumber}
                  onChange={(e) =>
                    setPhoneNumber(e.target.value)
                  }
                  className={FIELD}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-sm font-medium">
                  Delivery status
                </span>

                <select
                  value={delivered ? "yes" : "no"}
                  onChange={(e) =>
                    setDelivered(e.target.value === "yes")
                  }
                  className={FIELD}
                >
                  <option value="no">Not delivered</option>
                  <option value="yes">Delivered</option>
                </select>
              </label>

              <div className="rounded-lg bg-zinc-50 p-4 text-sm text-zinc-600">
                <p>Payment reference:</p>
                <p className="break-all font-medium">
                  {customer.provider_ref}
                </p>

                <p className="mt-2">
                  {customer.currency}{" "}
                  {(customer.amount / 100).toFixed(2)}
                </p>

                <p className="mt-2 text-xs">
                  Original payment information cannot be edited.
                </p>
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-lg bg-red-50 p-3 text-sm text-red-600"
                >
                  {error}
                </p>
              )}

              <div className="flex gap-3">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-zinc-900 px-4 py-3 text-sm font-medium text-white disabled:opacity-50"
                >
                  {busy ? "Saving..." : "Save changes"}
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setEditing(false);
                    setError("");
                  }}
                  className="rounded-lg border border-zinc-200 px-4 py-3 text-sm"
                >
                  Cancel
                </button>
              </div>
            </fieldset>
          </form>
        </div>
      )}
    </div>
  );
}