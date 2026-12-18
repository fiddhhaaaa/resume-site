import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";

import { assertAdmin } from "@/lib/admin-guard";
import { db } from "@/lib/db";

export const metadata: Metadata = {
  title: "ATS Reports",
  robots: {
    index: false,
    follow: false,
  },
  referrer: "no-referrer",
};

const PAGE_SIZE = 25;

const STATUSES = [
  "unclaimed",
  "requested",
  "contacted",
  "report_sent",
  "converted",
  "closed",
] as const;

type ReportStatus = (typeof STATUSES)[number];

type SearchParams = Promise<{
  q?: string | string[];
  status?: string | string[];
  page?: string | string[];
}>;

type ReportRow = {
  id: string;
  request_id: string | null;
  public_reference: string;
  name: string | null;
  phone_number: string | null;
  score: string | null;
  market: string | null;
  level: string | null;
  status: ReportStatus;
  created_at: string | Date;
  expires_at: string | Date;
};

const STATUS_LABELS: Record<
  ReportStatus,
  string
> = {
  unclaimed: "Not requested",
  requested: "Awaiting contact",
  contacted: "Awaiting delivery",
  report_sent: "Report sent",
  converted: "Converted",
  closed: "Closed",
};

const STATUS_STYLES: Record<
  ReportStatus,
  string
> = {
  unclaimed: "bg-zinc-100 text-zinc-600",
  requested: "bg-amber-50 text-amber-700",
  contacted: "bg-blue-50 text-blue-700",
  report_sent: "bg-emerald-50 text-emerald-700",
  converted: "bg-violet-50 text-violet-700",
  closed: "bg-zinc-100 text-zinc-600",
};

function firstValue(
  value: string | string[] | undefined
): string {
  return Array.isArray(value)
    ? value[0] ?? ""
    : value ?? "";
}

function formatDate(value: string | Date) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unavailable";
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatScore(value: string | null) {
  if (value === null || value.trim() === "") {
    return "—";
  }

  const score = Number(value);

  if (
    !Number.isFinite(score) ||
    score < 0 ||
    score > 100
  ) {
    return "—";
  }

  return `${Math.round(score)}/100`;
}

function scoreStyle(value: string | null) {
  if (value === null || value.trim() === "") {
    return "text-zinc-500";
  }

  const score = Number(value);

  if (
    !Number.isFinite(score) ||
    score < 0 ||
    score > 100
  ) {
    return "text-zinc-500";
  }

  if (score >= 80) {
    return "text-emerald-700";
  }

  if (score >= 60) {
    return "text-amber-700";
  }

  return "text-red-700";
}

function countryLabel(value: string | null) {
  if (value === "IN") return "India";
  if (value === "AE") return "UAE";

  return "—";
}

