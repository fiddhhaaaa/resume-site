
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";

import { assertAdmin } from "@/lib/admin-guard";
import { db } from "@/lib/db";
import { RETENTION } from "@/config/retention";

export const metadata: Metadata = {
  title: "Admin report management",
  robots: {
    index: false,
    follow: false,
  },
  referrer: "no-referrer",
};

const PAGE_SIZE = 25;

const STATUSES = [
  "requested",
  "contacted",
  "report_sent",
  "converted",
  "closed",
] as const;

type RequestStatus = (typeof STATUSES)[number];

type SearchParams = Promise<{
  q?: string | string[];
  status?: string | string[];
  page?: string | string[];
}>;

type ReportSummary = {
  active: number;
  expired: number;
  without_request: number;
  requests: number;
  requested: number;
  confirmed_contacts: number;
  awaiting_delivery: number;
  report_sent: number;
  paid_conversions: number;
  legacy_emailed: number;
  expires_24_hours: number;
};

type ReportRequestRow = {
  id: string;
  public_reference: string;
  billing_country: string | null;
  status: RequestStatus;
  redirect_count: number;
  created_at: string | Date;
  expires_at: string | Date;
  name: string | null;
  phone_number: string | null;
  score: string | null;
  level: string | null;
  market: string | null;
};

type DailyActivity = {
  day: string;
  reports: number;
  requested_reports: number;
};

const STATUS_LABELS: Record<RequestStatus, string> = {
  requested: "Awaiting contact",
  contacted: "Awaiting report delivery",
  report_sent: "Report sent",
  converted: "Converted",
  closed: "Closed",
};

const STATUS_STYLES: Record<RequestStatus, string> = {
  requested: "bg-amber-50 text-amber-700",
  contacted: "bg-blue-50 text-blue-700",
  report_sent: "bg-emerald-50 text-emerald-700",
  converted: "bg-violet-50 text-violet-700",
  closed: "bg-zinc-100 text-zinc-600",
};

// --------------------------------------------------
// Formatting helpers
// --------------------------------------------------

function firstValue(
  value: string | string[] | undefined
): string {
  return Array.isArray(value)
    ? value[0] ?? ""
    : value ?? "";
}

