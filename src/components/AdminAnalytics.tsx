import type {
  AdminAnalytics as Analytics,
} from "@/lib/admin/types";

import {
  formatMetric,
  percentage,
} from "@/lib/admin/metrics";

function MetricCard({
  label,
  value,
  description,
}: {
  label: string;
  value: string;
  description: string;
}) {
  return (
    <article className="premium-card p-5">

      <p className="text-sm font-medium text-zinc-500">
        {label}
      </p>

      <p className="mt-3 text-3xl font-extrabold tracking-tight text-zinc-900">
        {value}
      </p>

      <p className="mt-2 text-xs leading-relaxed text-zinc-500">
        {description}
      </p>

    </article>
  );
}

function MetricRow({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-zinc-100 py-3 last:border-0">

      <span className="text-sm text-zinc-600">
        {label}
      </span>

      <span className="text-sm font-bold tabular-nums text-zinc-900">
        {formatMetric(value)}
      </span>

    </div>
  );
}

function DistributionRow({
  label,
  value,
  total,
  color,
}: {
  label: string;
  value: number;
  total: number;
  color: string;
}) {
  const share =
    percentage(value, total);

  return (
    <div className="space-y-2">

      <div className="flex items-center justify-between gap-3">

        <span className="text-sm font-medium text-zinc-600">
          {label}
        </span>

        <span className="text-sm font-semibold text-zinc-900">
          {formatMetric(value)}
          {" "}
          <span className="font-normal text-zinc-500">
            ({share === null
              ? "N/A"
              : formatMetric(share, "%")})
          </span>
        </span>

      </div>

      <div className="h-2 overflow-hidden rounded-full bg-zinc-100">

        <div
          className={
            "h-full rounded-full " +
            color
          }
          style={{
            width:
              String(share ?? 0) + "%",
          }}
        />

      </div>

    </div>
  );
}

