
"use client";

import {
  useState,
  useRef,
  type FormEvent,
} from "react";

import { useRouter } from "next/navigation";

type BillingCountry = "IN" | "AE";

type Props = {
  requestId: string;
  status: string;
  customerId: string | null;
  customerName: string | null;
  phoneNumber: string | null;
  billingCountry: string | null;
  notes: string | null;
  contactedAt: string | null;
  reportSentAt: string | null;
};

type ApiResult = {
  ok?: boolean;
  error?: string;
  code?: string;
  message?: string;

  customer?: {
    id: string;
    name: string;
    phoneNumber: string;
    billingCountry: BillingCountry;
    existingCustomer: boolean;
  };

  request?: {
    id: string;
    status: string;
    reportSentAt?: string;
    alreadySent?: boolean;
  };
};

function formatDate(
  value: string | null
): string {
  if (!value) {
    return "Not recorded";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unavailable";
  }

  return (
    new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(date) + " UTC"
  );
}

function statusLabel(
  status: string
): string {
  switch (status) {
    case "requested":
      return "Awaiting contact";

    case "contacted":
      return "Contacted";

    case "report_sent":
      return "Report sent";

    case "converted":
      return "Converted";

    case "closed":
      return "Closed";

    default:
      return "Unknown status";
  }
}

function statusStyle(
  status: string
): string {
  switch (status) {
    case "requested":
      return "bg-amber-50 text-amber-700";

    case "contacted":
      return "bg-purple-50 text-purple-700";

    case "report_sent":
    case "converted":
      return "bg-green-50 text-green-700";

    default:
      return "bg-zinc-100 text-zinc-600";
  }
}

