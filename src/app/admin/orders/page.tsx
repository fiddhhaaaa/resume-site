import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { assertAdmin } from "@/lib/admin-guard";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/pricing";

import AdminOrderActions from "@/components/AdminOrderActions";

export const metadata: Metadata = {
  title: "Order details",
  robots: {
    index: false,
    follow: false,
  },
  referrer: "no-referrer",
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RESUME_DOWNLOAD_STATUSES = [
  "submitted",
  "in_progress",
  "delivered",
];

type OrderRow = {
  id: string;
  name: string;
  email: string;
  country: string;
  currency: string;
  amount: number;
  provider: string;
  provider_order_id: string | null;
  provider_ref: string | null;
  status: string;
  details: unknown;
  resume_name: string | null;
  resume_type: string | null;
  delivery_name: string | null;
  delivery_type: string | null;
  has_resume: boolean;
  has_delivery: boolean;
  created_at: Date | string;
  terms_accepted_at: Date | string | null;
  paid_at: Date | string | null;
  submitted_at: Date | string | null;
  delivered_at: Date | string | null;
};

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    pending: "Pending payment",
    paid: "Paid",
    submitted: "Submitted",
    in_progress: "In progress",
    delivered: "Delivered",
  };

  return labels[status] ?? status;
}

function statusClass(status: string) {
  switch (status) {
    case "pending":
      return "bg-amber-100 text-amber-800";

    case "paid":
      return "bg-green-100 text-green-800";

    case "submitted":
      return "bg-blue-100 text-blue-800";

    case "in_progress":
      return "bg-purple-100 text-purple-800";

    case "delivered":
      return "bg-emerald-100 text-emerald-800";

    default:
      return "bg-zinc-100 text-zinc-700";
  }
}