export default function AdminAnalytics({
  data,
}: {
  data: Analytics;
}) {
  const {
    reports,
    quality,
    career,
    market,
    occupational,
    integrity,
  } = data;

  return (
    <section className="mt-8 space-y-6">

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">

        <MetricCard
          label="Active resume reports"
          value={formatMetric(reports.active)}
          description="Unexpired reports currently retained."
        />

        <MetricCard
          label="Average quality score"
          value={formatMetric(
            quality.averageScore,
            "/100"
          )}
          description="Average of valid resume quality scores."
        />

        <MetricCard
          label="Reports emailed"
          value={formatMetric(reports.emailed)}
          description="Retained reports with a recorded successful send."
        />

        <MetricCard
          label="Email conversion"
          value={formatMetric(
            reports.emailConversionRate,
            "%"
          )}
          description="Emailed reports divided by active reports."
        />

      </div>

      <div className="grid gap-5 lg:grid-cols-2">

        <article className="premium-card p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Resume quality distribution
          </h2>

          <p className="mt-1 text-xs text-zinc-500">
            Based on reports with valid quality scores.
          </p>

          <div className="mt-6 space-y-5">

            <DistributionRow
              label="Strong (80–100)"
              value={quality.strong}
              total={quality.scored}
              color="bg-green-500"
            />

            <DistributionRow
              label="Needs work (60–79)"
              value={quality.fair}
              total={quality.scored}
              color="bg-amber-500"
            />

            <DistributionRow
              label="Needs a lot of work (0–59)"
              value={quality.poor}
              total={quality.scored}
              color="bg-red-500"
            />

          </div>

          <div className="mt-5">

            <MetricRow
              label="Valid scores"
              value={quality.scored}
            />

            <MetricRow
              label="Unavailable scores"
              value={quality.unavailable}
            />

          </div>

        </article>

        <article className="premium-card p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Report activity
          </h2>

          <div className="mt-4">

            <MetricRow
              label="Active reports from last 24 hours"
              value={reports.last24Hours}
            />

            <MetricRow
              label="Active reports from last 7 days"
              value={reports.last7Days}
            />

            <MetricRow
              label="Emailed reports"
              value={reports.emailed}
            />

            <MetricRow
              label="Not yet emailed"
              value={reports.unemailed}
            />

            <MetricRow
              label="Expired reports awaiting cleanup"
              value={reports.expired}
            />

          </div>

        </article>

        <article className="premium-card p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Career level
          </h2>

          <div className="mt-5 space-y-5">

            <DistributionRow
              label="Fresher"
              value={career.fresher}
              total={reports.active}
              color="bg-purple-500"
            />

            <DistributionRow
              label="Experienced"
              value={career.experienced}
              total={reports.active}
              color="bg-indigo-500"
            />

            <MetricRow
              label="Unknown"
              value={career.unknown}
            />

          </div>

        </article>

        <article className="premium-card p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Target market
          </h2>

          <div className="mt-5 space-y-5">

            <DistributionRow
              label="India"
              value={market.india}
              total={reports.active}
              color="bg-purple-500"
            />

            <DistributionRow
              label="United Arab Emirates"
              value={market.uae}
              total={reports.active}
              color="bg-indigo-500"
            />

            <MetricRow
              label="Unknown"
              value={market.unknown}
            />

          </div>

        </article>

      </div>

      <div className="grid gap-5 lg:grid-cols-3">

        <article className="premium-card p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Quality assessment
          </h2>

          <p className="mt-4 text-3xl font-extrabold text-zinc-900">
            {formatMetric(
              quality.averageCoverage,
              "%"
            )}
          </p>

          <p className="mt-1 text-xs text-zinc-500">
            Average recorded assessment coverage
          </p>

          <div className="mt-4">

            <MetricRow
              label="Complete"
              value={quality.complete}
            />

            <MetricRow
              label="Provisional"
              value={quality.provisional}
            />

            <MetricRow
              label="Legacy reports"
              value={quality.legacy}
            />

            <MetricRow
              label="Structure passed"
              value={quality.structurePassed}
            />

            <MetricRow
              label="Structure failed"
              value={quality.structureFailed}
            />

            <MetricRow
              label="Structure unavailable"
              value={quality.structureUnavailable}
            />

          </div>

        </article>

        <article className="premium-card p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Occupational analysis
          </h2>

          <div className="mt-4">

            <MetricRow
              label="Analysis completed"
              value={occupational.completed}
            />

            <MetricRow
              label="Role uncertain"
              value={occupational.uncertain}
            />

            <MetricRow
              label="Unavailable"
              value={occupational.unavailable}
            />

          </div>

          <p className="mt-4 text-xs leading-relaxed text-zinc-500">
            Role uncertainty is a subset of completed
            analyses. Completion does not guarantee
            confident role identification.
          </p>

          <p className="mt-3 text-xs leading-relaxed text-zinc-500">
            Overall occupational relevance scoring
            remains unavailable until calibration.
          </p>

        </article>

        <article className="premium-card p-6">

          <h2 className="text-lg font-bold text-zinc-900">
            Integrity assessment
          </h2>

          <div className="mt-4">

            <MetricRow
              label="Complete assessment"
              value={integrity.complete}
            />

            <MetricRow
              label="Partial assessment"
              value={integrity.partial}
            />

            <MetricRow
              label="Unavailable"
              value={integrity.unavailable}
            />

          </div>

          <p className="mt-4 text-xs leading-relaxed text-zinc-500">
            Assessment coverage does not indicate
            whether manipulation was detected.
            Unavailable assessments are not
            classified as clean.
          </p>

        </article>

      </div>

      <div className="rounded-xl border border-zinc-200 bg-white p-4">

        <p className="text-xs leading-relaxed text-zinc-500">
          Statistics describe currently retained,
          unexpired resume reports. They are not
          lifetime usage statistics or unique
          customer counts. Email conversion
          measures recorded sends, not confirmed
          inbox delivery.
        </p>

        <p className="mt-2 text-xs text-zinc-500">
          Generated: {data.generatedAt}
        </p>

      </div>

    </section>
  );
}