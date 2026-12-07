import type {
  CheckResult,
} from "@/lib/scoring/types";

import {
  presentReportQuality,
  presentQualityModules,
} from "@/lib/reports/quality";

import type {
  ReportQuality,
  ReportQualityModule,
  ResumeReportPreview,
} from "@/lib/reports/types";

const BAND = {
  good: {
    label: "Strong",
    heading: "Strong foundation",
    description:
      "Your resume has a solid foundation. Explore the recommendations to improve it further.",
    ring: "stroke-purple-400",
    chip:
      "border-green-200 bg-green-50 text-green-700",
  },

  fair: {
    label: "Needs work",
    heading: "Room for improvement",
    description:
      "Your resume has opportunities for improvement. Focus on the priority recommendations below.",
    ring: "stroke-amber-400",
    chip:
      "border-amber-200 bg-amber-50 text-amber-700",
  },

  poor: {
    label: "Needs a lot of work",
    heading: "Let's strengthen your resume",
    description:
      "Several areas need attention. Start with the most important issues identified in your analysis.",
    ring: "stroke-red-400",
    chip:
      "border-red-200 bg-red-50 text-red-700",
  },

  unavailable: {
    label: "Unavailable",
    heading: "Assessment unavailable",
    description:
      "A reliable resume quality score could not be displayed.",
    ring: "stroke-zinc-400",
    chip:
      "border-zinc-200 bg-zinc-50 text-zinc-700",
  },
} as const;

type DashboardResult = CheckResult & {
  dashboard?: ResumeReportPreview;
};

type IconName =
  | "chart"
  | "check"
  | "warning"
  | "info"
  | "file"
  | "lock"
  | "refresh"
  | "sparkles"
  | "arrow"
  | "close"
  | "target";

function Icon({
  name,
  className = "h-5 w-5",
}: {
  name: IconName;
  className?: string;
}) {
  const paths: Record<
    IconName,
    React.ReactNode
  > = {
    chart: (
      <>
        <path d="M3 3v18h18" />
        <path d="m7 14 4-4 4 3 6-8" />
      </>
    ),

    check: (
      <path d="m5 12 4 4L19 6" />
    ),

    warning: (
      <>
        <path d="M10.3 3.8 2.5 18a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 3.8a2 2 0 0 0-3.4 0Z" />
        <path d="M12 9v4M12 17h.01" />
      </>
    ),

    info: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5M12 7h.01" />
      </>
    ),

    file: (
      <>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
        <path d="M14 2v6h6M8 13h8M8 17h8" />
      </>
    ),

    lock: (
      <>
        <rect
          x="5"
          y="10"
          width="14"
          height="11"
          rx="2"
        />
        <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
      </>
    ),

    refresh: (
      <>
        <path d="M20 7v5h-5M4 17v-5h5" />
        <path d="M6 7a8 8 0 0 1 14 5M18 17a8 8 0 0 1-14-5" />
      </>
    ),

    sparkles: (
      <>
        <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z" />
        <path d="M5 2v4M3 4h4M20 18v4M18 20h4" />
      </>
    ),

    arrow: (
      <path d="M5 12h14m-7-7 7 7-7 7" />
    ),

    close: (
      <path d="m6 6 12 12M18 6 6 18" />
    ),

    target: (
      <>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="5" />
        <circle cx="12" cy="12" r="1" />
      </>
    ),
  };

  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

function ScoreRing({
  total,
  band,
}: {
  total: number | null;
  band: ReportQuality["band"];
}) {
  const R = 72;
  const C = 2 * Math.PI * R;

  const safeTotal =
    total !== null && Number.isFinite(total)
      ? Math.min(100, Math.max(0, total))
      : 0;

  const style = BAND[band ?? "unavailable"];

  return (
    <div className="relative mx-auto h-28 w-28 shrink-0 sm:h-40 sm:w-40 lg:h-48 lg:w-48">

      <svg
        viewBox="0 0 180 180"
        className="h-full w-full -rotate-90"
        role="img"
        aria-label={
          total === null
            ? "Resume quality score unavailable"
            : "Resume quality score " +
              total +
              " out of 100"
        }
      >
        <circle
          cx="90"
          cy="90"
          r={R}
          fill="none"
          strokeWidth="11"
          className="stroke-white/10"
        />

        {total !== null && (
          <circle
            cx="90"
            cy="90"
            r={R}
            fill="none"
            strokeWidth="11"
            strokeLinecap="round"
            strokeDasharray={
              String((safeTotal / 100) * C) +
              " " +
              String(C)
            }
            className={
              "score-ring-progress " +
              style.ring +
              " transition-all duration-1000"
            }
          />
        )}
      </svg>

      <div
        className="absolute inset-0 flex flex-col items-center justify-center"
        aria-hidden="true"
      >
        <span className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
          {total === null ? "—" : total}
        </span>

        <span className="mt-1 text-[8px] font-semibold tracking-wider text-purple-200 sm:text-[10px]">
          {total === null
            ? "UNAVAILABLE"
            : "OUT OF 100"}
        </span>
      </div>

    </div>
  );
}

