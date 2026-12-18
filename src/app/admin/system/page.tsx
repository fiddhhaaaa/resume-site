import { Suspense } from "react";
import AdminStripeDiagnostics from "@/components/AdminStripeDiagnostics";
import AdminRazorpayDiagnostics from "@/components/AdminRazorpayDiagnostics";
import type { Metadata } from "next";

import { assertAdmin } from "@/lib/admin-guard";

import {
  getAdminSystemStatus,
} from "@/lib/admin/system";

export const metadata: Metadata = {
  title: "Admin system monitoring",
  robots: {
    index: false,
    follow: false,
  },
  referrer: "no-referrer",
};

function StatusRow({
  label,
  available,
  positive = "Available",
  negative = "Unavailable",
}: {
  label: string;
  available: boolean;
  positive?: string;
  negative?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-zinc-100 py-3 last:border-0">

      <span className="text-sm text-zinc-600">
        {label}
      </span>

      <span
        className={
          "rounded-full px-3 py-1 text-xs font-semibold " +
          (
            available
              ? "bg-green-50 text-green-700"
              : "bg-amber-50 text-amber-700"
          )
        }
      >
        {available ? positive : negative}
      </span>

    </div>
  );
}

function ValueRow({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 py-3 last:border-0">

      <span className="text-sm text-zinc-600">
        {label}
      </span>

      <span className="break-all text-sm font-semibold text-zinc-900">
        {value}
      </span>

    </div>
  );
}

