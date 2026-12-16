"use client";

import { useRef, useState, type FormEvent } from "react";

type Props = {
  requestId: string;
  status: string;
  customerId: string | null;
  name: string | null;
  phoneNumber: string | null;
  email: string | null;
  notes: string | null;
  termsAccepted: boolean;
  contactConfirmed: boolean;
  hasOrder: boolean;
  checkoutStatus: string;
  reportLinked: boolean;
};

const EDITABLE_STATUSES = [
  "requested",
  "contacted",
  "in_progress",
  "resume_ready",
];

export default function AdminServiceRequestActions(
  props: Props
) {
  const busy = useRef(false);

  const [name, setName] = useState(props.name ?? "");
  const [phone, setPhone] = useState(props.phoneNumber ?? "");
  const [email, setEmail] = useState(props.email ?? "");
  const [notes, setNotes] = useState(props.notes ?? "");

  const [confirmContact, setConfirmContact] = useState(false);
  const [confirmTerms, setConfirmTerms] = useState(false);
  const [confirmExisting, setConfirmExisting] = useState(false);
  const [existingRequired, setExistingRequired] = useState(false);
  const [confirmAction, setConfirmAction] = useState(false);

  const [saving, setSaving] = useState(false);
  const [refreshRequired, setRefreshRequired] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const canEdit =
    EDITABLE_STATUSES.includes(props.status) &&
    !props.hasOrder &&
    props.checkoutStatus === "not_started" &&
    !props.reportLinked;

  const disabled = saving || refreshRequired;

  const canSave =
    canEdit &&
    name.trim().length > 0 &&
    phone.trim().startsWith("+") &&
    confirmContact &&
    (!existingRequired || confirmExisting);

  const canStart =
    canEdit &&
    props.status === "contacted" &&
    Boolean(props.customerId) &&
    Boolean(props.name) &&
    Boolean(props.phoneNumber) &&
    props.contactConfirmed &&
    props.termsAccepted;

  const canMarkReady =
    canEdit &&
    props.status === "in_progress" &&
    Boolean(props.customerId) &&
    props.termsAccepted;

  function resetConfirmation() {
    setConfirmContact(false);
    setConfirmTerms(false);
    setConfirmExisting(false);
    setExistingRequired(false);
  }

  async function submit(
    body: Record<string, unknown>
  ) {
    if (busy.current || refreshRequired) return;

    busy.current = true;
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/admin/service-requests/${encodeURIComponent(
          props.requestId
        )}`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          cache: "no-store",
          signal: AbortSignal.timeout(30000),
        }
      );

      const result = await response.json().catch(() => null);

      if (
        result?.code ===
        "EXISTING_CUSTOMER_CONFIRMATION_REQUIRED"
      ) {
        setExistingRequired(true);
        setConfirmExisting(false);
        setError(
          "An existing customer was found. Verify their identity before linking."
        );
        return;
      }

      if (
        !response.ok ||
        result?.ok !== true ||
        result?.requestId !== props.requestId
      ) {
        setError(
          typeof result?.error === "string"
            ? result.error
            : "Unable to confirm the update."
        );

        if (
          response.status >= 500 ||
          response.status === 409 ||
          response.ok
        ) {
          setRefreshRequired(true);
        }

        return;
      }

      setMessage("Service request updated successfully.");
      setRefreshRequired(true);
      setConfirmAction(false);
      resetConfirmation();
    } catch {
      setError(
        "Unable to confirm the update. Refresh before trying again."
      );
      setRefreshRequired(true);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  async function saveCustomer(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!canSave || disabled) return;

    await submit({
      action: "save_customer",
      name: name.trim(),
      phoneNumber: phone.trim(),
      email: email.trim(),
      notes: notes.trim(),
      confirmContact: true,
      confirmTerms,
      confirmExistingCustomer: confirmExisting,
    });
  }

  async function changeStatus(
    action:
      | "start_work"
      | "mark_resume_ready"
      | "cancel_request"
  ) {
    if (!confirmAction || disabled || !canEdit) return;

    if (action === "start_work" && !canStart) return;

    if (action === "mark_resume_ready" && !canMarkReady) {
      return;
    }

    const messages = {
      start_work: "Confirm that resume preparation has started?",
      mark_resume_ready: "Confirm that the resume is ready?",
      cancel_request: "Cancel this service request? This cannot be undone here.",
    };

    if (!window.confirm(messages[action])) return;

    await submit({
      action,
      confirmed: true,
    });
  }

  return (
    <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-5 sm:p-6">
      <p className="section-label">
        CUSTOMER MANAGEMENT
      </p>

      <h2 className="mt-2 text-xl font-bold text-zinc-900">
        Customer and executive actions
      </h2>

      <p className="mt-2 text-sm text-zinc-500">
        Record customer details only after receiving
        their actual WhatsApp message.
      </p>

      {canEdit ? (
        <form
          onSubmit={saveCustomer}
          autoComplete="off"
          className="mt-6"
        >
          <fieldset
            disabled={disabled}
            className="space-y-5"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-zinc-700">
                Customer name *
                <input
                  required
                  maxLength={100}
                  value={name}
                  readOnly={Boolean(props.name)}
                  onChange={(event) => {
                    setName(event.target.value);
                    resetConfirmation();
                  }}
                  className="form-input mt-2 read-only:bg-zinc-50"
                />
              </label>

              <label className="block text-sm font-medium text-zinc-700">
                WhatsApp number *
                <input
                  type="tel"
                  required
                  maxLength={40}
                  value={phone}
                  readOnly={Boolean(props.phoneNumber)}
                  placeholder="+91 or +971..."
                  onChange={(event) => {
                    setPhone(event.target.value);
                    resetConfirmation();
                  }}
                  className="form-input mt-2 read-only:bg-zinc-50"
                />
              </label>
            </div>

            <label className="block text-sm font-medium text-zinc-700">
              Email (optional)
              <input
                type="email"
                maxLength={254}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  resetConfirmation();
                }}
                className="form-input mt-2"
              />
            </label>

            <label className="block text-sm font-medium text-zinc-700">
              Executive notes
              <textarea
                rows={4}
                maxLength={2000}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                className="form-input mt-2 resize-y"
                placeholder="Customer requirements and follow-up notes..."
              />
            </label>

            <p className="text-xs text-zinc-500">
              {notes.length}/2000 characters.
              Do not include passwords or payment card details.
            </p>

            <label className="flex items-start gap-3 rounded-lg border border-zinc-200 p-4">
              <input
                type="checkbox"
                checked={confirmContact}
                onChange={(event) =>
                  setConfirmContact(event.target.checked)
                }
                className="mt-1 accent-primary"
              />

              <span className="text-sm text-zinc-700">
                I confirm that I received this customer&apos;s
                WhatsApp message and verified their details.
              </span>
            </label>

            {props.termsAccepted ? (
              <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700">
                Customer terms acceptance is already recorded.
              </p>
            ) : (
              <label className="flex items-start gap-3 rounded-lg border border-zinc-200 p-4">
                <input
                  type="checkbox"
                  checked={confirmTerms}
                  onChange={(event) =>
                    setConfirmTerms(event.target.checked)
                  }
                  className="mt-1 accent-primary"
                />

                <span className="text-sm text-zinc-700">
                  I confirm that the customer explicitly accepted
                  the service terms, billing amount and pay-after
                  arrangement.
                </span>
              </label>
            )}

            {existingRequired && (
              <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
                <input
                  type="checkbox"
                  checked={confirmExisting}
                  onChange={(event) =>
                    setConfirmExisting(event.target.checked)
                  }
                  className="mt-1 accent-primary"
                />

                <span className="text-sm text-amber-900">
                  I verified that this request belongs to
                  the existing customer.
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={!canSave || disabled}
              className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save customer details"}
            </button>
          </fieldset>
        </form>
      ) : (
        <p className="mt-5 rounded-lg bg-zinc-50 p-4 text-sm text-zinc-600">
          {props.reportLinked
            ? "Report-linked customer management requires the linking workflow."
            : "Customer editing is unavailable at this stage."}
        </p>
      )}

      {canEdit && (
        <div className="mt-8 space-y-4 border-t border-zinc-200 pt-6">
          <h3 className="font-bold text-zinc-900">
            Executive status management
          </h3>

          {props.status === "resume_ready" && (
            <p className="rounded-lg bg-indigo-50 p-4 text-sm text-indigo-700">
              Resume preparation is complete.
              Review the payment link section below.
              Final resume delivery must wait until payment
              is confirmed.
            </p>
          )}

          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={confirmAction}
              disabled={disabled}
              onChange={(event) =>
                setConfirmAction(event.target.checked)
              }
              className="mt-1 accent-primary"
            />

            <span className="text-sm text-zinc-700">
              I confirm that the selected status change
              reflects the actual service progress.
            </span>
          </label>

          <div className="flex flex-wrap gap-3">
            {canStart && (
              <button
                type="button"
                disabled={disabled || !confirmAction}
                onClick={() => changeStatus("start_work")}
                className="btn-primary disabled:opacity-50"
              >
                Start resume preparation
              </button>
            )}

            {canMarkReady && (
              <button
                type="button"
                disabled={disabled || !confirmAction}
                onClick={() => changeStatus("mark_resume_ready")}
                className="btn-primary disabled:opacity-50"
              >
                Mark resume ready
              </button>
            )}

            <button
              type="button"
              disabled={disabled || !confirmAction}
              onClick={() => changeStatus("cancel_request")}
              className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-50"
            >
              Cancel request
            </button>
          </div>
        </div>
      )}

      {message && (
        <p
          role="status"
          className="mt-5 rounded-lg bg-green-50 p-4 text-sm text-green-800"
        >
          {message}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-800"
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
          Refresh latest details
        </button>
      )}
    </section>
  );
}