function ModuleCard({
  m,
}: {
  m: ReportQualityModule;
}) {
  const denominator =
    m.assessedPoints ?? m.maximumPoints;

  const pct =
    m.points !== null && denominator > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              (m.points / denominator) * 100
            )
          )
        )
      : null;

  const performance =
    pct === null
      ? {
          label: "Assessment unavailable",
          bar: "bg-zinc-300",
          text: "text-zinc-500",
        }
      : pct >= 80
        ? {
            label: "Strong performance",
            bar: "bg-primary",
            text: "text-green-700",
          }
        : pct >= 50
          ? {
              label: "Room for improvement",
              bar: "bg-amber-400",
              text: "text-amber-700",
            }
          : {
              label: "Needs attention",
              bar: "bg-red-400",
              text: "text-red-600",
            };

  return (
    <article className="premium-card flex min-w-0 flex-col p-5 sm:p-6">

      <div className="flex items-start justify-between gap-3">

        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-lavender text-primary">
          <Icon
            name="chart"
            className="h-6 w-6"
          />
        </div>

        <div className="text-right">

          <span className="font-display text-3xl font-extrabold text-zinc-900">
            {pct === null ? "—" : pct}
          </span>

          {pct !== null && (
            <span className="ml-0.5 text-sm font-medium text-zinc-400">
              %
            </span>
          )}

          <p className="mt-1 text-xs text-zinc-500">
            {m.points === null
              ? "Not assessed"
              : m.points +
                " / " +
                denominator +
                " assessed points"}
          </p>

        </div>

      </div>

      <h3 className="mt-5 text-base font-bold text-zinc-900">
        {m.label}
      </h3>

      {pct !== null && (
        <div
          role="progressbar"
          aria-label={m.label + " performance"}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="mt-3 h-2 overflow-hidden rounded-full bg-purple-100"
        >
          <div
            className={
              "h-full rounded-full transition-all duration-700 " +
              performance.bar
            }
            style={{
              width: pct + "%",
            }}
          />
        </div>
      )}

      <p
        className={
          "mt-3 text-xs font-medium " +
          performance.text
        }
      >
        {m.status === "partial"
          ? "Partial assessment"
          : performance.label}
      </p>

      {m.coverage !== null && (
        <p className="mt-1 text-xs text-zinc-500">
          Assessment coverage: {m.coverage}%
        </p>
      )}

      {m.status === "partial" && (
        <p className="mt-2 text-xs leading-relaxed text-zinc-500">
          Performance is calculated using
          assessed criteria only.
        </p>
      )}

      {m.status === "legacy" && (
        <p className="mt-2 text-xs text-zinc-500">
          Earlier scoring version.
        </p>
      )}

      {m.issues.length > 0 && (
        <div className="mt-6 border-t border-zinc-100 pt-5">

          <div className="flex items-center gap-2">

            <Icon
              name="warning"
              className="h-4 w-4 text-red-500"
            />

            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-700">
              Areas to improve
            </h4>

          </div>

          <ul className="mt-4 space-y-3">

            {m.issues.map((issue, index) => (
              <li
                key={issue.message + "-" + index}
                className="flex items-start gap-2.5 text-sm"
              >

                <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-500">
                  <Icon
                    name="close"
                    className="h-3 w-3"
                  />
                </div>

                <div className="min-w-0 flex-1 leading-relaxed text-zinc-600">
                  {issue.message}

                  {issue.lost > 0 && (
                    <span className="ml-2 inline-block whitespace-nowrap rounded-md bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-600">
                      −{issue.lost} pts
                    </span>
                  )}
                </div>

              </li>
            ))}

          </ul>

        </div>
      )}

      {m.passed.length > 0 && (
        <div className="mt-6 border-t border-zinc-100 pt-5">

          <div className="flex items-center gap-2">

            <Icon
              name="check"
              className="h-4 w-4 text-green-600"
            />

            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-700">
              What looks good
            </h4>

          </div>

          <ul className="mt-4 space-y-3">

            {m.passed.map((item, index) => (
              <li
                key={item + "-" + index}
                className="flex items-start gap-2.5 text-sm leading-relaxed text-zinc-600"
              >

                <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-50 text-green-600">
                  <Icon
                    name="check"
                    className="h-3 w-3"
                  />
                </div>

                <span>{item}</span>

              </li>
            ))}

          </ul>

        </div>
      )}

      {m.tips.length > 0 && (
        <div className="mt-6 rounded-xl bg-lavender p-4">

          <div className="flex items-center gap-2">

            <Icon
              name="sparkles"
              className="h-4 w-4 text-primary"
            />

            <h4 className="text-xs font-bold uppercase tracking-wider text-primary">
              Improvement tips
            </h4>

          </div>

          <ul className="mt-3 space-y-3">

            {m.tips.map((tip, index) => (
              <li
                key={tip + "-" + index}
                className="flex items-start gap-2 text-sm leading-relaxed text-zinc-600"
              >

                <Icon
                  name="arrow"
                  className="mt-1 h-3.5 w-3.5 shrink-0 text-primary"
                />

                <span>{tip}</span>

              </li>
            ))}

          </ul>

        </div>
      )}

    </article>
  );
}

