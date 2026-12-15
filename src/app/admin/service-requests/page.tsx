import { Suspense } from "react";
import type { Metadata } from "next";
import { assertAdmin } from "@/lib/admin-guard";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "Service requests | Admin",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const PAGE_SIZE = 25;

const STATUSES = [
  "requested",
  "contacted",
  "in_progress",
  "resume_ready",
  "awaiting_payment",
  "converted",
  "cancelled",
] as const;

const STATUS_LABELS: Record<string, string> = {
  requested: "New request",
  contacted: "Contacted",
  in_progress: "In progress",
  resume_ready: "Resume ready",
  awaiting_payment: "Awaiting payment",
  converted: "Payment confirmed",
  cancelled: "Cancelled",
};

const CHECKOUT_LABELS: Record<string, string> = {
  not_started: "Not started",
  creating: "Creating checkout",
  created: "Checkout created",
  review_required: "Review required",
};

const NAVIGATION = [
  { label: "Overview", href: "/admin" },
  { label: "Reports", href: "/admin/reports" },
  { label: "Service Requests", href: "/admin/service-requests" },
  { label: "Orders", href: "/admin/orders" },
  { label: "System", href: "/admin/system" },
  { label: "Privacy", href: "/admin/privacy" },
];

type SearchParams = Record<
  string,
  string | string[] | undefined
>;

type RequestRow = {
  id: string;
  public_reference: string;
  name: string | null;
  country: string;
  currency: string;
  amount: number;
  status: string;
  source: string;
  checkout_creation_status: string;
  terms_accepted_at: Date | string | null;
  order_id: string | null;
  order_status: string | null;
  paid_at: Date | string | null;
  created_at: Date | string;
};

type CountRow = {
  status: string;
  total: number | string;
};

