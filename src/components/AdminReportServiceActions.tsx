"use client";

import { useRef, useState } from "react";

type Offer = {
  amount: number;
  available: boolean;
};

type Props = {
  requestId: string;
  reportStatus: string;
  customerConfirmed: boolean;
  phoneNumber: string | null;
  country: "IN" | "AE";
  currency: "INR" | "AED";
  prepaid: Offer;
  payAfter: Offer;
  existingOrderId: string | null;
  existingServiceId: string | null;
  existingPrepaidAmount: number | null;
  canReusePrepaid: boolean;
};

type PaymentOption = "prepaid" | "pay_after";

type PaymentLink = {
  url: string;
  reference: string;
  amount: number;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PHONE_RE =
  /^\+[1-9][0-9]{7,14}$/;

function formatAmount(
  currency: string,
  amount: number
): string {
  return new Intl.NumberFormat(
    currency === "INR" ? "en-IN" : "en-AE",
    {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }
  ).format(amount / 100);
}

export default function AdminReportServiceActions({
  requestId,
  reportStatus,
  customerConfirmed,
  phoneNumber,
  country,
  currency,
  prepaid,
  payAfter,
  existingOrderId,
  existingServiceId,
  existingPrepaidAmount,
  canReusePrepaid,
}: Props) {
  const [option, setOption] =
    useState<PaymentOption>("prepaid");

  const [accepted, setAccepted] =
    useState(false);

  const [termsAccepted, setTermsAccepted] =
    useState(false);

  const [loading, setLoading] =
    useState(false);

  const [refreshRequired, setRefreshRequired] =
    useState(false);

  const [error, setError] =
    useState("");

  const [message, setMessage] =
    useState("");

  const [paymentLink, setPaymentLink] =
    useState<PaymentLink | null>(null);

  const [createdServiceId, setCreatedServiceId] =
    useState<string | null>(null);

  const busy = useRef(false);

  const validPhone =
    typeof phoneNumber === "string" &&
    PHONE_RE.test(phoneNumber);

  const validMarket =
    (country === "IN" && currency === "INR") ||
    (country === "AE" && currency === "AED");

  const hasExistingWorkflow =
    Boolean(existingOrderId || existingServiceId);

  const reusePrepaid =
    Boolean(
      existingOrderId &&
      !existingServiceId &&
      canReusePrepaid &&
      existingPrepaidAmount !== null
    );

  const selectedOption =
    reusePrepaid ? "prepaid" : option;

  const offer =
    selectedOption === "prepaid"
      ? prepaid
      : payAfter;

  const amount =
    reusePrepaid
      ? existingPrepaidAmount!
      : offer.amount;

  const validAmount =
    Number.isSafeInteger(amount) &&
    amount > 0 &&
    amount <= 2147483647;

  const eligible =
    UUID_RE.test(requestId) &&
    reportStatus === "report_sent" &&
    customerConfirmed &&
    validPhone &&
    validMarket &&
    validAmount &&
    offer.available &&
    (!hasExistingWorkflow || reusePrepaid);

  const canSubmit =
    eligible &&
    accepted &&
    termsAccepted &&
    !loading &&
    !refreshRequired;

  function changeOption(
    value: PaymentOption
  ) {
    if (
      loading ||
      refreshRequired ||
      hasExistingWorkflow
    ) {
      return;
    }

    setOption(value);
    setAccepted(false);
    setTermsAccepted(false);
    setError("");
    setMessage("");
    setPaymentLink(null);
  }

  async function submit() {
    if (!canSubmit || busy.current) {
      return;
    }

    const amountText =
      formatAmount(currency, amount);

    const confirmed = window.confirm(
      selectedOption === "prepaid"
        ? `Confirm the customer's acceptance of the prepaid service for ${amountText}?`
        : `Confirm the customer's acceptance of the pay-after service for ${amountText}?`
    );

    if (!confirmed) {
      return;
    }

    busy.current = true;

    setLoading(true);
    setError("");
    setMessage("");
    setPaymentLink(null);

    try {
      const response = await fetch(
        `/api/admin/reports/${encodeURIComponent(requestId)}/service`,
        {
          method: "POST",

          credentials: "same-origin",

          cache: "no-store",

          headers: {
            "Content-Type": "application/json",
          },

          signal: AbortSignal.timeout(60000),

          body: JSON.stringify({
            paymentOption: selectedOption,

            confirmCustomerAcceptance: true,

            confirmTerms: true,

            confirmedAmount: amount,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || result?.ok !== true) {
        setRefreshRequired(true);

        setError(
          typeof result?.error === "string"
            ? result.error
            : "Unable to complete the service operation."
        );

        return;
      }

      if (
        result.requestId !== requestId ||
        result.paymentOption !== selectedOption ||
        result.country !== country ||
        result.currency !== currency ||
        result.amount !== amount
      ) {
        throw new Error(
          "Unexpected service response."
        );
      }

      if (selectedOption === "prepaid") {
        if (
          typeof result.orderId !== "string" ||
          !UUID_RE.test(result.orderId) ||
          typeof result.publicReference !== "string" ||
          !/^PG-ORD-[A-F0-9]{32}$/.test(
            result.publicReference
          ) ||
          result.status !== "pending" ||
          typeof result.reused !== "boolean" ||
          typeof result.paymentUrl !== "string" ||
          response.status !==
            (result.reused ? 200 : 201) ||
          (
            existingOrderId !== null &&
            result.orderId !== existingOrderId
          )
        ) {
          throw new Error(
            "Invalid payment response."
          );
        }

        const url = new URL(
          result.paymentUrl
        );

        if (
          url.origin !== window.location.origin ||
          url.username ||
          url.password ||
          url.search ||
          url.hash ||
          !/^\/order\/[A-Za-z0-9_-]{20,64}$/.test(
            url.pathname
          )
        ) {
          throw new Error(
            "Invalid private payment URL."
          );
        }

        setPaymentLink({
          url: url.toString(),

          reference: result.publicReference,

          amount: result.amount,
        });

        setMessage(
          result.reused
            ? "Existing payment link recovered."
            : "Prepaid payment link created successfully."
        );
      } else {
        if (
          response.status !== 201 ||
          typeof result.serviceId !== "string" ||
          !UUID_RE.test(result.serviceId) ||
          typeof result.publicReference !== "string" ||
          !/^PG-REQ-[A-F0-9]{32}$/.test(
            result.publicReference
          ) ||
          result.status !== "contacted"
        ) {
          throw new Error(
            "Invalid service response."
          );
        }

        setCreatedServiceId(
          result.serviceId
        );

        setMessage(
          `Pay-after service created: ${result.publicReference}`
        );
      }

      setAccepted(false);
      setTermsAccepted(false);
      setRefreshRequired(true);
    } catch {
      setRefreshRequired(true);

      setError(
        "The operation could not be safely confirmed. Refresh the report and review existing records before trying again."
      );
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  async function copyPaymentLink() {
    if (!paymentLink) {
      return;
    }

    try {
      await navigator.clipboard.writeText(
        paymentLink.url
      );

      setMessage("Payment link copied.");
    } catch {
      setError(
        "Unable to copy automatically. Select and copy the payment link manually."
      );
    }
  }

  const whatsappUrl =
    paymentLink &&
    phoneNumber &&
    PHONE_RE.test(phoneNumber)
      ? `https://wa.me/${phoneNumber.slice(1)}?text=${encodeURIComponent(
          [
            "Hi! Thank you for choosing Posting Global.",
            "",
            "Your professional ATS resume writing service has been confirmed.",
            "",
            `Service price: ${formatAmount(
              currency,
              paymentLink.amount
            )}`,
            "",
            `Order reference: ${paymentLink.reference}`,
            "",
            "Complete your payment using the following secure payment link:",
            paymentLink.url,
            "",
            "Our team will proceed with your resume after payment confirmation.",
          ].join("\n")
        )}`
      : null;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-5">
        <h2 className="text-lg font-semibold text-slate-900">
          Paid Resume Service
        </h2>

        <p className="mt-1 text-sm text-slate-600">
          Offer an optional professional resume writing
          service after delivering the free ATS report.
        </p>
      </div>

      {existingOrderId && (
        <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <p className="font-medium text-slate-800">
            Existing payment order
          </p>

          <a
            href={`/admin/orders/${encodeURIComponent(
              existingOrderId
            )}`}
            className="mt-2 inline-block font-medium text-blue-700 hover:underline"
          >
            View payment order
          </a>
        </div>
      )}

      {existingServiceId && (
        <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
          <p className="font-medium text-slate-800">
            Existing service request
          </p>

          <a
            href={`/admin/service-requests/${encodeURIComponent(
              existingServiceId
            )}`}
            className="mt-2 inline-block font-medium text-blue-700 hover:underline"
          >
            View service request
          </a>
        </div>
      )}

      {reportStatus === "converted" ? (
        <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          This report has already been converted into
          a paid service.
        </div>
      ) : reportStatus !== "report_sent" ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Confirm free report delivery before creating
          a paid service.
        </div>
      ) : !customerConfirmed ||
        !validPhone ||
        !validMarket ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Confirm the customer identity, WhatsApp number
          and billing country first.
        </div>
      ) : hasExistingWorkflow &&
        !reusePrepaid ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          An existing workflow must be managed or
          reviewed before another service can be created.
        </div>
      ) : (
        <>
          {!reusePrepaid && (
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={
                  !prepaid.available ||
                  loading ||
                  refreshRequired
                }
                onClick={() =>
                  changeOption("prepaid")
                }
                className={`rounded-lg border p-4 text-left disabled:cursor-not-allowed disabled:opacity-50 ${
                  option === "prepaid"
                    ? "border-blue-600 bg-blue-50"
                    : "border-slate-200"
                }`}
              >
                <p className="font-semibold text-slate-900">
                  Prepaid
                </p>

                <p className="mt-2 text-xl font-bold text-slate-900">
                  {formatAmount(
                    currency,
                    prepaid.amount
                  )}
                </p>

                <p className="mt-2 text-xs text-slate-600">
                  Payment before resume preparation.
                </p>

                {!prepaid.available && (
                  <p className="mt-2 text-xs text-amber-700">
                    Currently unavailable
                  </p>
                )}
              </button>

              <button
                type="button"
                disabled={
                  !payAfter.available ||
                  loading ||
                  refreshRequired
                }
                onClick={() =>
                  changeOption("pay_after")
                }
                className={`rounded-lg border p-4 text-left disabled:cursor-not-allowed disabled:opacity-50 ${
                  option === "pay_after"
                    ? "border-blue-600 bg-blue-50"
                    : "border-slate-200"
                }`}
              >
                <p className="font-semibold text-slate-900">
                  Pay After
                </p>

                <p className="mt-2 text-xl font-bold text-slate-900">
                  {formatAmount(
                    currency,
                    payAfter.amount
                  )}
                </p>

                <p className="mt-2 text-xs text-slate-600">
                  Prepare the resume before collecting
                  payment.
                </p>

                {!payAfter.available && (
                  <p className="mt-2 text-xs text-amber-700">
                    Currently unavailable
                  </p>
                )}
              </button>
            </div>
          )}

          <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-slate-600">
                Billing country
              </span>

              <span className="font-medium text-slate-900">
                {country === "IN"
                  ? "India"
                  : "United Arab Emirates"}
              </span>
            </div>

            <div className="mt-2 flex justify-between gap-3">
              <span className="text-slate-600">
                Selected amount
              </span>

              <span className="font-semibold text-slate-900">
                {formatAmount(currency, amount)}
              </span>
            </div>

            {reusePrepaid && (
              <p className="mt-2 text-xs text-slate-600">
                The original stored order amount is
                preserved.
              </p>
            )}
          </div>

          <div className="mt-5 space-y-3">
            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={accepted}
                disabled={
                  !eligible ||
                  loading ||
                  refreshRequired
                }
                onChange={(event) =>
                  setAccepted(event.target.checked)
                }
                className="mt-1 h-4 w-4"
              />

              <span>
                I confirm that the customer has
                explicitly accepted the selected
                service, payment option and amount.
              </span>
            </label>

            <label className="flex items-start gap-3 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={termsAccepted}
                disabled={
                  !eligible ||
                  loading ||
                  refreshRequired
                }
                onChange={(event) =>
                  setTermsAccepted(
                    event.target.checked
                  )
                }
                className="mt-1 h-4 w-4"
              />

              <span>
                I confirm that the customer has
                accepted the applicable service
                terms and payment conditions.
              </span>
            </label>
          </div>

          {!offer.available && (
            <p className="mt-4 text-sm text-amber-700">
              The selected service is currently disabled.
            </p>
          )}

          <button
            type="button"
            disabled={!canSubmit}
            onClick={submit}
            className="mt-5 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading
              ? "Processing..."
              : reusePrepaid
                ? "Recover Payment Link"
                : selectedOption === "prepaid"
                  ? "Create Prepaid Payment Link"
                  : "Create Pay-After Service"}
          </button>
        </>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {message && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800"
        >
          {message}
        </div>
      )}

      {paymentLink && (
        <div className="mt-5 rounded-lg border border-slate-200 p-4">
          <h3 className="font-semibold text-slate-900">
            Private Payment Link
          </h3>

          <p className="mt-2 text-sm text-slate-600">
            Order reference: {paymentLink.reference}
          </p>

          <input
            aria-label="Private payment link"
            readOnly
            value={paymentLink.url}
            onFocus={(event) =>
              event.target.select()
            }
            className="mt-3 w-full rounded-lg border border-slate-300 p-2 text-sm"
          />

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={copyPaymentLink}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
            >
              Copy Payment Link
            </button>

            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg bg-green-700 px-3 py-2 text-sm font-medium text-white"
              >
                Send via WhatsApp
              </a>
            )}
          </div>

          <p className="mt-3 text-xs text-slate-600">
            Verify the recipient before sharing this
            private link. Creating or sharing a payment
            link does not confirm payment.
          </p>
        </div>
      )}

      {createdServiceId && (
        <a
          href={`/admin/service-requests/${encodeURIComponent(
            createdServiceId
          )}`}
          className="mt-4 inline-block rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white"
        >
          Open Service Request
        </a>
      )}

      {refreshRequired && (
        <div className="mt-5 border-t border-slate-200 pt-4">
          <p className="text-sm text-slate-600">
            Refresh the report before performing
            another service operation. Copy or share
            any required payment link before refreshing.
          </p>

          <button
            type="button"
            onClick={() =>
              window.location.reload()
            }
            className="mt-3 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
          >
            Refresh Report
          </button>
        </div>
      )}
    </section>
  );
}