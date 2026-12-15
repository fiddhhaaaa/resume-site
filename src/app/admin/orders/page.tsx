import { Suspense } from "react";
import type { Metadata } from "next";

import { assertAdmin } from "@/lib/admin-guard";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Order management",
  robots: {
    index: false,
    follow: false,
  },
  referrer: "no-referrer",
};

const PAGE_SIZE = 25;

const STATUS_OPTIONS = [
  { value: "all", label: "All active statuses" },
  { value: "pending", label: "Pending payment" },
  { value: "paid", label: "Paid" },
  { value: "submitted", label: "Submitted" },
  { value: "in_progress", label: "In progress" },
  { value: "delivered", label: "Delivered" },
  { value: "deleted", label: "Privacy-deleted records" },
  { value: "retained", label: "All retained records" },
];

const COUNTRY_OPTIONS = [
  { value: "all", label: "All countries" },
  { value: "IN", label: "India" },
  { value: "AE", label: "UAE" },
];

const PAYMENT_OPTIONS = [
  { value: "all", label: "All payment options" },
  { value: "prepaid", label: "Prepaid" },
  { value: "pay_after", label: "Pay after" },
];

type SearchParams = Record<
  string,
  string | string[] | undefined
>;

type Filters = {
  q: string;
  status: string;
  country: string;
  paymentOption: string;
  page: number;
};

type OrderRow = {
  id: string;
  public_reference: string;
  name: string;
  email: string | null;
  phone_number: string | null;
  country: string;
  currency: string;
  amount: number;
  provider: string;
  status: string;
  payment_option: string;
  source: string;
  created_at: Date | string;
  paid_at: Date | string | null;
  whatsapp_contacted_at: Date | string | null;
  whatsapp_delivered_at: Date | string | null;
  is_deleted: boolean;
};

type OrderSummary = {
  total: number;
  pending: number;
  paid: number;
  processing: number;
  delivered: number;
  deleted: number;
};

function firstValue(
  value: string | string[] | undefined
): string {
  return typeof value === "string"
    ? value
    : value?.[0] ?? "";
}

function validOption(
  value: string,
  options: { value: string; label: string }[]
): string {
  return options.some(
    (option) => option.value === value
  )
    ? value
    : "all";
}

function parseFilters(
  params: SearchParams
): Filters {
  const rawPage = firstValue(params.page);

  const parsedPage = /^\d{1,7}$/.test(rawPage)
    ? Number(rawPage)
    : 1;

  const rawQuery = firstValue(params.q)
    .trim()
    .slice(0, 100);

  const query = /^[a-zA-Z0-9-]*$/.test(rawQuery)
    ? rawQuery
    : "";

  return {
    q: query,
    status: validOption(
      firstValue(params.status),
      STATUS_OPTIONS
    ),
    country: validOption(
      firstValue(params.country),
      COUNTRY_OPTIONS
    ),
    paymentOption: validOption(
      firstValue(params.paymentOption),
      PAYMENT_OPTIONS
    ),
    page: Math.max(1, parsedPage),
  };
}

function statusLabel(status: string): string {
  return STATUS_OPTIONS.find(
    (option) => option.value === status
  )?.label ?? status;
}

