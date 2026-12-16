import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { assertAdmin } from "@/lib/admin-guard";
import { db } from "@/lib/db";

import AdminServiceRequestActions from "@/components/AdminServiceRequestActions";
import AdminServicePaymentActions from "@/components/AdminServicePaymentActions";
import { isPaymentCheckoutAvailable } from "@/config/payment-availability";

export const metadata: Metadata = {
  title: "Service request details | Admin",
  robots: {
    index: false,
    follow: false,
  },
  referrer: "no-referrer",
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS_LABELS: Record<string, string> = {
  requested: "New request",
  contacted: "Contacted",
  in_progress: "In progress",
  resume_ready: "Resume ready",
  awaiting_payment: "Awaiting payment",
  converted: "Payment confirmed",
  cancelled: "Cancelled",
};

type RequestRow = {
  association_valid: boolean;
  id: string;
  public_reference: string;
  lead_id: string | null;
  report_id: string | null;
  report_request_id: string | null;
  order_id: string | null;
  name: string | null;
  phone_number: string | null;
  email: string | null;
  notes: string | null;
  country: string;
  currency: string;
  amount: number;
  payment_option: string;
  status: string;
  source: string;
  checkout_creation_status: string;
  checkout_started_at: Date | string | null;
  checkout_completed_at: Date | string | null;
  terms_accepted_at: Date | string | null;
  whatsapp_redirected_at: Date | string | null;
  whatsapp_confirmed_at: Date | string | null;
  contacted_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
  order_status: string | null;
  provider_ref: string | null;
  payment_mode: string | null;
  provider_order_id: string | null;
  paid_at: Date | string | null;
  whatsapp_delivered_at: Date | string | null;
};

function formatDate(
  value: Date | string | null
) {
  if (!value) return "Not recorded";

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "Unavailable";
  }

  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date) + " UTC";
}

function formatAmount(
  amount: number,
  currency: string
) {
  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    !["INR", "AED"].includes(currency)
  ) {
    return "Invalid amount";
  }

  return new Intl.NumberFormat(
    currency === "INR" ? "en-IN" : "en-AE",
    {
      style: "currency",
      currency,
    }
  ).format(amount / 100);
}

async function getRequest(id: string) {
  const sql = db();

  const rows = await sql<RequestRow[]>`
    SELECT
      sr.id,
      sr.public_reference,
      sr.lead_id,
      sr.report_id,
      sr.report_request_id,
      sr.order_id,
      sr.name,
      sr.phone_number,
      sr.email,
      sr.notes,
      sr.country,
      sr.currency,
      sr.amount,
      sr.payment_option,
      sr.status,
      sr.source,
      sr.checkout_creation_status,
      sr.checkout_started_at,
      sr.checkout_completed_at,
      sr.terms_accepted_at,
      sr.whatsapp_redirected_at,
      sr.whatsapp_confirmed_at,
      sr.contacted_at,
      sr.created_at,
      sr.updated_at,
      o.status AS order_status,
      o.provider_ref,
      o.payment_mode,
      o.provider_order_id,
      o.paid_at,
      o.whatsapp_delivered_at,

      (
        (
          sr.source IN ('direct', 'manual')

          AND sr.report_id IS NULL

          AND sr.report_request_id IS NULL
        )

        OR (
          sr.source = 'free_ats'

          AND EXISTS (
            SELECT 1

            FROM public.report_requests rr

            INNER JOIN public.reports r
              ON r.id = rr.report_id

            INNER JOIN public.leads l
              ON l.id = rr.lead_id

            WHERE rr.id = sr.report_request_id

              AND rr.report_id = sr.report_id

              AND rr.lead_id = sr.lead_id

              AND rr.billing_country = sr.country

              AND rr.status = 'report_sent'

              AND rr.contacted_at IS NOT NULL

              AND rr.report_sent_at IS NOT NULL

              AND rr.converted_at IS NULL

              AND sr.name = trim(l.name)

              AND sr.phone_number = l.phone_number

              AND sr.email IS NOT DISTINCT FROM
                lower(trim(l.email))

              AND l.whatsapp_confirmed_at IS NOT NULL

              AND l.lead_status <> 'do_not_contact'

              AND lower(coalesce(l.email, ''))
                NOT LIKE '%@deleted.invalid'

          )

          AND NOT EXISTS (
            SELECT 1

            FROM public.orders conflicting

            WHERE (
              conflicting.report_request_id =
                sr.report_request_id

              OR conflicting.report_id = sr.report_id
            )

            AND conflicting.id IS DISTINCT FROM
              sr.order_id
          )
        )
      ) IS TRUE AS association_valid

    FROM public.service_requests sr
    LEFT JOIN public.orders o
      ON o.id = sr.order_id
    WHERE sr.id = ${id}::uuid
      AND sr.payment_option = 'pay_after'
      AND (
        sr.email IS NULL
        OR lower(sr.email) NOT LIKE '%@deleted.invalid'
      )
      AND (
        o.email IS NULL
        OR lower(o.email) NOT LIKE '%@deleted.invalid'
      )
    LIMIT 2
  `;

  if (rows.length > 1) {
    throw new Error("Duplicate service request.");
  }

  return rows[0] ?? null;
}