function single(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function getFilters(params: SearchParams) {
  const search = single(params.q)
    .toUpperCase()
    .slice(0, 39);

  const country = single(params.country);
  const status = single(params.status);
  const page = Number(single(params.page) || "1");

  return {
    q: search,
    country:
      country === "IN" || country === "AE"
        ? country
        : "",
    status: STATUSES.some((value) => value === status)
      ? status
      : "",
    page:
      Number.isSafeInteger(page) &&
      page >= 1 &&
      page <= 10000
        ? page
        : 1,
  };
}

type Filters = ReturnType<typeof getFilters>;

function pageUrl(filters: Filters, page: number) {
  const params = new URLSearchParams();

  if (filters.q) params.set("q", filters.q);
  if (filters.country) params.set("country", filters.country);
  if (filters.status) params.set("status", filters.status);

  params.set("page", String(page));

  return `/admin/service-requests?${params.toString()}`;
}

function formatDate(value: Date | string | null) {
  if (!value) return "—";

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(date);
}

function formatAmount(amount: number, currency: string) {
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

function statusStyle(status: string) {
  switch (status) {
    case "requested":
      return "bg-blue-50 text-blue-700";
    case "contacted":
    case "in_progress":
      return "bg-purple-50 text-purple-700";
    case "resume_ready":
      return "bg-indigo-50 text-indigo-700";
    case "awaiting_payment":
      return "bg-amber-50 text-amber-700";
    case "converted":
      return "bg-green-50 text-green-700";
    default:
      return "bg-zinc-100 text-zinc-600";
  }
}

async function getRequests(filters: Filters) {
  const sql = db();

  const offset = (filters.page - 1) * PAGE_SIZE;

  const rows = await sql<RequestRow[]>`
    SELECT
      sr.id,
      sr.public_reference,
      sr.name,
      sr.country,
      sr.currency,
      sr.amount,
      sr.status,
      sr.source,
      sr.checkout_creation_status,
      sr.terms_accepted_at,
      sr.order_id,
      o.status AS order_status,
      o.paid_at,
      sr.created_at
    FROM public.service_requests sr
    LEFT JOIN public.orders o
      ON o.id = sr.order_id
    WHERE sr.payment_option = 'pay_after'
      AND (
        ${filters.country} = ''
        OR sr.country = ${filters.country}
      )
      AND (
        ${filters.status} = ''
        OR sr.status = ${filters.status}
      )
      AND (
        ${filters.q} = ''
        OR strpos(sr.public_reference, ${filters.q}) > 0
      )
      AND (
        sr.email IS NULL
        OR lower(sr.email) NOT LIKE '%@deleted.invalid'
      )
      AND (
        o.email IS NULL
        OR lower(o.email) NOT LIKE '%@deleted.invalid'
      )
    ORDER BY sr.created_at DESC, sr.id DESC
    LIMIT ${PAGE_SIZE + 1}
    OFFSET ${offset}
  `;

  return {
    rows: rows.slice(0, PAGE_SIZE),
    hasNext: rows.length > PAGE_SIZE,
  };
}

async function getSummary() {
  const sql = db();

  const rows = await sql<CountRow[]>`
    SELECT
      sr.status,
      count(*)::int AS total
    FROM public.service_requests sr
    LEFT JOIN public.orders o
      ON o.id = sr.order_id
    WHERE sr.payment_option = 'pay_after'
      AND (
        sr.email IS NULL
        OR lower(sr.email) NOT LIKE '%@deleted.invalid'
      )
      AND (
        o.email IS NULL
        OR lower(o.email) NOT LIKE '%@deleted.invalid'
      )
    GROUP BY sr.status
  `;

  const counts = Object.fromEntries(
    rows.map((row) => [
      row.status,
      Number(row.total),
    ])
  );

  return {
    total: rows.reduce(
      (sum, row) => sum + Number(row.total),
      0
    ),
    requested: counts.requested || 0,
    processing:
      (counts.contacted || 0) +
      (counts.in_progress || 0) +
      (counts.resume_ready || 0),
    awaitingPayment: counts.awaiting_payment || 0,
    converted: counts.converted || 0,
  };
}

function MetricCard({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4">
      <p className="text-xs font-medium text-zinc-500">
        {label}
      </p>
      <p className="mt-2 text-2xl font-bold text-zinc-900">
        {value.toLocaleString("en-IN")}
      </p>
    </div>
  );
}

function Navigation() {
  return (
    <nav
      aria-label="Admin navigation"
      className="mt-5 flex flex-wrap gap-1 border-b border-zinc-200 pb-3"
    >
      {NAVIGATION.map((item) => {
        const active =
          item.href === "/admin/service-requests";

        return (
          <a
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={
              "rounded-lg px-3 py-2 text-sm font-medium " +
              (active
                ? "bg-purple-50 text-primary"
                : "text-zinc-600 hover:bg-zinc-100")
            }
          >
            {item.label}
          </a>
        );
      })}
    </nav>
  );
}

function FilterForm({ filters }: { filters: Filters }) {
  const inputClass =
    "w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800";

  return (
    <form
      action="/admin/service-requests"
      method="GET"
      className="mt-6 grid gap-3 rounded-xl border border-zinc-200 bg-white p-4 md:grid-cols-4"
    >
      <div>
        <label
          htmlFor="q"
          className="mb-1 block text-xs font-semibold text-zinc-600"
        >
          Request reference
        </label>
        <input
          id="q"
          name="q"
          defaultValue={filters.q}
          maxLength={39}
          placeholder="PG-REQ-..."
          className={inputClass}
        />
      </div>

      <div>
        <label
          htmlFor="country"
          className="mb-1 block text-xs font-semibold text-zinc-600"
        >
          Billing country
        </label>
        <select
          id="country"
          name="country"
          defaultValue={filters.country}
          className={inputClass}
        >
          <option value="">All countries</option>
          <option value="IN">India</option>
          <option value="AE">UAE</option>
        </select>
      </div>

      <div>
        <label
          htmlFor="status"
          className="mb-1 block text-xs font-semibold text-zinc-600"
        >
          Request status
        </label>
        <select
          id="status"
          name="status"
          defaultValue={filters.status}
          className={inputClass}
        >
          <option value="">All statuses</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-end gap-2">
        <button
          type="submit"
          className="btn-primary flex-1"
        >
          Search
        </button>

        <a
          href="/admin/service-requests"
          className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-600"
        >
          Reset
        </a>
      </div>
    </form>
  );
}

function RequestTable({ rows }: { rows: RequestRow[] }) {
  if (rows.length === 0) {
    return (
      <div className="mt-5 rounded-xl border border-zinc-200 bg-white p-10 text-center">
        <h2 className="font-semibold text-zinc-800">
          No service requests found
        </h2>
        <p className="mt-2 text-sm text-zinc-500">
          New pay-after requests will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-5 overflow-x-auto rounded-xl border border-zinc-200 bg-white">
      <table className="w-full min-w-[950px] text-left text-sm">
        <thead className="border-b border-zinc-200 bg-zinc-50 text-xs text-zinc-600">
          <tr>
            {[
              "Request",
              "Customer",
              "Market / Amount",
              "Status",
              "Checkout",
              "Consent",
              "Created",
              "Order",
            ].map((heading) => (
              <th
                key={heading}
                scope="col"
                className="px-4 py-3 font-semibold"
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>

        <tbody className="divide-y divide-zinc-100">
          {rows.map((row) => (
            <tr
              key={row.id}
              className="align-top hover:bg-zinc-50"
            >
              <td className="px-4 py-4">
                <a
                  href={`/admin/service-requests/${encodeURIComponent(row.id)}`}
                  className="block max-w-[200px] break-all font-mono text-xs font-semibold text-primary hover:underline"
                >
                  {row.public_reference}
                </a>

                <a
                  href={`/admin/service-requests/${encodeURIComponent(row.id)}`}
                  className="mt-2 inline-block text-xs font-semibold text-primary hover:underline"
                >
                  View details
                </a>
                <p className="mt-1 text-xs text-zinc-500">
                  {row.source.replaceAll("_", " ")}
                </p>
              </td>

              <td className="px-4 py-4">
                <p className="font-medium text-zinc-800">
                  {row.name || "Not collected"}
                </p>
              </td>

              <td className="whitespace-nowrap px-4 py-4">
                <p className="text-xs text-zinc-500">
                  {row.country === "IN"
                    ? "India"
                    : row.country === "AE"
                      ? "UAE"
                      : "Unknown"}
                </p>
                <p className="mt-1 font-semibold text-zinc-900">
                  {formatAmount(row.amount, row.currency)}
                </p>
              </td>

              <td className="px-4 py-4">
                <span
                  className={
                    "inline-flex rounded-full px-2.5 py-1 text-xs font-medium " +
                    statusStyle(row.status)
                  }
                >
                  {STATUS_LABELS[row.status] || "Unknown"}
                </span>
              </td>

              <td className="px-4 py-4">
                <span
                  className={
                    "text-xs font-medium " +
                    (row.checkout_creation_status ===
                    "review_required"
                      ? "text-red-700"
                      : "text-zinc-600")
                  }
                >
                  {CHECKOUT_LABELS[
                    row.checkout_creation_status
                  ] || "Unknown"}
                </span>

                {row.paid_at && (
                  <p className="mt-1 text-xs font-semibold text-green-700">
                    Payment recorded
                  </p>
                )}
              </td>

              <td className="px-4 py-4 text-xs">
                {row.terms_accepted_at ? (
                  <span className="text-green-700">
                    Recorded
                  </span>
                ) : (
                  <span className="text-amber-700">
                    Pending
                  </span>
                )}
              </td>

              <td className="whitespace-nowrap px-4 py-4 text-xs text-zinc-500">
                {formatDate(row.created_at)}
              </td>

              <td className="px-4 py-4">
                {row.order_id ? (
                  <a
                    href={`/admin/orders/${encodeURIComponent(row.order_id)}`}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    View order
                  </a>
                ) : (
                  <span className="text-xs text-zinc-400">
                    Not created
                  </span>
                )}

                {row.order_status && (
                  <p className="mt-1 text-xs text-zinc-500">
                    {row.order_status.replaceAll("_", " ")}
                  </p>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function ServiceRequests({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await assertAdmin();

  const filters = getFilters(await searchParams);

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <a
            href="/admin"
            className="text-xs font-semibold text-primary"
          >
            POSTING GLOBAL
          </a>

          <h1 className="mt-1 text-2xl font-extrabold text-zinc-900 sm:text-3xl">
            Service requests
          </h1>

          <p className="mt-1 text-sm text-zinc-500">
            Manage pay-after resume service operations.
          </p>
        </div>

        <a
          href={pageUrl(filters, filters.page)}
          className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium"
        >
          Refresh
        </a>
      </header>

      <Navigation />

      <FilterForm filters={filters} />

      <Suspense
        fallback={
          <p className="mt-6 text-sm text-zinc-500" role="status">
            Loading service requests...
          </p>
        }
      >
        <RequestResults filters={filters} />
      </Suspense>
    </main>
  );
}

async function RequestResults({
  filters,
}: {
  filters: Filters;
}) {
  await assertAdmin();

  try {
    const [summary, result] = await Promise.all([
      getSummary(),
      getRequests(filters),
    ]);

    return (
      <>
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <MetricCard label="Total requests" value={summary.total} />
          <MetricCard label="New requests" value={summary.requested} />
          <MetricCard label="Processing" value={summary.processing} />
          <MetricCard label="Awaiting payment" value={summary.awaitingPayment} />
          <MetricCard label="Converted" value={summary.converted} />
        </div>

        <RequestTable rows={result.rows} />

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-zinc-500">
            Page {filters.page} · {result.rows.length} requests
          </p>

          <div className="flex gap-2">
            {filters.page > 1 && (
              <a
                href={pageUrl(filters, filters.page - 1)}
                className="rounded-lg border border-zinc-200 px-4 py-2 text-sm"
              >
                Previous
              </a>
            )}

            {result.hasNext && filters.page < 10000 && (
              <a
                href={pageUrl(filters, filters.page + 1)}
                className="rounded-lg border border-zinc-200 px-4 py-2 text-sm"
              >
                Next
              </a>
            )}
          </div>
        </div>
      </>
    );
  } catch {
    console.error("Unable to load service requests.");

    return (
      <div
        className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5"
        role="alert"
      >
        <h2 className="font-semibold text-red-800">
          Service requests temporarily unavailable
        </h2>
        <p className="mt-1 text-sm text-red-700">
          Unable to retrieve service request information.
        </p>
        <a
          href={pageUrl(filters, filters.page)}
          className="mt-3 inline-block text-sm font-semibold text-red-800 underline"
        >
          Try again
        </a>
      </div>
    );
  }
}

export default function ServiceRequestsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense
      fallback={
        <p
          className="p-8 text-center text-sm text-zinc-500"
          role="status"
        >
          Loading service requests...
        </p>
      }
    >
      <ServiceRequests searchParams={searchParams} />
    </Suspense>
  );
}