export default function ResultsView({
  result,
  mode = "full",
  lockedIssueCount = 0,
  onReset,
  afterScore,
}: {
  result: DashboardResult;
  mode?: "preview" | "full";
  lockedIssueCount?: number;
  onReset?: () => void;
  afterScore?: React.ReactNode;
}) {
  const preview = mode === "preview";

  const dashboard =
    preview ? result.dashboard : undefined;

  const quality =
    dashboard?.quality ??
    presentReportQuality(result);

  const band =
    BAND[quality.band ?? "unavailable"];


  const top = dashboard
    ? dashboard.visibleRecommendations
        .slice(0, 2)
        .map((item) => ({
          module: item.title,
          message: item.message,
        }))
    : preview
      ? result.topIssues.slice(0, 2)
      : result.topIssues;

  const requestedLockedCount =
    dashboard?.lockedRecommendationCount ??
    lockedIssueCount;

  const lockedCount =
    preview &&
    Number.isFinite(requestedLockedCount)
      ? Math.min(
          2,
          Math.max(
            0,
            Math.floor(requestedLockedCount)
          )
        )
      : 0;

  const modules =
    preview
      ? []
      : presentQualityModules(result);

  return (
    <section
      aria-live="polite"
      className="results-reveal mt-6 w-full min-w-0 text-left"
    >

      {/* DASHBOARD HEADER */}

      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">

        <div>

          <p className="section-label">
            YOUR PERSONALIZED RESUME REPORT
          </p>

          <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
            Let&apos;s make your resume stronger.
          </h2>

          <p className="mt-2 text-sm text-zinc-500">
            Your resume has been analyzed.
            Here&apos;s what we found.
          </p>

        </div>

        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-50 text-green-600">
          <Icon
            name="check"
            className="h-5 w-5"
          />
        </div>

      </div>

      {/* SCORE AND PRIORITY IMPROVEMENTS */}

      <div className="grid items-stretch gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">

        {/* QUALITY SCORE */}

        <div className="hero-dark flex min-w-0 flex-col overflow-hidden rounded-3xl p-6 shadow-lg sm:p-7">

          <div className="relative z-10 flex h-full flex-col items-center text-center">

            <p className="text-xs font-bold tracking-[0.12em] text-purple-300">
              RESUME QUALITY SCORE
            </p>

            <div className="my-7">

              <ScoreRing
                total={quality.score}
                band={quality.band}
              />

            </div>

            <span
              className={
                "inline-flex rounded-full border px-4 py-2 text-xs font-semibold " +
                band.chip
              }
            >
              {band.label}
            </span>

            <h3 className="mt-5 text-xl font-bold leading-tight text-white">
              {band.heading}
            </h3>

            <p className="mt-3 text-sm leading-relaxed text-zinc-300">
              {band.description}
            </p>

            <div className="mt-auto w-full pt-6">

              <div className="border-t border-white/15 pt-4">

                <p className="text-[11px] leading-relaxed text-zinc-400">
                  This is the Posting Global Resume
                  Quality Score, not a universal ATS
                  score. Actual employer systems vary.
                </p>

              </div>

            </div>

          </div>

        </div>

        {/* PRIORITY IMPROVEMENTS */}

        <div className="premium-card flex min-w-0 flex-col p-4 sm:p-6">

          <div className="flex items-center justify-between gap-3">

            <h3 className="text-lg font-bold tracking-tight text-zinc-900 sm:text-xl">
              Priority improvements
            </h3>

            <Icon
              name="target"
              className="h-5 w-5 shrink-0 text-primary"
            />

          </div>

          <div className="mt-2 flex items-center justify-between gap-2">

            <p className="text-sm text-zinc-500">
              Focus on these recommendations first.
            </p>

            {preview && (
              <span className="text-xs font-semibold text-primary">
                Preview
              </span>
            )}

          </div>

          {top.length > 0 ? (
            <ol className="mt-4 divide-y divide-zinc-100">

              {top.map((issue, index) => (
                <li
                  key={issue.module + "-" + index}
                  className="flex items-start gap-3 py-3.5"
                >

                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-lavender text-xs font-bold text-primary">
                    {String(index + 1).padStart(2, "0")}
                  </div>

                  <div className="min-w-0 flex-1">

                    <h4 className="break-words text-sm font-semibold text-zinc-900">
                      {issue.module}
                    </h4>

                    <p className="mt-1 break-words text-sm leading-relaxed text-zinc-500">
                      {issue.message}
                    </p>

                  </div>

                </li>
              ))}

            </ol>
          ) : (
            <div className="mt-4 rounded-xl border border-zinc-100 bg-zinc-50 p-4">

              <div className="flex items-center gap-2 text-zinc-700">

                <Icon
                  name="info"
                  className="h-5 w-5"
                />

                <p className="text-sm font-semibold">
                  No priority recommendations identified
                </p>

              </div>

              <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                No additional priority improvements
                were identified within the available
                assessment.
              </p>

            </div>
          )}

          {/* LOCKED PLACEHOLDERS */}

          {preview && lockedCount > 0 && (
            <div className="mt-2 space-y-2.5">

              {Array.from(
                { length: lockedCount },
                (_, index) => (
                  <div
                    key={index}
                    className="flex min-w-0 items-center gap-3 rounded-xl border border-zinc-100 bg-zinc-50 p-3"
                    aria-label={
                      "Recommendation " +
                      (top.length + index + 1) +
                      " locked"
                    }
                  >

                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-xs font-semibold text-zinc-400">
                      {String(
                        top.length + index + 1
                      ).padStart(2, "0")}
                    </div>

                    <div
                      aria-hidden="true"
                      className="pointer-events-none min-w-0 flex-1 select-none space-y-2 blur-[3px]"
                    >
                      <div className="h-2.5 w-[65%] rounded-full bg-zinc-400/70" />

                      <div className="h-2 w-[95%] rounded-full bg-zinc-300" />
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5 text-primary">

                      <Icon
                        name="lock"
                        className="h-4 w-4"
                      />

                      <span className="text-xs font-semibold">
                        Locked
                      </span>

                    </div>

                  </div>
                )
              )}

            </div>
          )}

          {preview && (
            <div className="mt-4 flex items-center justify-center gap-2 rounded-lg bg-lavender px-3 py-3">

              <Icon
                name="lock"
                className="h-4 w-4 shrink-0 text-primary"
              />

              <p className="text-center text-xs font-medium leading-relaxed text-primary">
                Unlock your complete analysis
                with the free email report.
              </p>

            </div>
          )}

        </div>

      </div>

      {/* EXISTING EMAIL REPORT FORM */}

      {afterScore && (
        <div className="mt-6">
          {afterScore}
        </div>
      )}

      {/* FULL REPORT MODULES */}

      {!preview && (
        <div className="mt-10">

          <p className="section-label">
            RESUME PERFORMANCE
          </p>

          <h3 className="mt-2 text-2xl font-bold text-zinc-900">
            Performance breakdown
          </h3>

          <p className="mt-2 text-sm leading-relaxed text-zinc-500">
            See how your resume performs across
            each assessed category.
          </p>

          {modules.length > 0 ? (
            <div className="mt-6 grid gap-4 sm:grid-cols-2">

              {modules.map((module) => (
                <ModuleCard
                  key={module.id}
                  m={module}
                />
              ))}

            </div>
          ) : (
            <p className="mt-5 text-sm text-zinc-500">
              Detailed module information is
              unavailable for this report.
            </p>
          )}

        </div>
      )}

      {/* RESET */}

      {onReset && (
        <div className="mt-8 text-center">

          <button
            type="button"
            onClick={onReset}
            className="btn-secondary"
          >

            <Icon
              name="refresh"
              className="h-4 w-4"
            />

            Check another resume

          </button>

          <p className="mt-3 text-xs text-zinc-400">
            Update your resume and check your
            progress.
          </p>

        </div>
      )}

    </section>
  );
}