async function SystemContent() {
  await assertAdmin();

  const data = await getAdminSystemStatus();

  const tables = data.database.tables;

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-10 sm:px-6">

      <a
        href="/admin"
        className="text-sm font-medium text-primary"
      >
        &larr; Admin dashboard
      </a>

      <header className="mt-6 flex flex-wrap items-end justify-between gap-4">

        <div>

          <p className="section-label">
            SYSTEM ADMINISTRATION
          </p>

          <h1 className="mt-2 text-3xl font-extrabold text-zinc-900">
            System monitoring
          </h1>

          <p className="mt-2 text-sm text-zinc-500">
            Database connectivity, engine
            versions and configuration checks.
          </p>

        </div>

        <a
          href="/admin/system"
          className="btn-secondary inline-flex"
        >
          Refresh status
        </a>

      </header>

      <div className="mt-8 grid gap-5 lg:grid-cols-2">

        <AdminStripeDiagnostics />

        <AdminRazorpayDiagnostics />

        <section className="premium-card p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Application database connectivity
          </h2>

          <div className="mt-4">

            <StatusRow
              label="Application database connection"
              available={
                data.database.status ===
                "connected"
              }
              positive="Connected"
            />

            <ValueRow
              label="Health query duration"
              value={
                data.database.queryDurationMs === null
                  ? "Unavailable"
                  : String(
                      data.database.queryDurationMs
                    ) + " ms"
              }
            />

          </div>

          <p className="mt-4 text-xs text-zinc-500">
            Query duration includes connection
            initialization when necessary.
            It is not resume analysis latency.
          </p>

        </section>

        <section className="premium-card p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Occupational knowledge database
          </h2>

          <div className="mt-4">
            <StatusRow
              label="Knowledge database connection"
              available={
                data.knowledgeDatabase.status === "connected"
              }
              positive="Connected"
            />

            <ValueRow
              label="Health query duration"
              value={
                data.knowledgeDatabase.queryDurationMs === null
                  ? "Unavailable"
                  : String(
                      data.knowledgeDatabase.queryDurationMs
                    ) + " ms"
              }
            />

            <ValueRow
              label="Expected knowledge tables"
              value={
                data.knowledgeDatabase.status === "connected"
                  ? String(data.knowledgeDatabase.availableTables)
                    + " / "
                    + String(data.knowledgeDatabase.expectedTables)
                  : "Unavailable"
              }
            />

            <StatusRow
              label="Knowledge table read privileges"
              available={data.knowledgeDatabase.readable}
            />

            <StatusRow
              label="Default read-only transactions"
              available={data.knowledgeDatabase.readOnly}
              positive="Enabled"
              negative="Not verified"
            />
          </div>

          <p className="mt-4 text-xs text-zinc-500">
            Checks connectivity, table availability
            and configured access. Does not establish
            data completeness or full write isolation.
          </p>

        </section>

        <section className="premium-card p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Engine versions
          </h2>

          <div className="mt-4">

            <ValueRow
              label="Resume scoring engine"
              value={data.engines.scoring}
            />

            <ValueRow
              label="Occupational engine"
              value={data.engines.occupational}
            />

            <ValueRow
              label="Configured knowledge version"
              value={data.engines.knowledge}
            />

          </div>

          <p className="mt-4 text-xs leading-relaxed text-zinc-500">
            Configured versions do not establish
            benchmark accuracy or knowledge
            import completeness.
          </p>

        </section>

        <section className="premium-card p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Database tables
          </h2>

          {tables === null ? (
            <p className="mt-4 text-sm text-zinc-500">
              Table checks unavailable.
            </p>
          ) : (
            <div className="mt-4">

              <StatusRow
                label="Resume reports"
                available={tables.reports}
              />

              <StatusRow
                label="Customer leads"
                available={tables.leads}
              />

              <StatusRow
                label="Orders"
                available={tables.orders}
              />

              <StatusRow
                label="Rate limiting"
                available={tables.rateEvents}
              />

              <StatusRow
                label="Scoring cache"
                available={tables.scoringCache}
              />

              <StatusRow
                label="Cache report associations"
                available={
                  tables.scoringCacheReports
                }
              />

            </div>
          )}

        </section>

        <section className="premium-card p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Configuration
          </h2>

          <div className="mt-4">

            <StatusRow
              label="Admin credentials"
              available={
                data.configuration.adminCredentials
              }
              positive="Configured"
              negative="Missing"
            />

            <StatusRow
              label="Website URL"
              available={
                data.configuration.siteUrl
              }
              positive="Configured"
              negative="Missing"
            />

            <StatusRow
              label="Application database URL"
              available={
                data.configuration.databaseUrl
              }
              positive="Configured"
              negative="Missing"
            />

            <StatusRow
              label="Knowledge database URL"
              available={
                data.configuration.knowledgeDatabaseUrl
              }
              positive="Configured"
              negative="Missing"
            />

            <StatusRow
              label="Scheduled cleanup secret"
              available={
                data.configuration.cronSecret
              }
              positive="Configured"
              negative="Missing"
            />

            <StatusRow
              label="Rate limiting secret"
              available={
                data.configuration.rateSalt
              }
              positive="Configured"
              negative="Missing"
            />

            <StatusRow
              label="Turnstile secret"
              available={
                data.configuration.turnstileSecret
              }
              positive="Configured"
              negative="Missing"
            />

          </div>

          <p className="mt-4 text-xs text-zinc-500">
            Configuration checks confirm
            presence only, not validity.
            Secret values are never displayed.
          </p>

        </section>

        <section className="premium-card p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Retention configuration
          </h2>

          <div className="mt-4">

            <ValueRow
              label="Unclaimed reports"
              value={
                String(
                  data.retention.unclaimedReportDays
                ) + " days"
              }
            />

            <ValueRow
              label="Emailed reports"
              value={
                String(
                  data.retention.emailedReportDays
                ) + " days"
              }
            />

            <ValueRow
              label="WhatsApp reports"
              value={
                String(
                  data.retention.whatsappReportDays
                ) + " days"
              }
            />

            <ValueRow
              label="Unpaid order review threshold"
              value={
                String(
                  data.retention.unpaidOrderDays
                ) + " days"
              }
            />

            <ValueRow
              label="Delivered resume files"
              value={
                String(
                  data.retention.filesAfterDeliveryDays
                ) + " days"
              }
            />

            <ValueRow
              label="Scoring cache retention"
              value={
                String(
                  data.retention.scoringCacheHours
                ) + " hours"
              }
            />

          </div>

        </section>

        <section className="premium-card p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Monitoring limitations
          </h2>

          <div className="mt-4">

            <ValueRow
              label="Last scheduled cleanup"
              value="Not tracked"
            />

            <ValueRow
              label="Parser failure rate"
              value="Not tracked"
            />

            <ValueRow
              label="Scoring failure rate"
              value="Not tracked"
            />

            <ValueRow
              label="Knowledge import verification"
              value="Not checked"
            />

            <ValueRow
              label="Overall relevance score"
              value="Calibration pending"
            />

          </div>

        </section>

      </div>

      <p className="mt-6 text-xs text-zinc-500">
        Last checked: {data.checkedAt}
      </p>

    </main>
  );
}

export default function AdminSystemPage() {
  return (
    <Suspense
      fallback={
        <p className="p-10 text-center text-sm text-zinc-500">
          Checking system status...
        </p>
      }
    >
      <SystemContent />
    </Suspense>
  );
}