function pageUrl(
  query: string,
  status: string,
  page: number
) {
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

async function getReportCount() {
  const sql = db();

  const rows = await sql<
    { total: number }[]
  >`
    SELECT COUNT(*)::int AS total

    FROM public.reports r

    WHERE r.expires_at > now()
  `;

  return rows[0]?.total ?? 0;
}

async function getReports(
  query: string,
  status: ReportStatus | "",
  requestedPage: number
) {
  const sql = db();

  const counts = await sql<
    { total: number }[]
  >`
    SELECT COUNT(*)::int AS total

    FROM public.reports r

    LEFT JOIN public.report_requests rr
      ON rr.report_id = r.id

    LEFT JOIN public.leads l
      ON l.id = COALESCE(
        rr.lead_id,
        r.lead_id
      )

    WHERE r.expires_at > now()

      AND (
        ${status} = ''
        OR COALESCE(
          rr.status::text,
          'unclaimed'
        ) = ${status}
      )

      AND (
        ${query} = ''

        OR strpos(
          lower(r.public_reference),
          lower(${query})
        ) > 0

        OR strpos(
          lower(COALESCE(l.name, '')),
          lower(${query})
        ) > 0

        OR strpos(
          COALESCE(l.phone_number, ''),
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

  const rows = await sql<ReportRow[]>`
    SELECT
      r.id,

      rr.id AS request_id,

      r.public_reference,

      l.name,

      l.phone_number,

      r.result ->> 'total' AS score,

      r.meta ->> 'applyingTo' AS market,

      r.meta ->> 'level' AS level,

      COALESCE(
        rr.status::text,
        'unclaimed'
      ) AS status,

      r.created_at,

      r.expires_at

    FROM public.reports r

    LEFT JOIN public.report_requests rr
      ON rr.report_id = r.id

    LEFT JOIN public.leads l
      ON l.id = COALESCE(
        rr.lead_id,
        r.lead_id
      )

    WHERE r.expires_at > now()

      AND (
        ${status} = ''
        OR COALESCE(
          rr.status::text,
          'unclaimed'
        ) = ${status}
      )

      AND (
        ${query} = ''

        OR strpos(
          lower(r.public_reference),
          lower(${query})
        ) > 0

        OR strpos(
          lower(COALESCE(l.name, '')),
          lower(${query})
        ) > 0

        OR strpos(
          COALESCE(l.phone_number, ''),
          ${query}
        ) > 0
      )

    ORDER BY
      r.created_at DESC,
      r.id DESC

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

  const status: ReportStatus | "" =
    STATUSES.includes(rawStatus as ReportStatus)
      ? (rawStatus as ReportStatus)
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
    const [totalReports, reports] =
      await Promise.all([
        getReportCount(),
        getReports(
          query,
          status,
          requestedPage
        ),
      ]);

    return (
      <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">

        {/* Page heading */}

        <header className="mb-7 flex flex-wrap items-center justify-between gap-4">

          <div>
            <h1 className="text-3xl font-bold tracking-tight text-zinc-900">
              ATS Reports
            </h1>

            <p className="mt-1 text-sm text-zinc-500">
              View and manage free ATS resume
              reports.
            </p>
          </div>

          <a
            href={pageUrl(
              query,
              status,
              reports.page
            )}
            className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Refresh
          </a>

        </header>

        {/* Total reports */}

        <section className="mb-6 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">

          <p className="text-sm font-medium text-zinc-500">
            Total retained ATS reports
          </p>

          <p className="mt-2 text-4xl font-bold tracking-tight text-zinc-900">
            {totalReports.toLocaleString("en-US")}
          </p>

          <p className="mt-2 text-xs text-zinc-500">
            Includes requested and unclaimed
            reports that have not expired.
          </p>

        </section>

        {/* Reports table */}

        <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">

          <div className="border-b border-zinc-100 p-5">

            <h2 className="text-lg font-semibold text-zinc-900">
              All ATS reports
            </h2>

            <form
              method="get"
              action="/admin/reports"
              className="mt-4 grid gap-3 sm:grid-cols-[1fr_190px_auto_auto]"
            >

              <input
                type="search"
                name="q"
                defaultValue={query}
                maxLength={150}
                aria-label="Search ATS reports"
                placeholder="Search name, Report ID or phone..."
                className="min-w-0 rounded-lg border border-zinc-200 bg-white px-4 py-3 text-sm outline-none focus:border-primary"
              />

              <select
                name="status"
                defaultValue={status}
                aria-label="Report status"
                className="rounded-lg border border-zinc-200 bg-white px-4 py-3 text-sm"
              >

                <option value="">
                  All reports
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
                className="rounded-lg bg-zinc-900 px-5 py-3 text-sm font-semibold text-white hover:bg-zinc-800"
              >
                Search
              </button>

              <Link
                href="/admin/reports"
                prefetch={false}
                className="inline-flex items-center justify-center rounded-lg border border-zinc-200 px-4 py-3 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
              >
                Reset
              </Link>

            </form>

            <p className="mt-4 text-sm text-zinc-500">
              {reports.total.toLocaleString(
                "en-US"
              )}{" "}
              matching reports
            </p>

          </div>

          {reports.rows.length === 0 ? (

            <div className="p-12 text-center">

              <p className="font-semibold text-zinc-700">
                No reports found
              </p>

              <p className="mt-2 text-sm text-zinc-500">
                Try another search or change
                the selected status.
              </p>

            </div>

          ) : (

            <div className="overflow-x-auto">

              <table className="w-full min-w-[1000px] text-left text-sm">

                <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">

                  <tr>
                    <th className="px-5 py-4 font-semibold">
                      Customer
                    </th>

                    <th className="px-5 py-4 font-semibold">
                      ATS score
                    </th>

                    <th className="px-5 py-4 font-semibold">
                      Market
                    </th>

                    <th className="px-5 py-4 font-semibold">
                      Date
                    </th>

                    <th className="px-5 py-4 font-semibold">
                      Status
                    </th>

                    <th className="px-5 py-4 font-semibold">
                      Report
                    </th>
                  </tr>

                </thead>

                <tbody className="divide-y divide-zinc-100">

                  {reports.rows.map((item) => (

                    <tr
                      key={item.id}
                      className="hover:bg-zinc-50"
                    >

                      <td className="px-5 py-4">

                        <p className="font-semibold text-zinc-900">
                          {item.name ||
                            "Anonymous customer"}
                        </p>

                        <p className="mt-1 break-all font-mono text-xs text-zinc-500">
                          {item.public_reference}
                        </p>

                        {item.phone_number && (
                          <p className="mt-1 text-xs text-zinc-500">
                            {item.phone_number}
                          </p>
                        )}

                      </td>

                      <td className="whitespace-nowrap px-5 py-4">

                        <span
                          className={`font-bold ${scoreStyle(
                            item.score
                          )}`}
                        >
                          {formatScore(item.score)}
                        </span>

                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-zinc-700">

                        {countryLabel(item.market)}

                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-zinc-700">

                        {formatDate(
                          item.created_at
                        )}

                      </td>

                      <td className="px-5 py-4">

                        <span
                          className={`inline-flex whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${
                            STATUS_STYLES[
                              item.status
                            ] ??
                            "bg-zinc-100 text-zinc-600"
                          }`}
                        >
                          {STATUS_LABELS[
                            item.status
                          ] ?? item.status}
                        </span>

                      </td>

                      <td className="whitespace-nowrap px-5 py-4">

                        {item.request_id ? (

                          <Link
                            href={`/admin/reports/${item.request_id}`}
                            prefetch={false}
                            className="inline-flex rounded-lg border border-zinc-200 px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
                          >
                            View report
                          </Link>

                        ) : (

                          <span className="text-xs text-zinc-500">
                            Not requested
                          </span>

                        )}

                      </td>

                    </tr>

                  ))}

                </tbody>

              </table>

            </div>

          )}

          {/* Pagination */}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 p-5">

            <p className="text-sm text-zinc-500">
              Page {reports.page} of{" "}
              {reports.totalPages}
            </p>

            <div className="flex gap-3">

              {reports.page > 1 && (

                <Link
                  href={pageUrl(
                    query,
                    status,
                    reports.page - 1
                  )}
                  prefetch={false}
                  className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium hover:bg-zinc-50"
                >
                  Previous
                </Link>

              )}

              {reports.page <
                reports.totalPages && (

                <Link
                  href={pageUrl(
                    query,
                    status,
                    reports.page + 1
                  )}
                  prefetch={false}
                  className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium hover:bg-zinc-50"
                >
                  Next
                </Link>

              )}

            </div>

          </div>

        </section>

        {/* Retention information */}

        <footer className="mt-5 space-y-2 text-xs leading-relaxed text-zinc-500">

          <p>
            Report dates are displayed in UTC.
            Expired reports are excluded.
            Report totals represent retained
            records, not lifetime ATS usage.
          </p>

          <p>
            A WhatsApp redirect does not confirm
            customer contact or report delivery.
          </p>

          <Link
            href="/admin/privacy"
            prefetch={false}
            className="font-medium text-zinc-600 underline"
          >
            Privacy management
          </Link>

        </footer>

      </main>
    );

  } catch {

    console.error(
      "Admin ATS reports unavailable."
    );

    return (
      <main className="mx-auto max-w-5xl px-4 py-8">

        <h1 className="text-3xl font-bold text-zinc-900">
          ATS Reports
        </h1>

        <div
          role="alert"
          className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5"
        >

          <h2 className="font-semibold text-red-800">
            Unable to load ATS reports
          </h2>

          <p className="mt-2 text-sm text-red-700">
            Please refresh and try again.
          </p>

          <a
            href="/admin/reports"
            className="mt-4 inline-flex text-sm font-semibold text-red-800 underline"
          >
            Try again
          </a>

        </div>

      </main>
    );
  }
}

export default function AdminReportsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense
      fallback={
        <p
          role="status"
          className="p-10 text-center text-sm text-zinc-500"
        >
          Loading ATS reports...
        </p>
      }
    >
      <ReportContent
        searchParams={searchParams}
      />
    </Suspense>
  );
}