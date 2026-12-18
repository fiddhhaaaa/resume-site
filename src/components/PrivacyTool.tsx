"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import type {
  PrivacyIdentifier,
  PrivacyIdentifierType,
  PrivacyPreview,
  PrivacyPreviewRecord,
  PrivacyRecordType,
  PrivacySelection,
  PrivacyDeletionResult,
} from "@/lib/privacy-types";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const EMAIL_RE =
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const REQUEST_TIMEOUT = 60000;

const RECORD_LABELS: Record<
  PrivacyRecordType,
  string
> = {
  lead: "Customer lead",
  order: "Order",
  report: "ATS report",
  report_request: "Report request",
  service_request: "Service request",
  manual_paid_customer: "Manual paid customer",
};

const SELECTION_FIELDS: Record<
  PrivacyRecordType,
  keyof PrivacySelection
> = {
  lead: "leads",
  order: "orders",
  report: "reports",
  report_request: "reportRequests",
  service_request: "serviceRequests",
  manual_paid_customer: "manualPaidCustomers",
};

type Props = {
  deletionEnabled: boolean;
};

type ActiveReview = {
  identifier: PrivacyIdentifier;
  preview: PrivacyPreview;
};

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

function emptySelection(): PrivacySelection {
  return {
    leads: [],
    orders: [],
    reports: [],
    reportRequests: [],
    serviceRequests: [],
    manualPaidCustomers: [],
  };
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "Unavailable";
  }

  return date.toLocaleString();
}

function isCount(value: unknown): boolean {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

function recordKey(
  type: PrivacyRecordType,
  id: string
): string {
  return `${type}:${id}`;
}

function isObject(
  value: unknown
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

// --------------------------------------------------
// RESPONSE VALIDATION
// --------------------------------------------------

function isPreview(
  value: unknown
): value is PrivacyPreview {
  if (!isObject(value)) {
    return false;
  }

  if (
    !Array.isArray(value.records) ||
    value.records.length > 200 ||
    !isObject(value.counts) ||
    !Array.isArray(value.warnings) ||
    !value.warnings.every(
      (warning) => typeof warning === "string"
    ) ||
    typeof value.reviewToken !== "string" ||
    value.reviewToken.length === 0 ||
    value.reviewToken.length > 2048 ||
    typeof value.expiresAt !== "string" ||
    !Number.isFinite(
      Date.parse(value.expiresAt)
    )
  ) {
    return false;
  }

  const countFields = [
    "leads",
    "orders",
    "reports",
    "reportRequests",
    "serviceRequests",
    "manualPaidCustomers",
    "cacheEntries",
    "sharedCacheEntries",
  ];

  for (const field of countFields) {
    if (!isCount(value.counts[field])) {
      return false;
    }
  }

  const seen = new Set<string>();

  for (const record of value.records) {
    if (!isObject(record)) {
      return false;
    }

    if (
      typeof record.id !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
        record.id
      ) ||
      typeof record.type !== "string" ||
      !Object.prototype.hasOwnProperty.call(
        RECORD_LABELS,
        record.type
      ) ||
      typeof record.reference !== "string" ||
      typeof record.createdAt !== "string" ||
      !Array.isArray(record.warnings) ||
      !record.warnings.every(
        (warning) => typeof warning === "string"
      ) ||
      !Array.isArray(record.relatedRecords)
    ) {
      return false;
    }

    for (const field of [
      "name",
      "email",
      "phoneNumber",
      "status",
    ]) {
      if (
        record[field] !== null &&
        typeof record[field] !== "string"
      ) {
        return false;
      }
    }

    if (
      record.matchType !== "direct" &&
      record.matchType !== "linked"
    ) {
      return false;
    }

    const expectedAction =
      (record.type === "order" ||
       record.type === "manual_paid_customer")
        ? "anonymize"
        : "delete";

    if (record.action !== expectedAction) {
      return false;
    }

    const key =
      `${record.type}:${record.id}`;

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);

    for (const related of record.relatedRecords) {
      if (
        !isObject(related) ||
        typeof related.id !== "string" ||
        typeof related.type !== "string" ||
        !Object.prototype.hasOwnProperty.call(
          RECORD_LABELS,
          related.type
        )
      ) {
        return false;
      }
    }
  }

  return true;
}

