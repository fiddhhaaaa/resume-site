"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

const FIELD_CLASS =
  "w-full rounded-lg border border-zinc-200 bg-white px-4 py-3 text-sm outline-none focus:border-primary";

function today(country: "IN" | "AE") {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone:
      country === "IN"
        ? "Asia/Kolkata"
        : "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export default function AdminAddPaidCustomer() {
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] =
    useState("");

  const [country, setCountry] =
    useState<"IN" | "AE">("IN");

  const [providerRef, setProviderRef] =
    useState("");

  const [paidAt, setPaidAt] =
    useState(today("IN"));

  const [delivered, setDelivered] =
    useState(false);

  const [confirmVerified, setConfirmVerified] =
    useState(false);

  function resetForm() {
    setName("");
    setEmail("");
    setPhoneNumber("");
    setCountry("IN");
    setProviderRef("");
    setPaidAt(today("IN"));
    setDelivered(false);
    setConfirmVerified(false);
    setError("");
  }

  async function submit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (busy || !confirmVerified) return;

    setBusy(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(
        "/api/admin/customers/manual",
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name,
            email,
            phoneNumber,
            country,
            providerRef,
            paidAt,
            delivered,
            confirmVerified,
          }),
        }
      );

      const data = await response
        .json()
        .catch(() => null);

      if (!response.ok || data?.ok !== true) {
        throw new Error(
          data?.error ||
            "Unable to save customer."
        );
      }

      resetForm();
      setOpen(false);

      setSuccess(
        "Paid customer added successfully."
      );

      router.refresh();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to save customer."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setOpen(!open);
          setSuccess("");
          setError("");
        }}
        className="rounded-lg bg-zinc-900 px-4 py-3 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
      >
        {open
          ? "Close customer form"
          : "+ Add paid customer"}
      </button>

      {success && (
        <div
          role="status"
          className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700"
        >
          {success}
        </div>
      )}

      {open && (
        <form
          onSubmit={submit}
          className="space-y-5 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm"
        >
          <div>
            <h2 className="text-lg font-semibold text-zinc-900">
              Add paid customer
            </h2>

            <p className="mt-1 text-sm text-zinc-500">
              Record a verified external pay-after
              payment.
            </p>
          </div>

          <fieldset
            disabled={busy}
            className="space-y-5 disabled:opacity-60"
          >
            <div className="grid gap-4 md:grid-cols-2">
              <label className="space-y-2 text-sm font-medium">
                <span>Customer name</span>

                <input
                  required
                  maxLength={100}
                  value={name}
                  onChange={(event) =>
                    setName(event.target.value)
                  }
                  placeholder="Full name"
                  className={FIELD_CLASS}
                />
              </label>

              <label className="space-y-2 text-sm font-medium">
                <span>Email address</span>

                <input
                  required
                  type="email"
                  maxLength={254}
                  value={email}
                  onChange={(event) =>
                    setEmail(event.target.value)
                  }
                  placeholder="customer@example.com"
                  className={FIELD_CLASS}
                />
              </label>

              <label className="space-y-2 text-sm font-medium">
                <span>WhatsApp number</span>

                <input
                  required
                  type="tel"
                  maxLength={25}
                  value={phoneNumber}
                  onChange={(event) =>
                    setPhoneNumber(
                      event.target.value
                    )
                  }
                  placeholder="+91 or +971"
                  className={FIELD_CLASS}
                />
              </label>

              <label className="space-y-2 text-sm font-medium">
                <span>Billing country</span>

                <select
                  value={country}
                  onChange={(event) => {
                    const next =
                      event.target.value === "AE"
                        ? "AE"
                        : "IN";

                    setCountry(next);
                    setProviderRef("");
                    setPaidAt(today(next));
                    setConfirmVerified(false);
                  }}
                  className={FIELD_CLASS}
                >
                  <option value="IN">
                    India
                  </option>

                  <option value="AE">
                    United Arab Emirates
                  </option>
                </select>
              </label>
            </div>

            <div className="rounded-xl border border-purple-100 bg-purple-50 p-5">
              <p className="text-xs font-medium text-purple-700">
                Pay-after service amount
              </p>

              <p className="mt-2 text-3xl font-bold text-zinc-900">
                {country === "IN"
                  ? "₹700.00"
                  : "AED 30.00"}
              </p>

              <p className="mt-1 text-sm text-zinc-600">
                {country === "IN"
                  ? "Razorpay"
                  : "Stripe"}
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <label className="space-y-2 text-sm font-medium">
                <span>Payment reference</span>

                <input
                  required
                  maxLength={260}
                  value={providerRef}
                  onChange={(event) => {
                    setProviderRef(
                      event.target.value
                    );
                    setConfirmVerified(false);
                  }}
                  placeholder={
                    country === "IN"
                      ? "pay_..."
                      : "pi_..."
                  }
                  className={FIELD_CLASS}
                />

                <span className="block text-xs font-normal text-zinc-500">
                  Copy the successful payment ID
                  from your live gateway dashboard.
                </span>
              </label>

              <label className="space-y-2 text-sm font-medium">
                <span>Payment date</span>

                <input
                  required
                  type="date"
                  min="2000-01-01"
                  max={today(country)}
                  value={paidAt}
                  onChange={(event) => {
                    setPaidAt(event.target.value);
                    setConfirmVerified(false);
                  }}
                  className={FIELD_CLASS}
                />
              </label>

              <label className="space-y-2 text-sm font-medium">
                <span>Delivery status</span>

                <select
                  value={
                    delivered
                      ? "delivered"
                      : "pending"
                  }
                  onChange={(event) =>
                    setDelivered(
                      event.target.value ===
                        "delivered"
                    )
                  }
                  className={FIELD_CLASS}
                >
                  <option value="pending">
                    Not delivered
                  </option>

                  <option value="delivered">
                    Delivered
                  </option>
                </select>
              </label>
            </div>

            <label className="flex items-start gap-3 rounded-lg border border-zinc-200 p-4 text-sm text-zinc-700">
              <input
                required
                type="checkbox"
                checked={confirmVerified}
                onChange={(event) =>
                  setConfirmVerified(
                    event.target.checked
                  )
                }
                className="mt-1"
              />

              <span>
                I have verified the successful live
                payment, customer identity, currency
                and full service amount in the
                payment gateway dashboard.
              </span>
            </label>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={
                  busy || !confirmVerified
                }
                className="rounded-lg bg-zinc-900 px-5 py-3 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
              >
                {busy
                  ? "Saving customer..."
                  : "Save paid customer"}
              </button>

              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setOpen(false);
                }}
                className="rounded-lg border border-zinc-200 px-5 py-3 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
              >
                Cancel
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </div>
  );
}