function Detail({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg bg-zinc-50 p-4">
      <dt className="text-xs font-medium text-zinc-500">
        {label}
      </dt>

      <dd className="mt-2 break-words text-sm font-semibold text-zinc-800">
        {value}
      </dd>
    </div>
  );
}

async function RequestDetails({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await assertAdmin();

  const { id } = await params;

  if (!UUID_RE.test(id)) {
    notFound();
  }

  let request: RequestRow | null;

  try {
    request = await getRequest(id);
  } catch {
    console.error(
      "Unable to load service request details."
    );

    return (
      <main className="mx-auto max-w-5xl px-4 py-8">
        <Link
          href="/admin/service-requests"
          className="text-sm font-semibold text-primary"
        >
          ← Service requests
        </Link>

        <div
          role="alert"
          className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5"
        >
          <h1 className="font-bold text-red-800">
            Service request temporarily unavailable
          </h1>

          <p className="mt-2 text-sm text-red-700">
            Unable to retrieve the request.
            Refresh and try again.
          </p>
        </div>
      </main>
    );
  }

  if (!request) {
    notFound();
  }

  const contactConfirmed = Boolean(
    request.contacted_at &&
    request.whatsapp_confirmed_at
  );

  const customerConfirmed = Boolean(
    request.lead_id &&
    request.name?.trim() &&
    request.phone_number &&
    contactConfirmed
  );

  const paymentConfirmed =
    request.paid_at !== null;

  const hasPaymentReference =
    request.provider_ref !== null;

  const validPaidOrderStatus =
    ["paid", "in_progress", "delivered"].includes(
      request.order_status ?? ""
    );

  const validProviderReferences =
    (
      request.country === "IN" &&
      request.currency === "INR" &&
      (
        (
          request.payment_mode === "test" ||
          request.payment_mode === "live"
        ) &&
        /^order_[A-Za-z0-9]{1,64}$/.test(
          request.provider_order_id ?? ""
        )
      ) &&
      /^pay_[A-Za-z0-9]+$/.test(
        request.provider_ref ?? ""
      )
    ) ||
    (
      request.country === "AE" &&
      request.currency === "AED" &&
      (
        (
          request.payment_mode === "test" &&
          /^cs_test_[A-Za-z0-9]{1,256}$/.test(
            request.provider_order_id ?? ""
          )
        ) ||
        (
          request.payment_mode === "live" &&
          /^cs_live_[A-Za-z0-9]{1,256}$/.test(
            request.provider_order_id ?? ""
          )
        )
      ) &&
      /^pi_[A-Za-z0-9]+$/.test(
        request.provider_ref ?? ""
      )
    );

  const paymentReviewRequired =
    (
      paymentConfirmed &&
      (
        !request.order_id ||
        !validPaidOrderStatus ||
        !validProviderReferences ||
        request.status !== "converted" ||
        request.checkout_creation_status !== "created"
      )
    ) ||
    (
      !paymentConfirmed &&
      (
        hasPaymentReference ||
        validPaidOrderStatus ||
        request.status === "converted"
      )
    ) ||
    (
      Boolean(request.order_id) &&
      request.order_status === null
    );

  const checkoutAvailable =
    (request.country === "IN" ||
      request.country === "AE") &&
    isPaymentCheckoutAvailable(
      request.country,
      "pay_after"
    );

  const reportLinked = Boolean(
    request.report_id ||
    request.report_request_id ||
    request.source === "free_ats"
  );

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <Link
        href="/admin/service-requests"
        className="text-sm font-semibold text-primary hover:underline"
      >
        ← Service requests
      </Link>

      <header className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="section-label">
            SERVICE REQUEST
          </p>

          <h1 className="mt-2 text-2xl font-extrabold text-zinc-900">
            {request.name || "New resume service request"}
          </h1>

          <p className="mt-2 break-all font-mono text-xs text-zinc-500">
            {request.public_reference}
          </p>
        </div>

        <div className="rounded-full bg-purple-50 px-4 py-2 text-sm font-semibold text-primary">
          {paymentReviewRequired
            ? "Payment requires review"
            : STATUS_LABELS[request.status] ||
              "Unknown status"}
        </div>
      </header>

      <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-5">
        <h2 className="text-lg font-bold text-zinc-900">
          Service information
        </h2>

        <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Detail
            label="Billing country"
            value={
              request.country === "IN"
                ? "India"
                : request.country === "AE"
                  ? "UAE"
                  : "Unknown"
            }
          />

          <Detail
            label="Service price"
            value={formatAmount(
              request.amount,
              request.currency
            )}
          />

          <Detail
            label="Payment option"
            value="Pay after"
          />

          <Detail
            label="Request source"
            value={request.source.replaceAll("_", " ")}
          />

          <Detail
            label="Created at"
            value={formatDate(request.created_at)}
          />

          <Detail
            label="Last updated"
            value={formatDate(request.updated_at)}
          />
        </dl>

        <p className="mt-4 text-xs text-zinc-500">
          The original billing country and service price
          are preserved throughout this request.
        </p>
      </section>

      <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-5">
        <h2 className="text-lg font-bold text-zinc-900">
          Customer information
        </h2>

        <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Detail
            label="Customer name"
            value={request.name || "Not collected"}
          />

          <Detail
            label="WhatsApp number"
            value={request.phone_number || "Not collected"}
          />

          <Detail
            label="Email"
            value={request.email || "Not provided"}
          />

          <Detail
            label="Customer record"
            value={
              request.lead_id
                ? "Linked"
                : "Not linked"
            }
          />

          <Detail
            label="WhatsApp redirect"
            value={formatDate(
              request.whatsapp_redirected_at
            )}
          />

          <Detail
            label="WhatsApp contact confirmed"
            value={formatDate(
              request.whatsapp_confirmed_at
            )}
          />

          <Detail
            label="Contact recorded"
            value={formatDate(
              request.contacted_at
            )}
          />

          <Detail
            label="Terms accepted"
            value={formatDate(
              request.terms_accepted_at
            )}
          />

          <Detail
            label="Report association"
            value={
              request.report_id ||
              request.report_request_id
                ? "Linked"
                : "Direct service request"
            }
          />
        </dl>

        {request.notes && (
          <div className="mt-4 rounded-lg bg-zinc-50 p-4">
            <h3 className="text-xs font-semibold text-zinc-500">
              Executive notes
            </h3>

            <p className="mt-2 whitespace-pre-wrap break-words text-sm text-zinc-700">
              {request.notes}
            </p>
          </div>
        )}

        {request.report_request_id && (
          <a
            href={`/admin/reports/${encodeURIComponent(
              request.report_request_id
            )}`}
            className="mt-4 inline-block text-sm font-semibold text-primary hover:underline"
          >
            View linked report request
          </a>
        )}
      </section>

      <AdminServiceRequestActions
        key={`${request.id}:${String(request.updated_at)}`}
        requestId={request.id}
        status={request.status}
        customerId={request.lead_id}
        name={request.name}
        phoneNumber={request.phone_number}
        email={request.email}
        notes={request.notes}
        termsAccepted={Boolean(
          request.terms_accepted_at
        )}
        contactConfirmed={contactConfirmed}
        hasOrder={Boolean(request.order_id)}
        checkoutStatus={
          request.checkout_creation_status
        }
        reportLinked={reportLinked}
      />

      {reportLinked &&
        !request.association_valid &&
        request.status !== "converted" &&
        request.status !== "cancelled" && (
          <p
            role="alert"
            className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
          >
            The linked report or customer association
            requires administrative review before
            payment collection.
          </p>
        )}

      <AdminServicePaymentActions
        key={[
          request.id,
          String(request.updated_at),
          request.order_status,
          String(request.paid_at),
          String(request.provider_ref),
          String(paymentReviewRequired),
        ].join(":")}
        publicReference={request.public_reference}
        status={request.status}
        checkoutStatus={
          request.checkout_creation_status
        }
        country={request.country}
        currency={request.currency}
        amount={request.amount}
        phoneNumber={request.phone_number}
        customerConfirmed={customerConfirmed}
        termsAccepted={Boolean(
          request.terms_accepted_at
        )}
        hasOrder={Boolean(request.order_id)}
        orderStatus={request.order_status}
        paymentConfirmed={paymentConfirmed}
        paymentReviewRequired={paymentReviewRequired}
        checkoutAvailable={
          checkoutAvailable &&
          request.association_valid
        }
      />

      <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-5">
        <h2 className="text-lg font-bold text-zinc-900">
          Payment and delivery
        </h2>

        <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Detail
            label="Checkout status"
            value={request.checkout_creation_status.replaceAll(
              "_",
              " "
            )}
          />

          <Detail
            label="Checkout started"
            value={formatDate(
              request.checkout_started_at
            )}
          />

          <Detail
            label="Checkout completed"
            value={formatDate(
              request.checkout_completed_at
            )}
          />

          <Detail
            label="Order status"
            value={
              request.order_status?.replaceAll("_", " ") ||
              "Not created"
            }
          />

          <Detail
            label="Payment recorded"
            value={formatDate(request.paid_at)}
          />

          <Detail
            label="WhatsApp delivery recorded"
            value={formatDate(
              request.whatsapp_delivered_at
            )}
          />
        </dl>

        {request.checkout_creation_status === "review_required" && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
          >
            Checkout requires administrative review.
            Do not create another payment request.
          </p>
        )}

        {request.paid_at &&
          request.status !== "converted" && (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
            >
              A payment has been recorded without a
              matching service conversion.
              Manual review is required.
            </p>
          )}

        {request.status === "converted" &&
          !paymentConfirmed && (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
            >
              The service request is marked as converted,
              but no payment timestamp is available.
              Do not deliver the completed resume until
              the payment record has been reviewed.
            </p>
          )}

        {request.order_id && (
          <a
            href={`/admin/orders/${encodeURIComponent(
              request.order_id
            )}`}
            className="btn-secondary mt-4 inline-flex"
          >
            View linked order
          </a>
        )}

        <p className="mt-4 text-xs text-zinc-500">
          Payment confirmation is controlled by verified
          gateway transactions. Executives cannot manually
          mark payments as successful.
        </p>
      </section>
    </main>
  );
}

export default function ServiceRequestDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <p
          role="status"
          className="p-8 text-center text-sm text-zinc-500"
        >
          Loading service request...
        </p>
      }
    >
      <RequestDetails params={params} />
    </Suspense>
  );
}