function formatDate(
  value: string | Date
): string {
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

function countryLabel(
  value: string | null
): string {
  if (value === "IN") return "India";
  if (value === "AE") return "UAE";

  return "Not specified";
}

function levelLabel(
  value: string | null
): string {
  if (value === "fresher") return "Fresher";
  if (value === "experienced") return "Experienced";

  return "Not specified";
}

function formatScore(
  value: string | null
): string {
  if (value === null || value.trim() === "") {
    return "Unavailable";
  }

  const score = Number(value);

  if (
    !Number.isFinite(score) ||
    score < 0 ||
    score > 100
  ) {
    return "Unavailable";
  }

  return `${Math.round(score)}/100`;
}

function pageUrl(
  query: string,
  status: string,
  page: number
): string {
  const params = new URLSearchParams();

  if (query) {
    params.set("q", query);
  }

  if (status) {
    params.set("status", status);
  }

  if (page > 1) {
    params.set("page", String(page));
  }

  const search = params.toString();

  return search
    ? `/admin/reports?${search}`
    : "/admin/reports";
}

// --------------------------------------------------
// Report summary
// --------------------------------------------------

async function getReportSummary() {
  const sql = db();

  const rows = await sql<ReportSummary[]>`
    SELECT

      COUNT(*) FILTER (
        WHERE r.expires_at > now()
      )::int AS active,

      COUNT(*) FILTER (
        WHERE r.expires_at <= now()
      )::int AS expired,

      COUNT(*) FILTER (
        WHERE r.expires_at > now()
          AND rr.id IS NULL
      )::int AS without_request,

      COUNT(*) FILTER (
        WHERE r.expires_at > now()
          AND rr.id IS NOT NULL
      )::int AS requests,

      COUNT(*) FILTER (
        WHERE r.expires_at > now()
          AND rr.status = 'requested'
      )::int AS requested,

      COUNT(*) FILTER (
        WHERE r.expires_at > now()
          AND rr.contacted_at IS NOT NULL
      )::int AS confirmed_contacts,

      COUNT(*) FILTER (
        WHERE r.expires_at > now()
          AND rr.status = 'contacted'
      )::int AS awaiting_delivery,

      COUNT(*) FILTER (
        WHERE r.expires_at > now()
          AND rr.report_sent_at IS NOT NULL
      )::int AS report_sent,

      COUNT(*) FILTER (
        WHERE r.expires_at > now()
          AND rr.id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.orders o
            WHERE o.report_request_id = rr.id
              AND o.paid_at IS NOT NULL
              AND o.status IN (
                'paid',
                'submitted',
                'in_progress',
                'delivered'
              )
          )
      )::int AS paid_conversions,

      COUNT(*) FILTER (
        WHERE r.expires_at > now()
          AND r.emailed_at IS NOT NULL
      )::int AS legacy_emailed,

      COUNT(*) FILTER (
        WHERE r.expires_at > now()
          AND r.expires_at <=
            now() + interval '24 hours'
      )::int AS expires_24_hours

    FROM public.reports r

    LEFT JOIN public.report_requests rr
      ON rr.report_id = r.id
  `;

  return rows[0];
}

// --------------------------------------------------
// Report request search and pagination
// --------------------------------------------------

async function getRequests(
  query: string,
  status: RequestStatus | "",
  requestedPage: number
) {
  const sql = db();

  const counts = await sql<{ total: number }[]>`
    SELECT COUNT(*)::int AS total

    FROM public.report_requests rr

    JOIN public.reports r
      ON r.id = rr.report_id

    LEFT JOIN public.leads l
      ON l.id = rr.lead_id

    WHERE r.expires_at > now()

      AND (
        ${status} = ''
        OR rr.status = ${status}
      )

      AND (
        ${query} = ''

        OR strpos(
          lower(r.public_reference),
          lower(${query})
        ) > 0

        OR strpos(
          lower(coalesce(l.name, '')),
          lower(${query})
        ) > 0

        OR strpos(
          coalesce(l.phone_number, ''),
          ${query}
        ) > 0
      )
  `;

  const total = counts[0]?.total ?? 0;

  const totalPages = Math.max(
    1,
    Math.ceil(total / PAGE_SIZE)
  );

  const page = Math.min(
    requestedPage,
    totalPages
  );

  const offset = (page - 1) * PAGE_SIZE;

  const rows = await sql<ReportRequestRow[]>`
    SELECT
      rr.id,
      r.public_reference,
      rr.billing_country,
      rr.status,
      rr.redirect_count,
      rr.created_at,
      r.expires_at,

      l.name,
      l.phone_number,

      r.result ->> 'total' AS score,

      r.meta ->> 'level' AS level,

      r.meta ->> 'applyingTo' AS market

    FROM public.report_requests rr

    JOIN public.reports r
      ON r.id = rr.report_id

    LEFT JOIN public.leads l
      ON l.id = rr.lead_id

    WHERE r.expires_at > now()

      AND (
        ${status} = ''
        OR rr.status = ${status}
      )

      AND (
        ${query} = ''

        OR strpos(
          lower(r.public_reference),
          lower(${query})
        ) > 0

        OR strpos(
          lower(coalesce(l.name, '')),
          lower(${query})
        ) > 0

        OR strpos(
          coalesce(l.phone_number, ''),
          ${query}
        ) > 0
      )

    ORDER BY
      rr.created_at DESC,
      rr.id DESC

    LIMIT ${PAGE_SIZE}
    OFFSET ${offset}
  `;

  return {
    rows,
    total,
    page,
    totalPages,
  };
}

// --------------------------------------------------
// Daily report activity
// --------------------------------------------------

async function getDailyActivity() {
  const sql = db();

  return await sql<DailyActivity[]>`
    SELECT
      to_char(
        r.created_at at time zone 'UTC',
        'YYYY-MM-DD'
      ) AS day,

      COUNT(*)::int AS reports,

      COUNT(rr.id)::int AS requested_reports

    FROM public.reports r

    LEFT JOIN public.report_requests rr
      ON rr.report_id = r.id

    WHERE r.expires_at > now()

      AND r.created_at >= (
        date_trunc(
          'day',
          now() at time zone 'UTC'
        ) - interval '29 days'
      ) at time zone 'UTC'

    GROUP BY 1

    ORDER BY 1 DESC
  `;
}

// --------------------------------------------------
// Summary metric card
// --------------------------------------------------

function Metric({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <article className="min-w-0 rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">

      <p className="text-sm font-medium text-zinc-500">
        {label}
      </p>

      <p className="mt-2 break-words text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
        {value.toLocaleString("en-US")}
      </p>

    </article>
  );
}

// --------------------------------------------------
// Secondary statistic row
// --------------------------------------------------

function StatisticRow({
  label,
  value,
}: {
  label: string;
  value: number | string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-zinc-100 py-3 last:border-0">

      <dt className="text-sm text-zinc-600">
        {label}
      </dt>

      <dd className="shrink-0 text-right text-sm font-semibold tabular-nums text-zinc-900">
        {typeof value === "number"
          ? value.toLocaleString("en-US")
          : value}
      </dd>

    </div>
  );
}

// --------------------------------------------------
// Customer report request card
// --------------------------------------------------

function RequestCard({
  item,
}: {
  item: ReportRequestRow;
}) {
  return (
    <article className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">

      <div className="flex flex-wrap items-start justify-between gap-3">

        <div className="min-w-0">

          <h3 className="font-bold text-zinc-900">
            {item.name || "Anonymous customer"}
          </h3>

          <p className="mt-2 break-all font-mono text-xs text-zinc-500">
            {item.public_reference}
          </p>

        </div>

        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            STATUS_STYLES[item.status] ??
            "bg-zinc-100 text-zinc-600"
          }`}
        >
          {STATUS_LABELS[item.status] ??
            item.status}
        </span>

      </div>

      <dl className="mt-4 grid gap-4 border-t border-zinc-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">

        <div>
          <dt className="text-xs text-zinc-500">
            ATS score
          </dt>

          <dd className="mt-1 font-bold text-zinc-900">
            {formatScore(item.score)}
          </dd>
        </div>

        <div>
          <dt className="text-xs text-zinc-500">
            Career profile
          </dt>

          <dd className="mt-1 text-sm font-medium">
            {levelLabel(item.level)}
          </dd>
        </div>

        <div>
          <dt className="text-xs text-zinc-500">
            Target job market
          </dt>

          <dd className="mt-1 text-sm font-medium">
            {countryLabel(item.market)}
          </dd>
        </div>

        <div>
          <dt className="text-xs text-zinc-500">
            Billing country
          </dt>

          <dd className="mt-1 text-sm font-medium">
            {countryLabel(item.billing_country)}
          </dd>
        </div>

        <div>
          <dt className="text-xs text-zinc-500">
            WhatsApp number
          </dt>

          <dd className="mt-1 break-all text-sm font-medium">
            {item.phone_number || "Not collected"}
          </dd>
        </div>

        <div>
          <dt className="text-xs text-zinc-500">
            Redirect attempts
          </dt>

          <dd className="mt-1 text-sm font-medium">
            {item.redirect_count}
          </dd>
        </div>

        <div>
          <dt className="text-xs text-zinc-500">
            Requested at
          </dt>

          <dd className="mt-1 text-sm font-medium">
            {formatDate(item.created_at)}
          </dd>
        </div>

        <div>
          <dt className="text-xs text-zinc-500">
            Report expires
          </dt>

          <dd className="mt-1 text-sm font-medium">
            {formatDate(item.expires_at)}
          </dd>
        </div>

      </dl>

      <div className="mt-4 flex flex-wrap gap-3">

        <Link
          href={`/admin/reports/${item.id}`}
          prefetch={false}
          className="btn-secondary inline-flex"
        >
          View Complete Report
        </Link>

      </div>

    </article>
  );
}

// --------------------------------------------------
// Additional report information
// --------------------------------------------------

function AdditionalInformation({
  summary,
  activity,
}: {
  summary: ReportSummary;
  activity: DailyActivity[];
}) {
  return (
    <details className="group rounded-xl border border-zinc-200 bg-white">

      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 [&::-webkit-details-marker]:hidden">

        <div>

          <span className="block text-base font-bold text-zinc-900">
            Additional report information
          </span>

          <span className="mt-1 block text-xs text-zinc-500">
            Report statistics, retention and daily activity
          </span>

        </div>

        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="shrink-0 text-zinc-500 transition-transform group-open:rotate-180"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>

      </summary>

      <div className="space-y-5 border-t border-zinc-100 p-4 sm:p-5">

        {/* Secondary report statistics */}

        <div className="grid gap-4 lg:grid-cols-2">

          <section className="rounded-xl border border-zinc-200 p-4 sm:p-5">

            <h2 className="font-bold text-zinc-900">
              Additional statistics
            </h2>

            <dl className="mt-3">

              <StatisticRow
                label="Confirmed contacts"
                value={summary.confirmed_contacts}
              />

              <StatisticRow
                label="Reports without WhatsApp request"
                value={summary.without_request}
              />

              <StatisticRow
                label="Expiring within 24 hours"
                value={summary.expires_24_hours}
              />

              <StatisticRow
                label="Expired awaiting cleanup"
                value={summary.expired}
              />

              <StatisticRow
                label="Legacy emailed reports"
                value={summary.legacy_emailed}
              />

            </dl>

            <p className="mt-3 text-xs leading-relaxed text-zinc-500">
              Automated free report emails are
              discontinued. Confirmed contacts include
              requests whose reports have already
              been sent.
            </p>

          </section>

          {/* Retention policy */}

          <section className="rounded-xl border border-zinc-200 p-4 sm:p-5">

            <h2 className="font-bold text-zinc-900">
              Data retention policy
            </h2>

            <dl className="mt-3">

              <StatisticRow
                label="Unclaimed reports"
                value={`${RETENTION.unclaimedReportDays} days`}
              />

              <StatisticRow
                label="WhatsApp requested reports"
                value={`${RETENTION.whatsappReportDays} days`}
              />

              <StatisticRow
                label="Legacy emailed reports"
                value={`${RETENTION.emailedReportDays} days`}
              />

              <StatisticRow
                label="Delivered resume files"
                value={`${RETENTION.filesAfterDeliveryDays} days`}
              />

            </dl>

            <p className="mt-3 text-xs leading-relaxed text-zinc-500">
              Expired reports and their associated
              report request records are removed
              by scheduled cleanup.
            </p>

          </section>

        </div>

        {/* Daily activity */}

        <section className="rounded-xl border border-zinc-200 p-4 sm:p-5">

          <h2 className="font-bold text-zinc-900">
            Daily report activity
          </h2>

          <p className="mt-2 text-xs leading-relaxed text-zinc-500">
            Active retained reports grouped by
            creation date in UTC over the last
            30 calendar days.
          </p>

          {activity.length === 0 ? (

            <p className="mt-4 text-sm text-zinc-500">
              No retained report activity.
            </p>

          ) : (

            <div className="mt-4 overflow-x-auto">

              <table className="w-full text-left text-sm">

                <thead>

                  <tr className="border-b border-zinc-200 text-zinc-500">

                    <th className="py-3 pr-4">
                      Creation date
                    </th>

                    <th className="py-3 pr-4">
                      ATS reports
                    </th>

                    <th className="py-3">
                      Subsequently requested
                    </th>

                  </tr>

                </thead>

                <tbody>

                  {activity.map((item) => (

                    <tr
                      key={item.day}
                      className="border-b border-zinc-100 last:border-0"
                    >

                      <td className="py-3 pr-4">
                        {item.day}
                      </td>

                      <td className="py-3 pr-4 font-semibold">
                        {item.reports}
                      </td>

                      <td className="py-3 font-semibold">
                        {item.requested_reports}
                      </td>

                    </tr>

                  ))}

                </tbody>

              </table>

            </div>

          )}

        </section>

        {/* Privacy management */}

        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-200 p-4 sm:p-5">

          <div>

            <h2 className="font-bold text-zinc-900">
              Privacy management
            </h2>

            <p className="mt-1 text-xs text-zinc-500">
              Access protected personal data
              management tools.
            </p>

          </div>

          <Link
            href="/admin/privacy"
            prefetch={false}
            className="btn-secondary inline-flex"
          >
            Open privacy tools
          </Link>

        </section>

      </div>

    </details>
  );
}

// --------------------------------------------------
// Protected report management page
// --------------------------------------------------

async function ReportContent({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await assertAdmin();

  const params = await searchParams;

  const query = firstValue(params.q)
    .trim()
    .slice(0, 150);

  const rawStatus = firstValue(params.status);

  const status: RequestStatus | "" =
    STATUSES.includes(rawStatus as RequestStatus)
      ? (rawStatus as RequestStatus)
      : "";

  const rawPage = Number(
    firstValue(params.page) || "1"
  );

  const requestedPage =
    Number.isSafeInteger(rawPage) &&
    rawPage > 0
      ? Math.min(rawPage, 100000)
      : 1;

  try {
    const summary = await getReportSummary();

    const requests = await getRequests(
      query,
      status,
      requestedPage
    );

    const activity = await getDailyActivity();

    if (!summary) {
      throw new Error(
        "Report statistics unavailable."
      );
    }

    return (
      <main className="mx-auto min-h-screen max-w-7xl px-4 py-6 sm:px-6 lg:py-8">

        {/* Page header */}

        <Link
          href="/admin"
          prefetch={false}
          className="text-sm font-medium text-primary"
        >
          &larr; Admin dashboard
        </Link>

        <header className="mt-4 flex flex-wrap items-center justify-between gap-4">

          <div>

            <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
              Report management
            </h1>

            <p className="mt-1 text-sm text-zinc-500">
              Manage WhatsApp requests and
              free ATS report deliveries.
            </p>

          </div>

          <a
            href={pageUrl(
              query,
              status,
              requests.page
            )}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
          >

            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M20 7v5h-5" />
              <path d="M4 17v-5h5" />
              <path d="M6 7a8 8 0 0 1 13 2l1 3" />
              <path d="M18 17a8 8 0 0 1-13-2l-1-3" />
            </svg>

            Refresh

          </a>

        </header>

        {/* ========================================
            Six essential summary cards
            ======================================== */}

        <section
          aria-label="Report summary"
          className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-3"
        >

          <Metric
            label="Active ATS reports"
            value={summary.active}
          />

          <Metric
            label="WhatsApp requests"
            value={summary.requests}
          />

          <Metric
            label="Awaiting contact"
            value={summary.requested}
          />

          <Metric
            label="Awaiting report delivery"
            value={summary.awaiting_delivery}
          />

          <Metric
            label="Reports sent"
            value={summary.report_sent}
          />

          <Metric
            label="Paid conversions"
            value={summary.paid_conversions}
          />

        </section>

        {/* ========================================
            Report request management
            ======================================== */}

        <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">

          <h2 className="text-lg font-bold text-zinc-900">
            Free report requests
          </h2>

          <p className="mt-1 text-sm text-zinc-500">
            Find customers using their Report ID,
            name or WhatsApp number.
          </p>

          {/* Search and status filter */}

          <form
            method="get"
            action="/admin/reports"
            className="mt-4 grid gap-3 sm:grid-cols-[1fr_200px_auto_auto]"
          >

            <input
              type="search"
              name="q"
              defaultValue={query}
              maxLength={150}
              aria-label="Search report requests"
              placeholder="Report ID, name or phone"
              className="min-w-0 rounded-lg border border-zinc-200 bg-white px-4 py-3 text-sm outline-none focus:border-primary"
            />

            <select
              name="status"
              defaultValue={status}
              aria-label="Request status"
              className="min-w-0 rounded-lg border border-zinc-200 bg-white px-4 py-3 text-sm"
            >

              <option value="">
                All statuses
              </option>

              {STATUSES.map((value) => (

                <option
                  key={value}
                  value={value}
                >
                  {STATUS_LABELS[value]}
                </option>

              ))}

            </select>

            <button
              type="submit"
              className="btn-primary"
            >
              Search
            </button>

            <Link
              href="/admin/reports"
              prefetch={false}
              className="btn-secondary inline-flex items-center justify-center"
            >
              Reset
            </Link>

          </form>

          <p className="mt-4 text-sm text-zinc-500">
            {requests.total.toLocaleString("en-US")}{" "}
            matching requests
          </p>

          {/* Report request list */}

          {requests.rows.length === 0 ? (

            <div className="mt-4 rounded-xl border border-dashed border-zinc-200 p-8 text-center">

              <p className="font-semibold text-zinc-700">
                No report requests found
              </p>

              <p className="mt-2 text-sm text-zinc-500">
                Try another Report ID or change
                the status filter.
              </p>

            </div>

          ) : (

            <div className="mt-4 space-y-3">

              {requests.rows.map((item) => (

                <RequestCard
                  key={item.id}
                  item={item}
                />

              ))}

            </div>

          )}

          {/* Pagination */}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-4">

            <p className="text-sm text-zinc-500">
              Page {requests.page} of{" "}
              {requests.totalPages}
            </p>

            <div className="flex gap-3">

              {requests.page > 1 && (

                <Link
                  href={pageUrl(
                    query,
                    status,
                    requests.page - 1
                  )}
                  prefetch={false}
                  className="btn-secondary inline-flex"
                >
                  Previous
                </Link>

              )}

              {requests.page < requests.totalPages && (

                <Link
                  href={pageUrl(
                    query,
                    status,
                    requests.page + 1
                  )}
                  prefetch={false}
                  className="btn-secondary inline-flex"
                >
                  Next
                </Link>

              )}

            </div>

          </div>

          <p className="mt-4 text-xs leading-relaxed text-zinc-500">
            A WhatsApp redirect does not confirm
            that a message was sent. Customer
            contact and report delivery must
            be confirmed by an executive.
          </p>

        </section>

        {/* ========================================
            Collapsed secondary information
            ======================================== */}

        <section className="mt-5">

          <AdditionalInformation
            summary={summary}
            activity={activity}
          />

        </section>

        {/* Footer */}

        <footer className="mt-5 space-y-1 border-t border-zinc-200 py-4 text-xs leading-relaxed text-zinc-500">

          <p>
            Report statistics cover active retained
            records, not lifetime usage.
          </p>

          <p>
            Paid conversions count report requests
            linked to recorded paid orders.
            Test payments may be included.
            Payment totals are not independently
            reconciled with bank settlements.
          </p>

        </footer>

      </main>
    );

  } catch {
    console.error(
      "Admin report management unavailable."
    );

    return (
      <main className="mx-auto max-w-4xl px-6 py-10">

        <Link
          href="/admin"
          prefetch={false}
          className="text-sm text-primary"
        >
          &larr; Admin dashboard
        </Link>

        <div
          role="alert"
          className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5"
        >

          <h1 className="text-lg font-bold text-red-800">
            Report management unavailable
          </h1>

          <p className="mt-2 text-sm text-red-700">
            Unable to retrieve report information.
            Please refresh and try again.
          </p>

          <a
            href="/admin/reports"
            className="mt-3 inline-flex text-sm font-semibold text-red-800 underline"
          >
            Try again
          </a>

        </div>

      </main>
    );
  }
}

// --------------------------------------------------
// Page entry point
// --------------------------------------------------

export default function AdminReportsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense
      fallback={
        <p
          className="p-10 text-center text-sm text-zinc-500"
          role="status"
        >
          Loading report management...
        </p>
      }
    >
      <ReportContent
        searchParams={searchParams}
      />
    </Suspense>
  );
}
