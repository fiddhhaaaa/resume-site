import { Suspense } from "react";
import type { Metadata } from "next";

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

type ReportSummary = {
  active: number;
  expired: number;
  claimed: number;
  unclaimed: number;
  emailed: number;
  total_sends: number;
  expires_24_hours: number;
  expires_7_days: number;
};

type DailyActivity = {
  day: string;
  reports: number;
  emailed: number;
};

async function getReportSummary() {
  const sql = db();

  const rows = await sql<ReportSummary[]>`
    select
      count(*) filter (
        where expires_at > now()
      )::int as active,

      count(*) filter (
        where expires_at <= now()
      )::int as expired,

      count(*) filter (
        where expires_at > now()
        and lead_id is not null
      )::int as claimed,

      count(*) filter (
        where expires_at > now()
        and lead_id is null
      )::int as unclaimed,

      count(*) filter (
        where expires_at > now()
        and emailed_at is not null
      )::int as emailed,

      coalesce(
        sum(send_count) filter (
          where expires_at > now()
        ),
        0
      )::int as total_sends,

      count(*) filter (
        where expires_at > now()
        and expires_at <=
          now() + interval '24 hours'
      )::int as expires_24_hours,

      count(*) filter (
        where expires_at > now()
        and expires_at <=
          now() + interval '7 days'
      )::int as expires_7_days

    from public.reports
  `;

  return rows[0];
}

async function getDailyActivity() {
  const sql = db();

  return await sql<DailyActivity[]>`
    select
      to_char(
        created_at at time zone 'UTC',
        'YYYY-MM-DD'
      ) as day,

      count(*)::int as reports,

      count(*) filter (
        where emailed_at is not null
      )::int as emailed

    from public.reports

    where expires_at > now()

      and created_at >=
        date_trunc(
          'day',
          now() at time zone 'UTC'
        ) at time zone 'UTC'
        - interval '29 days'

    group by 1

    order by 1 desc
  `;
}

function Metric({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <article className="premium-card p-5">
      <p className="text-sm text-zinc-500">
        {label}
      </p>

      <p className="mt-3 text-3xl font-extrabold text-zinc-900">
        {value.toLocaleString("en-US")}
      </p>
    </article>
  );
}

async function ReportContent() {
  await assertAdmin();

  try {
    const summary = await getReportSummary();
    const activity = await getDailyActivity();

    if (!summary) {
      throw new Error(
        "Report statistics unavailable."
      );
    }

    return (
      <main className="mx-auto min-h-screen max-w-7xl px-4 py-10 sm:px-6">

        <a
          href="/admin"
          className="text-sm font-medium text-primary"
        >
          &larr; Admin dashboard
        </a>

        <header className="mt-6">
          <p className="section-label">
            REPORT ADMINISTRATION
          </p>

          <h1 className="mt-2 text-3xl font-extrabold text-zinc-900">
            Report management
          </h1>

          <p className="mt-2 text-sm text-zinc-500">
            Monitor report activity, email
            requests and data retention.
          </p>
        </header>

        <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">

          <Metric
            label="Active reports"
            value={summary.active}
          />

          <Metric
            label="Claimed reports"
            value={summary.claimed}
          />

          <Metric
            label="Unclaimed reports"
            value={summary.unclaimed}
          />

          <Metric
            label="Reports emailed"
            value={summary.emailed}
          />

          <Metric
            label="Recorded email sends"
            value={summary.total_sends}
          />

          <Metric
            label="Expiring within 24 hours"
            value={summary.expires_24_hours}
          />

          <Metric
            label="Expiring within 7 days"
            value={summary.expires_7_days}
          />

          <Metric
            label="Expired awaiting cleanup"
            value={summary.expired}
          />

        </section>

        <section className="premium-card mt-6 p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Data retention policy
          </h2>

          <div className="mt-4 space-y-3 text-sm text-zinc-600">

            <div className="flex justify-between gap-4 border-b border-zinc-100 pb-3">
              <span>Unclaimed reports</span>

              <strong>
                {RETENTION.unclaimedReportDays} days
              </strong>
            </div>

            <div className="flex justify-between gap-4 border-b border-zinc-100 pb-3">
              <span>Emailed reports</span>

              <strong>
                {RETENTION.emailedReportDays} days
              </strong>
            </div>

            <div className="flex justify-between gap-4">
              <span>Delivered resume files</span>

              <strong>
                {RETENTION.filesAfterDeliveryDays} days
              </strong>
            </div>

          </div>

          <p className="mt-4 text-xs leading-relaxed text-zinc-500">
            Expired reports are removed by
            scheduled cleanup. Expiration
            counts are not evidence that
            cleanup has failed.
          </p>

        </section>

        <section className="premium-card mt-6 p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Daily report activity
          </h2>

          <p className="mt-2 text-xs text-zinc-500">
            Active reports grouped by creation
            date in UTC, covering the last
            30 calendar days.
          </p>

          {activity.length === 0 ? (
            <p className="mt-6 text-sm text-zinc-500">
              No retained report activity.
            </p>
          ) : (
            <div className="mt-5 overflow-x-auto">

              <table className="w-full text-left text-sm">

                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500">

                    <th className="py-3 pr-4">
                      Creation date
                    </th>

                    <th className="py-3 pr-4">
                      Reports
                    </th>

                    <th className="py-3">
                      Subsequently emailed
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
                        {item.emailed}
                      </td>

                    </tr>
                  ))}

                </tbody>

              </table>

            </div>
          )}

        </section>

        <section className="premium-card mt-6 p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Privacy management
          </h2>

          <p className="mt-2 text-sm text-zinc-500">
            Process personal data deletion
            requests through the existing
            protected privacy tool.
          </p>

          <a
            href="/admin/privacy"
            className="btn-secondary mt-4 inline-flex"
          >
            Open privacy tools
          </a>

        </section>

        <p className="mt-6 text-xs leading-relaxed text-zinc-500">
          These statistics describe retained
          reports, not lifetime usage.
          Recorded email sends do not
          establish inbox delivery.
          Expiration windows overlap.
        </p>

      </main>
    );
  } catch {
    console.error(
      "Admin report management unavailable."
    );

    return (
      <main className="mx-auto max-w-4xl px-6 py-10">

        <a
          href="/admin"
          className="text-sm text-primary"
        >
          &larr; Admin dashboard
        </a>

        <h1 className="mt-6 text-xl font-bold">
          Report management unavailable
        </h1>

        <p className="mt-2 text-sm text-zinc-500">
          Please refresh and try again.
        </p>

      </main>
    );
  }
}

export default function AdminReportsPage() {
  return (
    <Suspense
      fallback={
        <p className="p-10 text-center text-sm text-zinc-500">
          Loading report management...
        </p>
      }
    >
      <ReportContent />
    </Suspense>
  );
}