async function postAction(
  requestId: string,
  action: "customer" | "status",
  body: Record<string, unknown>
): Promise<{
  response: Response;
  result: ApiResult | null;
}> {
  const response = await fetch(
    `/api/admin/reports/${encodeURIComponent(
      requestId
    )}/${action}`,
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

  const result = await response
    .json()
    .catch(() => null);

  return {
    response,
    result,
  };
}

export default function AdminReportActions({
  requestId,
  status,
  customerId,
  customerName,
  phoneNumber,
  billingCountry,
  notes,
  contactedAt,
  reportSentAt,
}: Props) {
  const router = useRouter();

  const busy = useRef(false);

  const [name, setName] = useState(
    customerName ?? ""
  );

  const [phone, setPhone] = useState(
    phoneNumber ?? ""
  );

  const [country, setCountry] =
    useState<BillingCountry | "">(
      billingCountry === "IN" ||
      billingCountry === "AE"
        ? billingCountry
        : ""
    );

  const originalBillingCountry =
    billingCountry === "IN" ||
    billingCountry === "AE"
      ? billingCountry
      : null;

  const billingCountryChanged =
    originalBillingCountry !== null &&
    country !== "" &&
    country !== originalBillingCountry;

  const [executiveNotes, setExecutiveNotes] =
    useState(notes ?? "");

  const [confirmContact, setConfirmContact] =
    useState(false);

  const [
    confirmExistingCustomer,
    setConfirmExistingCustomer,
  ] = useState(false);

  const [
    existingCustomerRequired,
    setExistingCustomerRequired,
  ] = useState(false);

  const [
    confirmDelivery,
    setConfirmDelivery,
  ] = useState(false);

  const [saving, setSaving] =
    useState(false);

  const [delivering, setDelivering] =
    useState(false);

  const [refreshRequired, setRefreshRequired] =
    useState(false);

  const [error, setError] =
    useState("");

  const [message, setMessage] =
    useState("");

  const isBusy = saving || delivering;

  const hasCustomer = Boolean(customerId);

  const isClosed = status === "closed";

  const isConverted = status === "converted";

  const reportAlreadySent =
    status === "report_sent" ||
    status === "converted";

  const canEdit =
    !isClosed &&
    !isConverted &&
    [
      "requested",
      "contacted",
      "report_sent",
    ].includes(status);

  const canSave =
    canEdit &&
    !refreshRequired &&
    name.trim().length > 0 &&
    name.trim().length <= 100 &&
    phone.trim().startsWith("+") &&
    phone.trim().length <= 40 &&
    (country === "IN" ||
      country === "AE") &&
    executiveNotes.length <= 2000 &&
    confirmContact &&
    (
      !existingCustomerRequired ||
      confirmExistingCustomer
    );

  const canDeliver =
    !refreshRequired &&
    status === "contacted" &&
    hasCustomer &&
    Boolean(phoneNumber) &&
    Boolean(contactedAt);

  function resetIdentityConfirmation() {
    setExistingCustomerRequired(false);
    setConfirmExistingCustomer(false);
    setConfirmContact(false);
    setError("");
    setMessage("");
  }

  function handleFailure(
    err: unknown,
    fallback: string
  ) {
    const timedOut =
      err instanceof Error &&
      (
        err.name === "TimeoutError" ||
        err.name === "AbortError"
      );

    setError(
      timedOut
        ? "The request timed out. Refresh this page to check whether the update succeeded before trying again."
        : err instanceof Error
          ? err.message
          : fallback
    );

    // The server may have completed a request
    // even if the browser did not receive
    // its response.

    setRefreshRequired(true);

    router.refresh();
  }

  async function saveCustomer(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (
      busy.current ||
      !canSave
    ) {
      return;
    }

    if (billingCountryChanged) {
      const originalLabel =
        originalBillingCountry === "AE"
          ? "UAE (AED)"
          : "India (INR)";

      const newLabel =
        country === "AE"
          ? "UAE (AED)"
          : "India (INR)";

      const confirmed = window.confirm(
        "Confirm billing country change?\n\n" +
          "Original: " + originalLabel + "\n" +
          "New: " + newLabel + "\n\n" +
          "This changes the payment currency, " +
          "pricing and payment gateway.\n\n" +
          "Continue only if the customer has " +
          "confirmed this correction."
      );

      if (!confirmed) {
        return;
      }
    }

    busy.current = true;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const { response, result } =
        await postAction(
          requestId,
          "customer",
          {
            name: name.trim(),

            phoneNumber: phone.trim(),

            billingCountry: country,

            expectedBillingCountry:
              originalBillingCountry,

            confirmBillingCountryChange:
              billingCountryChanged,

            notes: executiveNotes.trim(),

            confirmContact: true,

            confirmExistingCustomer,
          }
        );

      if (
        result?.code === "BILLING_COUNTRY_STALE"
      ) {
        setError(
          result.error ??
            "Billing country changed. Refresh the page."
        );

        setRefreshRequired(true);
        router.refresh();
        return;
      }

      if (
        result?.code ===
        "EXISTING_CUSTOMER_CONFIRMATION_REQUIRED"
      ) {
        setExistingCustomerRequired(true);

        setConfirmExistingCustomer(false);

        setError(
          result.error ??
            "Confirm the existing customer before linking this report."
        );

        return;
      }

      if (
        !response.ok ||
        result?.ok !== true ||
        !result.customer ||
        !result.request ||
        result.request.id !== requestId
      ) {
        if (
          response.status >= 500 ||
          response.ok
        ) {
          handleFailure(
            new Error(
              result?.error ??
                "Unable to confirm the customer update."
            ),
            "Unable to save customer details."
          );

          return;
        }

        setError(
          result?.error ??
            (
              response.status === 401 ||
              response.status === 403
                ? "Admin authorization failed. Refresh the page and check your login."
                : "Unable to save customer details."
            )
        );

        return;
      }

      setName(result.customer.name);

      setPhone(
        result.customer.phoneNumber
      );

      setCountry(
        result.customer.billingCountry
      );

      setConfirmContact(false);

      setConfirmExistingCustomer(false);

      setExistingCustomerRequired(false);

      setMessage(
        result.customer.existingCustomer
          ? "Existing customer linked successfully."
          : "Customer details saved and WhatsApp contact recorded."
      );

      // Refresh server-rendered customer
      // details and timestamps.

      setRefreshRequired(true);

      router.refresh();
    } catch (err) {
      handleFailure(
        err,
        "Unable to save customer details."
      );
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  async function markReportSent() {
    if (
      busy.current ||
      !canDeliver ||
      !confirmDelivery
    ) {
      return;
    }

    const confirmed = window.confirm(
      "Confirm report delivery?\n\n" +
        "Only continue if you have already " +
        "sent the complete ATS PDF to the " +
        "correct customer through WhatsApp."
    );

    if (!confirmed) {
      return;
    }

    busy.current = true;

    setDelivering(true);
    setError("");
    setMessage("");

    try {
      const { response, result } =
        await postAction(
          requestId,
          "status",
          {
            action: "mark_report_sent",

            confirmDelivery: true,
          }
        );

      if (
        !response.ok ||
        result?.ok !== true ||
        result.request?.id !== requestId ||
        ![
          "report_sent",
          "converted",
        ].includes(
          result.request?.status ?? ""
        )
      ) {
        if (
          response.status >= 500 ||
          response.ok
        ) {
          handleFailure(
            new Error(
              result?.error ??
                "Unable to confirm report delivery."
            ),
            "Unable to update the report."
          );

          return;
        }

        setError(
          result?.error ??
            "Unable to update the report status."
        );

        return;
      }

      setConfirmDelivery(false);

      setMessage(
        result.request.alreadySent
          ? "Report delivery was already recorded."
          : "Report delivery recorded successfully."
      );

      setRefreshRequired(true);

      router.refresh();
    } catch (err) {
      handleFailure(
        err,
        "Unable to confirm report delivery."
      );
    } finally {
      busy.current = false;
      setDelivering(false);
    }
  }

  return (
    <section className="premium-card mt-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="section-label">
            CUSTOMER MANAGEMENT
          </p>

          <h2 className="mt-2 text-xl font-bold text-zinc-900">
            Customer and report actions
          </h2>
        </div>

        <span
          className={`rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyle(
            status
          )}`}
        >
          {statusLabel(status)}
        </span>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-zinc-500">
        Record customer information only after
        receiving their WhatsApp message.
        A redirect attempt does not confirm
        customer contact.
      </p>

      {canEdit ? (
        <form
          onSubmit={saveCustomer}
          autoComplete="off"
          className="mt-6 space-y-5"
        >
          <fieldset
            disabled={isBusy || refreshRequired}
            className="space-y-5"
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="report-customer-name"
                  className="block text-sm font-semibold text-zinc-700"
                >
                  Customer name *
                </label>

                <input
                  id="report-customer-name"
                  type="text"
                  required
                  maxLength={100}
                  value={name}
                  readOnly={
                    hasCustomer &&
                    Boolean(customerName)
                  }
                  onChange={(event) => {
                    setName(event.target.value);
                    resetIdentityConfirmation();
                  }}
                  placeholder="Enter customer name"
                  className="form-input mt-2 read-only:bg-zinc-50"
                />
              </div>

              <div>
                <label
                  htmlFor="report-customer-phone"
                  className="block text-sm font-semibold text-zinc-700"
                >
                  WhatsApp number *
                </label>

                <input
                  id="report-customer-phone"
                  type="tel"
                  required
                  maxLength={40}
                  value={phone}
                  readOnly={hasCustomer}
                  onChange={(event) => {
                    setPhone(event.target.value);
                    resetIdentityConfirmation();
                  }}
                  placeholder="+91 or +971..."
                  className="form-input mt-2 read-only:bg-zinc-50"
                />

                <p className="mt-2 text-xs text-zinc-500">
                  Include the international
                  country code.
                </p>
              </div>
            </div>

            {hasCustomer && (
              <p className="rounded-lg bg-zinc-50 p-3 text-xs leading-relaxed text-zinc-600">
                This report is linked to an
                existing customer. Established
                names and phone numbers cannot
                be overwritten here. Identity
                corrections require manual review.
              </p>
            )}

            <div>
              <label
                htmlFor="report-billing-country"
                className="block text-sm font-semibold text-zinc-700"
              >
                Billing country *
              </label>

              <select
                id="report-billing-country"
                required
                value={country}
                onChange={(event) => {
                  const value = event.target.value;

                  setCountry(
                    value === "IN" ||
                    value === "AE"
                      ? value
                      : ""
                  );
                }}
                className="form-input mt-2"
              >
                <option value="">
                  Select billing country
                </option>

                <option value="IN">
                  India (INR)
                </option>

                <option value="AE">
                  UAE (AED)
                </option>
              </select>

              <p className="mt-2 text-xs text-zinc-500">
                Billing country is independent
                of the customer's phone number
                and target job market.
              </p>

              {originalBillingCountry && (
                <p className="mt-2 text-xs text-zinc-600">
                  Recorded billing country:{" "}
                  {originalBillingCountry === "AE"
                    ? "UAE (AED)"
                    : "India (INR)"}
                </p>
              )}

              {billingCountryChanged && (
                <div
                  role="alert"
                  className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
                >
                  You are changing the recorded billing
                  country. This affects pricing, currency
                  and the payment gateway. Confirm the
                  correction with the customer before saving.
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="report-executive-notes"
                className="block text-sm font-semibold text-zinc-700"
              >
                Executive notes
              </label>

              <textarea
                id="report-executive-notes"
                rows={4}
                maxLength={2000}
                value={executiveNotes}
                onChange={(event) =>
                  setExecutiveNotes(
                    event.target.value
                  )
                }
                placeholder="Customer requirements and follow-up notes..."
                className="form-input mt-2 resize-y"
              />

              <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-zinc-500">
                <span>
                  Internal notes only. Do not
                  include passwords, payment
                  details or unnecessary
                  sensitive information.
                </span>

                <span>
                  {executiveNotes.length}/2000
                </span>
              </div>
            </div>

            <label className="flex items-start gap-3 rounded-xl border border-zinc-200 p-4">
              <input
                type="checkbox"
                checked={confirmContact}
                onChange={(event) =>
                  setConfirmContact(
                    event.target.checked
                  )
                }
                className="mt-1 h-4 w-4 shrink-0 accent-primary"
              />

              <span className="text-sm leading-relaxed text-zinc-700">
                I confirm that I have received
                this customer's WhatsApp
                message and that the recorded
                customer details are correct.
              </span>
            </label>

            {existingCustomerRequired && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <h3 className="text-sm font-bold text-amber-900">
                  Existing customer found
                </h3>

                <p className="mt-2 text-sm leading-relaxed text-amber-800">
                  This WhatsApp number already
                  belongs to a customer record.
                  Verify that this is the same
                  customer before linking the
                  report.
                </p>

                <label className="mt-4 flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={
                      confirmExistingCustomer
                    }
                    onChange={(event) =>
                      setConfirmExistingCustomer(
                        event.target.checked
                      )
                    }
                    className="mt-1 h-4 w-4 shrink-0 accent-primary"
                  />

                  <span className="text-sm text-amber-900">
                    I confirm that this report
                    belongs to the existing
                    customer.
                  </span>
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={
                isBusy || !canSave
              }
              className="btn-primary w-full sm:w-auto disabled:cursor-not-allowed"
            >
              {saving
                ? "Saving customer..."
                : existingCustomerRequired
                  ? "Confirm & Link Customer"
                  : hasCustomer
                    ? "Save Customer Details"
                    : "Save Customer & Confirm Contact"}
            </button>
          </fieldset>
        </form>
      ) : (
        <div className="mt-5 rounded-xl bg-zinc-50 p-4">
          <p className="text-sm text-zinc-600">
            {isClosed
              ? "This report request is closed."
              : isConverted
                ? "This report has been converted to a paid service."
                : "Customer actions are unavailable for this status."}
          </p>
        </div>
      )}

      <div className="mt-8 border-t border-zinc-200 pt-6">
        <h3 className="text-lg font-bold text-zinc-900">
          Report delivery
        </h3>

        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl bg-zinc-50 p-4">
            <dt className="text-xs text-zinc-500">
              Contact confirmed at
            </dt>

            <dd className="mt-2 text-sm font-semibold text-zinc-800">
              {formatDate(contactedAt)}
            </dd>
          </div>

          <div className="rounded-xl bg-zinc-50 p-4">
            <dt className="text-xs text-zinc-500">
              Report sent at
            </dt>

            <dd className="mt-2 text-sm font-semibold text-zinc-800">
              {formatDate(reportSentAt)}
            </dd>
          </div>
        </dl>

        {reportAlreadySent && reportSentAt ? (
          <div className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4">
            <p className="font-semibold text-green-800">
              Report delivery recorded
            </p>

            <p className="mt-2 text-sm leading-relaxed text-green-700">
              An executive has confirmed
              sending this report through
              WhatsApp. The original delivery
              timestamp is preserved.
            </p>
          </div>
        ) : reportAlreadySent ? (
          <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            The delivery timestamp is missing.
            Manual review is required.
          </div>
        ) : canDeliver ? (
          <div className="mt-5 space-y-4">
            <p className="text-sm leading-relaxed text-zinc-600">
              Download the complete PDF using
              the button at the top of this
              page. Verify the customer and
              send the report manually through
              WhatsApp before recording delivery.
            </p>

            <label className="flex items-start gap-3 rounded-xl border border-zinc-200 p-4">
              <input
                type="checkbox"
                checked={confirmDelivery}
                disabled={isBusy}
                onChange={(event) =>
                  setConfirmDelivery(
                    event.target.checked
                  )
                }
                className="mt-1 h-4 w-4 shrink-0 accent-primary"
              />

              <span className="text-sm leading-relaxed text-zinc-700">
                I confirm that I have sent
                the complete ATS PDF to the
                correct customer through
                WhatsApp.
              </span>
            </label>

            <button
              type="button"
              onClick={markReportSent}
              disabled={
                isBusy ||
                !canDeliver ||
                !confirmDelivery
              }
              className="btn-primary w-full sm:w-auto disabled:cursor-not-allowed"
            >
              {delivering
                ? "Recording delivery..."
                : "Mark Report as Sent"}
            </button>
          </div>
        ) : (
          <div className="mt-5 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
            <p className="text-sm text-zinc-600">
              {isClosed
                ? "Delivery actions are unavailable for closed requests."
                : refreshRequired
                  ? "Refresh the page to load the latest customer and delivery information."
                  : "Save the customer details and confirm WhatsApp contact before recording report delivery."}
            </p>
          </div>
        )}
      </div>

      {message && (
        <div
          role="status"
          className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800"
        >
          {message}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {refreshRequired && (
        <button
          type="button"
          disabled={isBusy}
          onClick={() =>
            window.location.reload()
          }
          className="btn-secondary mt-4"
        >
          Refresh latest details
        </button>
      )}
    </section>
  );
}