function isDeletionResult(
  value: unknown
): value is PrivacyDeletionResult {
  if (!isObject(value)) {
    return false;
  }

  return [
    "leads",
    "orders",
    "reports",
    "reportRequests",
    "serviceRequests",
    "manualPaidCustomers",
    "cacheEntries",
  ].every(
    (field) => isCount(value[field])
  );
}

// --------------------------------------------------
// SECURE API REQUEST
// --------------------------------------------------

async function postJson(
  url: string,
  body: unknown
): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    method: "POST",

    credentials: "same-origin",

    cache: "no-store",

    signal: AbortSignal.timeout(
      REQUEST_TIMEOUT
    ),

    headers: {
      "Content-Type": "application/json",
    },

    body: JSON.stringify(body),
  });

  if (response.status === 401) {
    throw new Error(
      "Authentication required. Refresh the page and sign in again."
    );
  }

  if (response.status === 403) {
    throw new Error(
      "Request forbidden. Check the administrator configuration."
    );
  }

  if (response.status === 429) {
    throw new Error(
      "Too many requests. Please try again later."
    );
  }

  const contentType =
    response.headers.get(
      "content-type"
    ) ?? "";

  if (
    !contentType.includes(
      "application/json"
    )
  ) {
    throw new Error(
      "Unexpected server response."
    );
  }

  const data: unknown =
    await response.json().catch(
      () => null
    );

  if (!isObject(data)) {
    throw new Error(
      "Invalid server response."
    );
  }

  if (
    !response.ok ||
    data.ok !== true
  ) {
    throw new Error(
      typeof data.error === "string"
        ? data.error
        : "Unable to complete the request."
    );
  }

  return data;
}

// --------------------------------------------------
// MAIN COMPONENT
// --------------------------------------------------