function formatDate(
  value: Date | string | null
) {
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

function countryLabel(country: string) {
  if (country === "IN") {
    return "India";
  }

  if (country === "AE") {
    return "UAE";
  }

  return country;
}

function getDetails(
  value: unknown
): Record<string, unknown> {
  if (
    value &&
    typeof value === "object" &&
    !Array.isArray(value)
  ) {
    return value as Record<string, unknown>;
  }

  return {};
}

function detailText(value: unknown): string {
  return typeof value === "string" &&
    value.trim()
    ? value
    : "Not provided";
}

function Detail({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-sm font-medium text-zinc-500">
        {label}
      </dt>

      <dd
        className={
          "mt-1 break-words text-sm text-zinc-900 " +
          (mono
            ? "font-mono"
            : "font-semibold")
        }
      >
        {value}
      </dd>
    </div>
  );
}

async function OrderDetails({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await assertAdmin();

  const { id } = await params;

  if (!UUID_RE.test(id)) {
    notFound();
  }

  const sql = db();

  const rows = await sql<OrderRow[]>`
    select
      id,
      name,
      email,
      country,
      currency,
      amount,
      provider,
      provider_order_id,
      provider_ref,
      status,
      details,
      resume_name,
      resume_type,
      delivery_name,
      delivery_type,
      (resume_data is not null) as has_resume,
      (delivery_data is not null) as has_delivery,
      created_at,
      terms_accepted_at,
      paid_at,
      submitted_at,
      delivered_at
    from orders
    where id = ${id}::uuid
    limit 1
  `;

  const order = rows[0];

  if (!order) {
    notFound();
  }

  const details = getDetails(order.details);

  const level =
    details.level === "fresher"
      ? "Fresher"
      : details.level === "experienced"
        ? "Experienced"
        : detailText(details.level);

  const market =
    typeof details.market === "string"
      ? countryLabel(details.market)
      : "Not provided";

  const paymentConfirmed =
    order.paid_at !== null;

  const submissionConfirmed =
    order.submitted_at !== null &&
    order.details !== null;

  const canDownloadResume =
    order.has_resume &&
    paymentConfirmed &&
    RESUME_DOWNLOAD_STATUSES.includes(
      order.status
    );

  const resumeDownloadUrl =
    "/api/admin/orders/" +
    order.id +
    "/resume";

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-10 sm:px-6">

      <a
        href="/admin/orders"
        className="text-sm font-medium text-primary"
      >
        &larr; Back to order management
      </a>

      <header className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="section-label">
            ORDER MANAGEMENT
          </p>

          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-zinc-900">
            Order details
          </h1>

          <p className="mt-2 break-all font-mono text-xs text-zinc-500">
            {order.id}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span
            className={
              "inline-flex rounded-full px-4 py-2 text-sm font-semibold " +
              statusClass(order.status)
            }
          >
            {statusLabel(order.status)}
          </span>

          <a
            href={
              "/admin/orders/" + order.id
            }
            className="btn-secondary inline-flex"
          >
            Refresh order
          </a>
        </div>
      </header>

      <nav
        aria-label="Admin navigation"
        className="mt-6 flex flex-wrap gap-3"
      >
        <a
          href="/admin"
          className="btn-secondary inline-flex"
        >
          Overview
        </a>

        <a
          href="/admin/orders"
          className="btn-secondary inline-flex"
        >
          Order management
        </a>

        <a
          href="/admin/reports"
          className="btn-secondary inline-flex"
        >
          Report management
        </a>

        <a
          href="/admin/system"
          className="btn-secondary inline-flex"
        >
          System monitoring
        </a>

        <a
          href="/admin/privacy"
          className="btn-secondary inline-flex"
        >
          Privacy tools
        </a>
      </nav>

      <section className="mt-8 grid gap-4 sm:grid-cols-3">
        <article className="premium-card p-5">
          <p className="text-sm text-zinc-500">
            Order amount
          </p>

          <p className="mt-2 text-3xl font-bold text-zinc-900">
            {formatMoney(
              order.currency,
              order.amount
            )}
          </p>
        </article>

        <article className="premium-card p-5">
          <p className="text-sm text-zinc-500">
            Payment status
          </p>

          <p className="mt-2 text-xl font-bold text-zinc-900">
            {paymentConfirmed
              ? "Payment recorded"
              : "Not confirmed"}
          </p>
        </article>

        <article className="premium-card p-5">
          <p className="text-sm text-zinc-500">
            Original resume
          </p>

          <p className="mt-2 text-xl font-bold text-zinc-900">
            {order.has_resume
              ? "Available"
              : "Unavailable"}
          </p>
        </article>
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="premium-card p-6">
          <h2 className="text-lg font-bold text-zinc-900">
            Customer information
          </h2>

          <dl className="mt-5 grid gap-5 sm:grid-cols-2">
            <Detail
              label="Full name"
              value={order.name}
            />

            <Detail
              label="Email address"
              value={order.email}
            />

            <Detail
              label="Billing country"
              value={countryLabel(
                order.country
              )}
            />

            <Detail
              label="Order ID"
              value={order.id}
              mono
            />
          </dl>
        </section>

        <section className="premium-card p-6">
          <h2 className="text-lg font-bold text-zinc-900">
            Payment information
          </h2>

          <dl className="mt-5 grid gap-5 sm:grid-cols-2">
            <Detail
              label="Payment provider"
              value={order.provider}
            />

            <Detail
              label="Currency"
              value={order.currency}
            />

            <Detail
              label="Amount"
              value={formatMoney(
                order.currency,
                order.amount
              )}
            />

            <Detail
              label="Order status"
              value={statusLabel(
                order.status
              )}
            />

            <Detail
              label="Provider order ID"
              value={
                order.provider_order_id ??
                "Not available"
              }
              mono
            />

            <Detail
              label="Payment reference"
              value={
                order.provider_ref ??
                "Not available"
              }
              mono
            />

            <Detail
              label="Payment confirmed at"
              value={formatDate(
                order.paid_at
              )}
            />
          </dl>
        </section>
      </div>

      <section className="premium-card mt-6 p-6">
        <h2 className="text-lg font-bold text-zinc-900">
          Resume requirements
        </h2>

        {!order.submitted_at ? (
          <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm text-amber-800">
              The customer has not submitted
              their resume requirements yet.
            </p>
          </div>
        ) : (
          <>
            <dl className="mt-5 grid gap-5 sm:grid-cols-3">
              <Detail
                label="Target job title"
                value={detailText(
                  details.jobTitle
                )}
              />

              <Detail
                label="Career level"
                value={level}
              />

              <Detail
                label="Target job market"
                value={market}
              />
            </dl>

            <div className="mt-6">
              <h3 className="text-sm font-semibold text-zinc-700">
                Job description
              </h3>

              <div className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm leading-relaxed text-zinc-700">
                {detailText(
                  details.jobAd
                )}
              </div>
            </div>

            <div className="mt-6">
              <h3 className="text-sm font-semibold text-zinc-700">
                Additional notes
              </h3>

              <div className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm leading-relaxed text-zinc-700">
                {detailText(
                  details.notes
                )}
              </div>
            </div>
          </>
        )}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="premium-card p-6">
          <h2 className="text-lg font-bold text-zinc-900">
            Original resume
          </h2>

          <dl className="mt-5 grid gap-5">
            <Detail
              label="File name"
              value={
                order.resume_name ??
                "Not available"
              }
            />

            <Detail
              label="File type"
              value={
                order.resume_type ??
                "Not available"
              }
            />

            <Detail
              label="File availability"
              value={
                order.has_resume
                  ? "Available"
                  : "No file available"
              }
            />
          </dl>

          {canDownloadResume ? (
            <div className="mt-6">
              <a
                href={resumeDownloadUrl}
                download
                className="btn-secondary inline-flex"
              >
                Download original resume
              </a>

              <p className="mt-3 text-xs leading-relaxed text-zinc-500">
                Customer files contain personal
                information. Download only for
                authorized resume processing.
              </p>
            </div>
          ) : (
            <div className="mt-6 rounded-lg border border-zinc-200 bg-zinc-50 p-4">
              <p className="text-sm text-zinc-500">
                {!paymentConfirmed
                  ? "Resume download is unavailable until payment is confirmed."
                  : !order.has_resume
                    ? "The resume has not been uploaded or is no longer retained."
                    : "Resume download is unavailable for the current order status."}
              </p>
            </div>
          )}
        </section>

        <section className="premium-card p-6">
          <h2 className="text-lg font-bold text-zinc-900">
            Completed resume
          </h2>

          <dl className="mt-5 grid gap-5">
            <Detail
              label="File name"
              value={
                order.delivery_name ??
                "Not available"
              }
            />

            <Detail
              label="File type"
              value={
                order.delivery_type ??
                "Not available"
              }
            />

            <Detail
              label="File availability"
              value={
                order.has_delivery
                  ? "Available"
                  : "No file available"
              }
            />
          </dl>

          <p className="mt-6 text-sm text-zinc-500">
            Completed resume upload and delivery
            will be available once the delivery
            system is configured.
          </p>
        </section>
      </div>

      <AdminOrderActions
        key={`${order.id}:${order.status}`}
        orderId={order.id}
        status={order.status}
        hasResume={order.has_resume}
        paymentConfirmed={paymentConfirmed}
        submissionConfirmed={submissionConfirmed}
      />

      <section className="premium-card mt-6 p-6">
        <h2 className="text-lg font-bold text-zinc-900">
          Order timeline
        </h2>

        <div className="mt-5 space-y-5">
          {[
            {
              label: "Order created",
              value: order.created_at,
            },
            {
              label: "Terms accepted",
              value: order.terms_accepted_at,
            },
            {
              label: "Payment confirmed",
              value: order.paid_at,
            },
            {
              label: "Resume submitted",
              value: order.submitted_at,
            },
            {
              label: "Resume delivered",
              value: order.delivered_at,
            },
          ].map((item) => (
            <div
              key={item.label}
              className="flex items-start gap-4"
            >
              <span
                aria-hidden="true"
                className={
                  "mt-1 h-3 w-3 shrink-0 rounded-full " +
                  (item.value
                    ? "bg-green-500"
                    : "bg-zinc-300")
                }
              />

              <div>
                <p className="text-sm font-semibold text-zinc-900">
                  {item.label}
                </p>

                <p className="mt-1 text-xs text-zinc-500">
                  {formatDate(item.value)}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

export default function AdminOrderDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <p className="p-10 text-center text-sm text-zinc-500">
          Loading order details...
        </p>
      }
    >
      <OrderDetails params={params} />
    </Suspense>
  );
}