function statusClass(status: string): string {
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

function countryLabel(country: string): string {
  if (country === "IN") return "India";
  if (country === "AE") return "UAE";
  return country;
}

function paymentLabel(option: string): string {
  if (option === "prepaid") return "Prepaid";
  if (option === "pay_after") return "Pay after";
  return option;
}

function sourceLabel(source: string): string {
  const labels: Record<string, string> = {
    legacy: "Legacy",
    direct: "Direct purchase",
    free_ats: "ATS report conversion",
    manual: "Manual order",
  };

  return labels[source] ?? source;
}

function formatDate(
  value: Date | string | null
): string {
  if (!value) return "Not recorded";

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

function formatCount(value: number): string {
  return new Intl.NumberFormat("en-IN").format(value);
}

function buildPageUrl(
  filters: Filters,
  page: number
): string {
  const params = new URLSearchParams();

  if (filters.q) {
    params.set("q", filters.q);
  }

  if (filters.status !== "all") {
    params.set("status", filters.status);
  }

  if (filters.country !== "all") {
    params.set("country", filters.country);
  }

  if (filters.paymentOption !== "all") {
    params.set("paymentOption", filters.paymentOption);
  }

  if (page > 1) {
    params.set("page", String(page));
  }

  const query = params.toString();

  return query
    ? `/admin/orders?${query}`
    : "/admin/orders";
}

async function getSummary(): Promise<OrderSummary> {
  const sql = db();

  const rows = await sql<OrderSummary[]>`
    with classified_orders as (
      select
        status,
        paid_at,
        (
          lower(coalesce(email, ''))
          like '%@deleted.invalid'
        ) as is_deleted
      from public.orders
    )
    select
      count(*)::int as total,

      count(*) filter (
        where not is_deleted
          and status = 'pending'
          and paid_at is null
      )::int as pending,

      count(*) filter (
        where paid_at is not null
      )::int as paid,

      count(*) filter (
        where not is_deleted
          and status in ('submitted', 'in_progress')
          and paid_at is not null
      )::int as processing,

      count(*) filter (
        where not is_deleted
          and status = 'delivered'
          and paid_at is not null
      )::int as delivered,

      count(*) filter (
        where is_deleted
      )::int as deleted

    from classified_orders
  `;

  return rows[0] ?? {
    total: 0,
    pending: 0,
    paid: 0,
    processing: 0,
    delivered: 0,
    deleted: 0,
  };
}

async function getOrders(filters: Filters) {
  const sql = db();

  const query = filters.q.toLowerCase();

  const conditions = sql`
    (
      ${filters.status} = 'retained'

      or (
        ${filters.status} = 'deleted'
        and is_deleted
      )

      or (
        not is_deleted
        and (
          ${filters.status} = 'all'

          or (
            ${filters.status} = 'pending'
            and status = 'pending'
            and paid_at is null
          )

          or (
            ${filters.status} in (
              'paid',
              'submitted',
              'in_progress',
              'delivered'
            )
            and status = ${filters.status}
            and paid_at is not null
          )
        )
      )
    )

    and (
      ${filters.country} = 'all'
      or country = ${filters.country}
    )

    and (
      ${filters.paymentOption} = 'all'
      or payment_option = ${filters.paymentOption}
    )

    and (
      ${query} = ''
      or strpos(lower(public_reference), ${query}) > 0
      or strpos(id::text, ${query}) > 0
    )
  `;

  const counts = await sql<{ total: number }[]>`
    with classified_orders as (
      select
        id,
        public_reference,
        status,
        country,
        payment_option,
        paid_at,
        (
          lower(coalesce(email, ''))
          like '%@deleted.invalid'
        ) as is_deleted
      from public.orders
    )

    select count(*)::int as total
    from classified_orders
    where ${conditions}
  `;

  const total = counts[0]?.total ?? 0;

  const totalPages = Math.max(
    1,
    Math.ceil(total / PAGE_SIZE)
  );

  const page = Math.min(filters.page, totalPages);

  const offset = (page - 1) * PAGE_SIZE;

  const orders = await sql<OrderRow[]>`
    with classified_orders as (
      select
        id,
        public_reference,
        name,
        email,
        phone_number,
        country,
        currency,
        amount,
        provider,
        status,
        payment_option,
        source,
        created_at,
        paid_at,
        whatsapp_contacted_at,
        whatsapp_delivered_at,
        (
          lower(coalesce(email, ''))
          like '%@deleted.invalid'
        ) as is_deleted
      from public.orders
    )

    select
      id,
      public_reference,

      case
        when is_deleted then 'Deleted customer'
        else name
      end as name,

      case
        when is_deleted then null
        else email
      end as email,

      case
        when is_deleted then null
        else phone_number
      end as phone_number,

      country,
      currency,
      amount,
      provider,
      status,
      payment_option,
      source,
      created_at,
      paid_at,

      case
        when is_deleted then null
        else whatsapp_contacted_at
      end as whatsapp_contacted_at,

      case
        when is_deleted then null
        else whatsapp_delivered_at
      end as whatsapp_delivered_at,

      is_deleted

    from classified_orders

    where ${conditions}

    order by created_at desc, id desc

    limit ${PAGE_SIZE}
    offset ${offset}
  `;

  return {
    orders,
    total,
    totalPages,
    page,
  };
}

function SummaryCard({
  label,
  value,
  description,
}: {
  label: string;
  value: number;
  description: string;
}) {
  return (
    <article className="premium-card min-w-0 p-4 sm:p-5">
      <p className="text-sm font-medium text-zinc-500">
        {label}
      </p>

      <p className="mt-2 text-3xl font-extrabold tracking-tight text-zinc-900">
        {formatCount(value)}
      </p>

      <p className="mt-2 text-xs leading-relaxed text-zinc-500">
        {description}
      </p>
    </article>
  );
}

function AdminNavigation() {
  const links = [
    { href: "/admin", label: "Overview" },
    { href: "/admin/reports", label: "Reports" },
    { href: "/admin/orders", label: "Orders" },
    { href: "/admin/system", label: "System" },
    { href: "/admin/privacy", label: "Privacy" },
  ];

  return (
    <nav
      aria-label="Admin navigation"
      className="mt-6 flex flex-wrap gap-2"
    >
      {links.map((link) => {
        const active = link.href === "/admin/orders";

        return (
          <a
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={
              "inline-flex rounded-lg px-4 py-2 text-sm font-semibold transition " +
              (active
                ? "bg-indigo-600 text-white"
                : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50")
            }
          >
            {link.label}
          </a>
        );
      })}
    </nav>
  );
}

function FilterSelect({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="min-w-0">
      <label
        htmlFor={`filter-${name}`}
        className="text-sm font-semibold text-zinc-700"
      >
        {label}
      </label>

      <select
        id={`filter-${name}`}
        name={name}
        defaultValue={value}
        className="mt-2 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm text-zinc-900"
      >
        {options.map((option) => (
          <option
            key={option.value}
            value={option.value}
          >
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function OrderFilters({
  filters,
}: {
  filters: Filters;
}) {
  return (
    <form
      method="get"
      action="/admin/orders"
      className="premium-card mt-6 p-5"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="min-w-0 sm:col-span-2">
          <label
            htmlFor="order-search"
            className="text-sm font-semibold text-zinc-700"
          >
            Search order reference
          </label>

          <input
            id="order-search"
            name="q"
            type="search"
            defaultValue={filters.q}
            maxLength={100}
            autoComplete="off"
            placeholder="PG-ORD reference or order ID"
            className="mt-2 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm text-zinc-900"
          />

          <p className="mt-2 text-xs text-zinc-500">
            Do not enter customer names, phone numbers
            or email addresses.
          </p>
        </div>

        <FilterSelect
          name="status"
          label="Order status"
          value={filters.status}
          options={STATUS_OPTIONS}
        />

        <FilterSelect
          name="country"
          label="Billing country"
          value={filters.country}
          options={COUNTRY_OPTIONS}
        />

        <FilterSelect
          name="paymentOption"
          label="Payment option"
          value={filters.paymentOption}
          options={PAYMENT_OPTIONS}
        />
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="submit"
          className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Search orders
        </button>

        <a
          href="/admin/orders"
          className="btn-secondary inline-flex"
        >
          Clear filters
        </a>
      </div>
    </form>
  );
}

function OrderTable({
  orders,
}: {
  orders: OrderRow[];
}) {
  if (orders.length === 0) {
    return (
      <div className="px-6 py-16 text-center">
        <h3 className="text-lg font-semibold text-zinc-900">
          No orders found
        </h3>

        <p className="mt-2 text-sm text-zinc-500">
          Try another reference or change your filters.
        </p>

        <a
          href="/admin/orders"
          className="btn-secondary mt-5 inline-flex"
        >
          Clear filters
        </a>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1100px] text-left text-sm">
        <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold uppercase tracking-wide text-zinc-500">
          <tr>
            {[
              "Customer",
              "Order reference",
              "Country",
              "Payment",
              "Status",
              "WhatsApp",
              "Created",
              "Action",
            ].map((heading) => (
              <th
                key={heading}
                scope="col"
                className="px-5 py-4"
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>

        <tbody className="divide-y divide-zinc-100">
          {orders.map((order) => (
            <tr
              key={order.id}
              className="align-top transition hover:bg-zinc-50"
            >
              <td className="max-w-[240px] px-5 py-5">
                <p className="break-words font-semibold text-zinc-900">
                  {order.is_deleted
                    ? "Deleted customer"
                    : order.name}
                </p>

                {order.is_deleted ? (
                  <p className="mt-1 text-xs text-zinc-500">
                    Customer data removed
                  </p>
                ) : (
                  <>
                    <p className="mt-1 break-all text-xs text-zinc-600">
                      {order.phone_number ?? "No WhatsApp number"}
                    </p>

                    <p className="mt-1 break-all text-xs text-zinc-500">
                      {order.email ?? "No email provided"}
                    </p>
                  </>
                )}
              </td>

              <td className="max-w-[220px] px-5 py-5">
                <p className="break-all font-mono text-xs font-medium text-zinc-700">
                  {order.public_reference}
                </p>

                <p className="mt-2 text-xs text-zinc-500">
                  {sourceLabel(order.source)}
                </p>
              </td>

              <td className="whitespace-nowrap px-5 py-5">
                <p className="font-medium text-zinc-900">
                  {countryLabel(order.country)}
                </p>

                <p className="mt-1 text-xs text-zinc-500">
                  {order.currency}
                </p>
              </td>

              <td className="whitespace-nowrap px-5 py-5">
                <p className="font-bold text-zinc-900">
                  {formatMoney(order.currency, order.amount)}
                </p>

                <p className="mt-1 text-xs text-zinc-600">
                  {paymentLabel(order.payment_option)}
                </p>

                <p className="mt-1 text-xs text-zinc-500">
                  {order.provider}
                </p>

                <p
                  className={
                    "mt-2 text-xs font-medium " +
                    (order.paid_at
                      ? "text-green-700"
                      : "text-amber-700")
                  }
                >
                  {order.paid_at
                    ? "Payment recorded"
                    : "Not confirmed"}
                </p>
              </td>

              <td className="whitespace-nowrap px-5 py-5">
                <span
                  className={
                    "inline-flex rounded-full px-3 py-1.5 text-xs font-semibold " +
                    statusClass(
                      order.is_deleted
                        ? "deleted"
                        : order.status
                    )
                  }
                >
                  {order.is_deleted
                    ? "Privacy deleted"
                    : statusLabel(order.status)}
                </span>

                {order.is_deleted && (
                  <p className="mt-2 text-xs text-zinc-500">
                    Service actions disabled
                  </p>
                )}
              </td>

              <td className="px-5 py-5">
                {order.is_deleted ? (
                  <span className="text-xs text-zinc-500">
                    Unavailable
                  </span>
                ) : order.whatsapp_delivered_at ? (
                  <span className="text-xs font-semibold text-green-700">
                    Delivery recorded
                  </span>
                ) : order.whatsapp_contacted_at ? (
                  <span className="text-xs font-semibold text-blue-700">
                    Contact recorded
                  </span>
                ) : order.phone_number ? (
                  <span className="text-xs text-amber-700">
                    Contact not recorded
                  </span>
                ) : (
                  <span className="text-xs text-zinc-500">
                    No number
                  </span>
                )}
              </td>

              <td className="min-w-[140px] px-5 py-5">
                <p className="text-xs leading-relaxed text-zinc-600">
                  {formatDate(order.created_at)}
                </p>
              </td>

              <td className="whitespace-nowrap px-5 py-5">
                <a
                  href={`/admin/orders/${order.id}`}
                  className="inline-flex rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  {order.is_deleted
                    ? "View record"
                    : "View details"}
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Pagination({
  filters,
  page,
  totalPages,
  total,
  displayed,
}: {
  filters: Filters;
  page: number;
  totalPages: number;
  total: number;
  displayed: number;
}) {
  const first =
    displayed === 0
      ? 0
      : (page - 1) * PAGE_SIZE + 1;

  const last =
    displayed === 0
      ? 0
      : first + displayed - 1;

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-200 px-5 py-4">
      <p className="text-sm text-zinc-500">
        Showing {formatCount(first)}–
        {formatCount(last)} of {formatCount(total)} orders
      </p>

      <nav
        aria-label="Order pagination"
        className="flex items-center gap-3"
      >
        {page > 1 ? (
          <a
            href={buildPageUrl(filters, page - 1)}
            className="btn-secondary inline-flex"
          >
            Previous
          </a>
        ) : (
          <span
            aria-disabled="true"
            className="rounded-lg border border-zinc-200 px-4 py-2 text-sm text-zinc-400"
          >
            Previous
          </span>
        )}

        <span className="text-sm font-medium text-zinc-700">
          Page {page} of {totalPages}
        </span>

        {page < totalPages ? (
          <a
            href={buildPageUrl(filters, page + 1)}
            className="btn-secondary inline-flex"
          >
            Next
          </a>
        ) : (
          <span
            aria-disabled="true"
            className="rounded-lg border border-zinc-200 px-4 py-2 text-sm text-zinc-400"
          >
            Next
          </span>
        )}
      </nav>
    </div>
  );
}

async function OrdersContent({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await assertAdmin();

  const filters = parseFilters(await searchParams);

  let summary: OrderSummary;

  let result: Awaited<ReturnType<typeof getOrders>>;

  try {
    summary = await getSummary();
    result = await getOrders(filters);
  } catch {
    console.error("Admin order listing failed.");

    return (
      <main className="mx-auto min-h-screen max-w-7xl px-4 py-10 sm:px-6">
        <h1 className="text-3xl font-extrabold text-zinc-900">
          Order management
        </h1>

        <AdminNavigation />

        <div
          role="alert"
          className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5"
        >
          <p className="font-semibold text-red-800">
            Unable to load orders
          </p>

          <p className="mt-2 text-sm text-red-700">
            Please refresh the page and try again.
          </p>

          <a
            href={buildPageUrl(filters, filters.page)}
            className="btn-secondary mt-4 inline-flex"
          >
            Try again
          </a>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-10 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="section-label">
            ORDER MANAGEMENT
          </p>

          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-zinc-900">
            Orders
          </h1>

          <p className="mt-2 text-sm leading-relaxed text-zinc-500">
            Manage resume orders, payments and customer
            communication.
          </p>
        </div>

        <a
          href={buildPageUrl(filters, result.page)}
          className="btn-secondary inline-flex"
        >
          Refresh orders
        </a>
      </header>

      <AdminNavigation />

      <section
        aria-label="Order summary"
        className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6"
      >
        <SummaryCard
          label="Total records"
          value={summary.total}
          description="All retained orders"
        />

        <SummaryCard
          label="Pending payments"
          value={summary.pending}
          description="Active unpaid orders"
        />

        <SummaryCard
          label="Recorded payments"
          value={summary.paid}
          description="All recorded payments, including deleted records"
        />

        <SummaryCard
          label="Processing"
          value={summary.processing}
          description="Active submitted or in-progress orders"
        />

        <SummaryCard
          label="Delivered"
          value={summary.delivered}
          description="Active completed paid orders"
        />

        <SummaryCard
          label="Privacy deleted"
          value={summary.deleted}
          description="Retained records with customer data removed"
        />
      </section>

      <OrderFilters filters={filters} />

      <section className="premium-card mt-6 overflow-hidden">
        <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-5">
          <div>
            <h2 className="text-lg font-bold text-zinc-900">
              {filters.status === "deleted"
                ? "Privacy-deleted records"
                : filters.status === "retained"
                  ? "All retained records"
                  : "Customer orders"}
            </h2>

            <p className="mt-1 text-sm text-zinc-500">
              {formatCount(result.total)} matching orders
            </p>
          </div>

          <span className="text-xs text-zinc-500">
            Latest orders first
          </span>
        </header>

        <OrderTable orders={result.orders} />

        <Pagination
          filters={filters}
          page={result.page}
          totalPages={result.totalPages}
          total={result.total}
          displayed={result.orders.length}
        />
      </section>

      <details className="premium-card mt-6 p-5">
        <summary className="cursor-pointer text-sm font-semibold text-zinc-700">
          Order information and privacy
        </summary>

        <div className="mt-4 space-y-3 text-sm leading-relaxed text-zinc-500">
          <p>
            Summary counts cover all retained records and
            are not affected by search filters.
          </p>

          <p>
            Privacy-deleted records are excluded from
            active service queues. Recorded payments
            remain included in financial counts.
          </p>

          <p>
            Payment and service categories overlap and
            should not be added together.
          </p>

          <p>
            Recorded payments may include development
            and sandbox transactions. They do not
            represent independently reconciled bank
            settlements or net revenue after refunds.
          </p>

          <p>
            WhatsApp contact and delivery indicators
            represent recorded workflow events, not
            independently verified message delivery.
          </p>

          <p>
            Search using order references or IDs.
            Customer information must only be accessed
            for authorized processing and support.
          </p>

          <p>
            All timestamps are displayed in UTC.
          </p>
        </div>
      </details>
    </main>
  );
}

export default function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <h1 className="text-3xl font-extrabold text-zinc-900">
            Orders
          </h1>

          <p className="mt-4 text-sm text-zinc-500">
            Loading order management...
          </p>
        </main>
      }
    >
      <OrdersContent searchParams={searchParams} />
    </Suspense>
  );
}