export default function PrivacyTool({
  deletionEnabled,
}: Props) {
  const [type, setType] =
    useState<PrivacyIdentifierType>(
      "email"
    );

  const [value, setValue] =
    useState("");

  const [review, setReview] =
    useState<ActiveReview | null>(
      null
    );

  const [selection, setSelection] =
    useState<PrivacySelection>(
      emptySelection
    );

  const [confirmed, setConfirmed] =
    useState(false);

  const [loading, setLoading] =
    useState<
      "preview" | "delete" | null
    >(null);

  const [error, setError] =
    useState("");

  const [message, setMessage] =
    useState("");

  const [remainingSeconds, setRemainingSeconds] =
    useState(0);

  const [result, setResult] =
    useState<PrivacyDeletionResult | null>(
      null
    );

  const submitting = useRef(false);

  const preview =
    review?.preview ?? null;

  // ------------------------------------------------
  // REVIEW TOKEN EXPIRATION
  // ------------------------------------------------

  useEffect(() => {
    if (!review) {
      return;
    }

    const expiresAt = Date.parse(
      review.preview.expiresAt
    );

    function updateRemainingTime() {
      const seconds = Math.max(
        0,
        Math.ceil(
          (expiresAt - Date.now()) /
            1000
        )
      );

      setRemainingSeconds(seconds);
    }

    updateRemainingTime();

    const timer = window.setInterval(
      updateRemainingTime,
      1000
    );

    return () => {
      window.clearInterval(timer);
    };
  }, [review]);

  // ------------------------------------------------
  // DERIVED VALUES
  // ------------------------------------------------

  const selectedCount =
    selection.leads.length +
    selection.orders.length +
    selection.reports.length +
    selection.reportRequests.length +
    selection.serviceRequests.length +
    selection.manualPaidCustomers.length;

  const deletionCount =
    selectedCount -
    selection.orders.length -
    selection.manualPaidCustomers.length;

  const expired =
    review !== null &&
    remainingSeconds <= 0;

  const minutes = Math.floor(
    remainingSeconds / 60
  );

  const seconds =
    remainingSeconds % 60;

  const busy = loading !== null;

  const canDelete =
    deletionEnabled &&
    review !== null &&
    selectedCount > 0 &&
    confirmed &&
    !expired &&
    !busy;

  // ------------------------------------------------
  // RESET REVIEW
  // ------------------------------------------------

  function clearReview() {
    setReview(null);
    setSelection(emptySelection());
    setConfirmed(false);
    setRemainingSeconds(0);
  }

  function resetMessages() {
    setError("");
    setMessage("");
    setResult(null);
  }

  function changeType(
    nextType: PrivacyIdentifierType
  ) {
    if (submitting.current) {
      return;
    }

    setType(nextType);
    setValue("");

    clearReview();
    resetMessages();
  }

  function changeValue(
    nextValue: string
  ) {
    if (submitting.current) {
      return;
    }

    setValue(nextValue);

    clearReview();
    resetMessages();
  }

  // ------------------------------------------------
  // GENERATE PRIVACY PREVIEW
  // ------------------------------------------------

  async function generatePreview(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (submitting.current) {
      return;
    }

    clearReview();
    resetMessages();

    const normalizedValue =
      type === "email"
        ? value.trim().toLowerCase()
        : value.trim();

    if (type === "email") {
      if (
        normalizedValue.length > 254 ||
        !EMAIL_RE.test(normalizedValue) ||
        normalizedValue.endsWith(
          "@deleted.invalid"
        )
      ) {
        setError(
          "Enter a valid customer email address."
        );

        return;
      }
    }

    if (type === "phone") {
      if (
        normalizedValue.length > 40 ||
        !/^\+[0-9 ()-]+$/.test(
          normalizedValue
        )
      ) {
        setError(
          "Enter an international WhatsApp number."
        );

        return;
      }
    }

    const identifier: PrivacyIdentifier = {
      type,
      value: normalizedValue,
    };

    submitting.current = true;

    setLoading("preview");

    try {
      const data = await postJson(
        "/admin/privacy/preview",
        identifier
      );

      if (!isPreview(data.preview)) {
        throw new Error(
          "The server returned an invalid privacy preview."
        );
      }

      const expiresAt = Date.parse(
        data.preview.expiresAt
      );

      if (expiresAt <= Date.now()) {
        throw new Error(
          "The privacy preview has expired. Generate a new preview."
        );
      }

      setRemainingSeconds(
        Math.max(
          0,
          Math.ceil(
            (expiresAt - Date.now()) /
              1000
          )
        )
      );

      setReview({
        identifier,
        preview: data.preview,
      });

      setSelection(emptySelection());
      setConfirmed(false);

      if (
        data.preview.records.length === 0
      ) {
        setMessage(
          "No matching customer records were found."
        );
      }
    } catch (err) {
      clearReview();

      setError(
        err instanceof Error
          ? err.message
          : "Unable to generate the privacy preview."
      );
    } finally {
      submitting.current = false;
      setLoading(null);
    }
  }

  // ------------------------------------------------
  // RECORD SELECTION
  // ------------------------------------------------

  function isSelected(
    record: PrivacyPreviewRecord
  ): boolean {
    const field =
      SELECTION_FIELDS[record.type];

    return selection[field].includes(
      record.id
    );
  }

  function toggleRecord(
    record: PrivacyPreviewRecord,
    checked: boolean
  ) {
    if (
      submitting.current ||
      expired
    ) {
      return;
    }

    const field =
      SELECTION_FIELDS[record.type];

    setSelection((previous) => {
      const current = previous[field];

      return {
        ...previous,

        [field]: checked
          ? Array.from(
              new Set([
                ...current,
                record.id,
              ])
            )
          : current.filter(
              (id) => id !== record.id
            ),
      };
    });

    setConfirmed(false);
    setError("");
  }

  // ------------------------------------------------
  // EXECUTE CONFIRMED DELETION
  // ------------------------------------------------

  async function executeDeletion() {
    if (
      submitting.current ||
      !canDelete ||
      !review
    ) {
      return;
    }

    if (
      Date.parse(
        review.preview.expiresAt
      ) <= Date.now()
    ) {
      clearReview();

      setError(
        "The privacy preview has expired. Generate a fresh preview."
      );

      return;
    }

    const accepted = window.confirm(
      `Process ${selectedCount} selected record(s)?\n\n` +
        `Records to delete: ${deletionCount}\n` +
        `Financial records to anonymize: ${selection.orders.length + selection.manualPaidCustomers.length}\n\n` +
        "Associated scoring cache entries may also be invalidated.\n\n" +
        "Financial transaction records will be retained.\n\n" +
        "This action cannot be undone."
    );

    if (!accepted) {
      return;
    }

    if (
      Date.parse(
        review.preview.expiresAt
      ) <= Date.now()
    ) {
      clearReview();

      setError(
        "The privacy preview has expired. Generate a fresh preview."
      );

      return;
    }

    submitting.current = true;

    setLoading("delete");
    resetMessages();

    try {
      const data = await postJson(
        "/admin/privacy/delete",
        {
          identifier:
            review.identifier,

          selection,

          reviewToken:
            review.preview.reviewToken,

          confirmed: true,
        }
      );

      if (
        !isDeletionResult(data.result)
      ) {
        throw new Error(
          "Unexpected deletion result."
        );
      }

      const deletionResult =
        data.result;

      if (
        deletionResult.leads !==
          selection.leads.length ||
        deletionResult.orders !==
          selection.orders.length ||
        deletionResult.reports !==
          selection.reports.length ||
        deletionResult.reportRequests !==
          selection.reportRequests.length ||
        deletionResult.serviceRequests !==
          selection.serviceRequests.length ||
        deletionResult.manualPaidCustomers !==
          selection.manualPaidCustomers.length
      ) {
        throw new Error(
          "The returned record counts do not match the selection."
        );
      }

      clearReview();

      setValue("");

      setResult(deletionResult);

      setMessage(
        "The selected privacy records were processed successfully. Financial order records were retained."
      );
    } catch (err) {
      // Never reuse a review token after
      // an attempted destructive request.

      clearReview();

      setError(
        (
          err instanceof Error
            ? err.message
            : "Unable to confirm the privacy operation."
        ) +
          " Generate a fresh preview and verify the current records before retrying."
      );
    } finally {
      submitting.current = false;
      setLoading(null);
    }
  }

  // ------------------------------------------------
  // INTERFACE
  // ------------------------------------------------

  return (
    <div className="mt-6 space-y-6">

      {/* FEATURE FLAG */}

      {!deletionEnabled && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4"
        >
          <p className="text-sm font-bold text-amber-900">
            Privacy deletion is disabled
          </p>

          <p className="mt-2 text-xs leading-relaxed text-amber-800">
            You can preview and review
            customer records. Permanent
            deletion remains unavailable
            until the required safety
            checks have been completed.
          </p>
        </div>
      )}

      {/* SEARCH FORM */}

      <form
        onSubmit={generatePreview}
        autoComplete="off"
        className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6"
      >
        <fieldset disabled={busy}>
          <legend className="text-sm font-semibold text-gray-900">
            Find customer records
          </legend>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-gray-200 p-3 text-sm">
              <input
                type="radio"
                name="privacyIdentifierType"
                checked={type === "email"}
                onChange={() =>
                  changeType("email")
                }
              />

              Email address
            </label>

            <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-gray-200 p-3 text-sm">
              <input
                type="radio"
                name="privacyIdentifierType"
                checked={type === "phone"}
                onChange={() =>
                  changeType("phone")
                }
              />

              WhatsApp number
            </label>
          </div>

          <div className="mt-5">
            <label
              htmlFor="privacyIdentifier"
              className="text-sm font-medium text-gray-900"
            >
              {type === "email"
                ? "Customer email address"
                : "International WhatsApp number"}
            </label>

            <input
              id="privacyIdentifier"
              type={
                type === "email"
                  ? "email"
                  : "tel"
              }
              required
              maxLength={
                type === "email"
                  ? 254
                  : 40
              }
              autoComplete="off"
              value={value}
              placeholder={
                type === "email"
                  ? "customer@example.com"
                  : "+91 XXXXX XXXXX"
              }
              onChange={(event) =>
                changeValue(
                  event.target.value
                )
              }
              className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-3 text-sm"
            />

            {type === "phone" && (
              <p className="mt-2 text-xs leading-relaxed text-gray-500">
                Include the international
                country code, such as +91
                for India or +971 for UAE.
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={
              busy ||
              !value.trim()
            }
            className="mt-5 w-full rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading === "preview"
              ? "Generating preview..."
              : "Preview customer records"}
          </button>
        </fieldset>

        <p className="mt-3 text-xs leading-relaxed text-gray-500">
          Previewing customer records does
          not delete or modify customer data.
        </p>
      </form>

      {/* ERROR MESSAGE */}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm leading-relaxed text-red-700"
        >
          {error}
        </div>
      )}

      {/* SUCCESS MESSAGE */}

      {message && (
        <div
          role="status"
          className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm leading-relaxed text-green-800"
        >
          {message}
        </div>
      )}

      {/* DELETION RESULT */}

      {result && (
        <section className="rounded-2xl border border-gray-200 bg-white p-5">
          <h2 className="text-lg font-bold text-gray-900">
            Completed privacy operation
          </h2>

          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            {[
              ["Leads deleted", result.leads],
              ["Orders anonymized", result.orders],
              ["Reports deleted", result.reports],
              ["Report requests deleted", result.reportRequests],
              ["Service requests deleted", result.serviceRequests],
              ["Manual customers anonymized", result.manualPaidCustomers],
              ["Cache entries invalidated", result.cacheEntries],
            ].map(([label, count]) => (
              <div
                key={label}
                className="rounded-lg border border-gray-200 p-3"
              >
                <dt className="text-xs text-gray-500">
                  {label}
                </dt>

                <dd className="mt-1 text-xl font-bold text-gray-900">
                  {count}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* PRIVACY PREVIEW */}

      {preview && (
        <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                Privacy review
              </h2>

              <p className="mt-1 text-xs text-gray-500">
                {preview.records.length}{" "}
                candidate record(s) found
              </p>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                clearReview();
                resetMessages();
              }}
              className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Clear preview
            </button>
          </div>

          {/* TOKEN EXPIRATION */}

          <div
            className={
              expired
                ? "mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                : "mt-4 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-800"
            }
          >
            {expired
              ? "Preview expired. Generate a fresh preview."
              : `Review expires in ${minutes}:${String(
                  seconds
                ).padStart(2, "0")}`}
          </div>

          {/* PREVIEW COUNTS */}

          <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              ["Customer leads", preview.counts.leads],
              ["Orders", preview.counts.orders],
              ["ATS reports", preview.counts.reports],
              ["Report requests", preview.counts.reportRequests],
              ["Service requests", preview.counts.serviceRequests],
              ["Manual paid customers", preview.counts.manualPaidCustomers],
              ["Cache entries", preview.counts.cacheEntries],
              ["Shared cache entries", preview.counts.sharedCacheEntries],
            ].map(([label, count]) => (
              <div
                key={label}
                className="rounded-lg border border-gray-200 bg-gray-50 p-3"
              >
                <dt className="text-xs text-gray-500">
                  {label}
                </dt>

                <dd className="mt-1 text-xl font-bold text-gray-900">
                  {count}
                </dd>
              </div>
            ))}
          </dl>

          {/* GENERAL WARNINGS */}

          {preview.warnings.length > 0 && (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <h3 className="text-sm font-bold text-amber-900">
                Important review information
              </h3>

              <ul className="mt-2 list-disc space-y-2 pl-4 text-xs leading-relaxed text-amber-800">
                {preview.warnings.map(
                  (warning, index) => (
                    <li key={index}>
                      {warning}
                    </li>
                  )
                )}
              </ul>
            </div>
          )}

          {/* RECORD LIST */}

          {preview.records.length > 0 && (
            <>
              <div className="mt-6">
                <h3 className="text-sm font-bold text-gray-900">
                  Select individual records
                </h3>

                <p className="mt-2 text-xs leading-relaxed text-gray-500">
                  No records are selected
                  automatically. Verify
                  ownership and authorization
                  for every record before
                  selecting it.
                </p>
              </div>

              <fieldset
                disabled={busy || expired}
                className="mt-4 space-y-3"
              >
                <legend className="sr-only">
                  Customer record selection
                </legend>

                {preview.records.map(
                  (record) => {
                    const checked =
                      isSelected(record);

                    return (
                      <article
                        key={recordKey(
                          record.type,
                          record.id
                        )}
                        className={
                          checked
                            ? "rounded-xl border border-indigo-400 bg-indigo-50/40 p-4"
                            : "rounded-xl border border-gray-200 p-4"
                        }
                      >
                        <label className="flex cursor-pointer items-start gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(event) =>
                              toggleRecord(
                                record,
                                event.target.checked
                              )
                            }
                            className="mt-1 h-4 w-4 shrink-0"
                          />

                          <span className="min-w-0">
                            <span className="block text-sm font-bold text-gray-900">
                              {RECORD_LABELS[
                                record.type
                              ]}
                            </span>

                            <span className="mt-1 block break-all text-xs text-gray-500">
                              {record.reference}
                            </span>
                          </span>
                        </label>

                        <div className="mt-3 flex flex-wrap gap-2">
                          <span
                            className={
                              record.matchType === "direct"
                                ? "rounded-full bg-indigo-100 px-2 py-1 text-xs font-medium text-indigo-800"
                                : "rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800"
                            }
                          >
                            {record.matchType === "direct"
                              ? "Direct match"
                              : "Linked record"}
                          </span>

                          <span className="rounded-full bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700">
                            {record.action === "anonymize"
                              ? "Anonymize order"
                              : "Delete record"}
                          </span>
                        </div>

                        <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                          <div>
                            <dt className="text-gray-500">
                              Customer name
                            </dt>

                            <dd className="mt-1 break-words font-medium text-gray-900">
                              {record.name ?? "Not recorded"}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-gray-500">
                              Email address
                            </dt>

                            <dd className="mt-1 break-all font-medium text-gray-900">
                              {record.email ?? "Not recorded"}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-gray-500">
                              WhatsApp number
                            </dt>

                            <dd className="mt-1 break-all font-medium text-gray-900">
                              {record.phoneNumber ?? "Not recorded"}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-gray-500">
                              Status
                            </dt>

                            <dd className="mt-1 break-words font-medium text-gray-900">
                              {record.status
                                ? record.status.replace(
                                    /_/g,
                                    " "
                                  )
                                : "Not applicable"}
                            </dd>
                          </div>

                          <div>
                            <dt className="text-gray-500">
                              Created
                            </dt>

                            <dd className="mt-1 font-medium text-gray-900">
                              {formatDate(
                                record.createdAt
                              )}
                            </dd>
                          </div>
                        </dl>

                        {/* RELATED RECORDS */}

                        {record.relatedRecords.length > 0 && (
                          <details className="mt-4 rounded-lg border border-gray-200 bg-white p-3">
                            <summary className="cursor-pointer text-xs font-semibold text-gray-700">
                              Related records (
                              {record.relatedRecords.length}
                              )
                            </summary>

                            <div className="mt-3 space-y-2">
                              {record.relatedRecords.map(
                                (related) => {
                                  const relatedRecord =
                                    preview.records.find(
                                      (candidate) =>
                                        candidate.type === related.type &&
                                        candidate.id === related.id
                                    );

                                  const relatedSelected =
                                    selection[
                                      SELECTION_FIELDS[
                                        related.type
                                      ]
                                    ].includes(
                                      related.id
                                    );

                                  return (
                                    <div
                                      key={recordKey(
                                        related.type,
                                        related.id
                                      )}
                                      className="rounded-md bg-gray-50 p-2"
                                    >
                                      <p className="text-xs font-medium text-gray-800">
                                        {RECORD_LABELS[
                                          related.type
                                        ]}
                                      </p>

                                      <p className="mt-1 break-all text-xs text-gray-500">
                                        {relatedRecord?.reference ??
                                          related.id}
                                      </p>

                                      <p className="mt-1 text-xs text-gray-600">
                                        {relatedSelected
                                          ? "Selected"
                                          : "Not selected"}
                                      </p>
                                    </div>
                                  );
                                }
                              )}
                            </div>
                          </details>
                        )}

                        {/* RECORD WARNINGS */}

                        {record.warnings.length > 0 && (
                          <ul className="mt-3 list-disc space-y-1 pl-4 text-xs leading-relaxed text-amber-800">
                            {record.warnings.map(
                              (warning, index) => (
                                <li key={index}>
                                  {warning}
                                </li>
                              )
                            )}
                          </ul>
                        )}
                      </article>
                    );
                  }
                )}
              </fieldset>

              {/* SELECTION SUMMARY */}

              <div className="mt-6 rounded-xl border border-gray-200 bg-gray-50 p-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-gray-900">
                    Selection summary
                  </h3>

                  <button
                    type="button"
                    disabled={
                      busy ||
                      selectedCount === 0
                    }
                    onClick={() => {
                      setSelection(
                        emptySelection()
                      );

                      setConfirmed(false);
                    }}
                    className="text-xs font-medium text-indigo-600 disabled:opacity-50"
                  >
                    Clear selection
                  </button>
                </div>

                <dl className="mt-4 space-y-3 text-sm">
                  {[
                    ["Customer leads", selection.leads.length],
                    ["Orders", selection.orders.length],
                    ["ATS reports", selection.reports.length],
                    ["Report requests", selection.reportRequests.length],
                    ["Service requests", selection.serviceRequests.length],
                    ["Manual paid customers", selection.manualPaidCustomers.length],
                  ].map(([label, count]) => (
                    <div
                      key={label}
                      className="flex justify-between gap-3"
                    >
                      <dt className="text-gray-600">
                        {label}
                      </dt>

                      <dd className="font-medium text-gray-900">
                        {count}
                      </dd>
                    </div>
                  ))}

                  <div className="flex justify-between gap-3 border-t border-gray-200 pt-3">
                    <dt className="font-semibold text-gray-900">
                      Total selected
                    </dt>

                    <dd className="font-bold text-gray-900">
                      {selectedCount}
                    </dd>
                  </div>

                  <div className="flex justify-between gap-3">
                    <dt className="text-gray-600">
                      Records to delete
                    </dt>

                    <dd className="font-medium text-gray-900">
                      {deletionCount}
                    </dd>
                  </div>

                  <div className="flex justify-between gap-3">
                    <dt className="text-gray-600">
                      Orders to anonymize
                    </dt>

                    <dd className="font-medium text-gray-900">
                      {selection.orders.length}
                    </dd>
                  </div>
                </dl>

                {selection.reports.length > 0 && (
                  <p className="mt-4 text-xs leading-relaxed text-amber-800">
                    Deleting selected reports
                    will invalidate their
                    associated scoring cache
                    entries, including shared
                    entries. The preview cache
                    counts cover all candidate
                    reports, not just your
                    selection.
                  </p>
                )}

                <p className="mt-3 text-xs leading-relaxed text-gray-500">
                  The server will reject
                  selections that would
                  unexpectedly affect
                  unselected related records.
                </p>
              </div>

              {/* FINAL CONFIRMATION */}

              <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4">
                <h3 className="text-sm font-bold text-red-900">
                  Permanent privacy operation
                </h3>

                <p className="mt-2 text-xs leading-relaxed text-red-800">
                  Selected records will be
                  permanently deleted or
                  anonymized. Private access
                  links and resume files
                  belonging to selected orders
                  will be removed. Financial
                  transaction records will
                  be retained.
                </p>

                <p className="mt-2 text-xs font-semibold text-red-800">
                  This action cannot be undone.
                </p>
              </div>

              <label className="mt-5 flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={
                    busy ||
                    expired ||
                    selectedCount === 0 ||
                    !deletionEnabled
                  }
                  onChange={(event) =>
                    setConfirmed(
                      event.target.checked
                    )
                  }
                  className="mt-1 h-4 w-4 shrink-0"
                />

                <span className="text-sm leading-relaxed text-gray-700">
                  I have verified the
                  customer&apos;s identity,
                  authorization, ownership of
                  every selected record,
                  related records and any
                  outstanding payment or
                  service obligations.
                </span>
              </label>

              <button
                type="button"
                disabled={!canDelete}
                onClick={executeDeletion}
                className="mt-5 w-full rounded-lg bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading === "delete"
                  ? "Processing selected records..."
                  : "Process selected records"}
              </button>

              {!deletionEnabled && (
                <p className="mt-3 text-center text-xs font-medium text-amber-800">
                  Privacy deletion is
                  currently disabled.
                </p>
              )}

              {expired && (
                <p className="mt-3 text-center text-xs font-medium text-red-700">
                  Generate a fresh preview
                  before continuing.
                </p>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}