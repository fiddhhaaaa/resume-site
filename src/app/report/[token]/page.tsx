import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ResultsView from "@/components/ResultsView";
import { site } from "@/config/site";
import { db } from "@/lib/db";

import {
  createReportPresentation,
} from "@/lib/reports";

import type {
  ReportSource,
} from "@/lib/reports";

export const metadata: Metadata = {
  title: "Your resume report",
  robots: {
    index: false,
    follow: false,
  },
  referrer: "no-referrer",
};

async function Report({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) {
    notFound();
  }

  const sql = db();

  const rows = await sql<{ result: ReportSource }[]>`
    select result
    from reports
    where token = ${token}
      and lead_id is not null
      and expires_at > now()
    limit 1
  `;

  if (rows.length === 0) {
    notFound();
  }

  const result = rows[0].result;

  const report = createReportPresentation(result);

  const displayResult = {
    ...result,

    topIssues: report.recommendations
      .filter((recommendation) =>
        recommendation.category === "quality"
      )
      .map((recommendation) => ({
        module: recommendation.title,

        message: recommendation.message,

        lost:
          result.topIssues.find(
            (issue) =>
              issue.message === recommendation.message
          )?.lost ?? 0,
      })),
  };

  const additionalRecommendations =
    report.recommendations.filter(
      (recommendation) =>
        recommendation.category !== "quality"
    );

  return (
    <>
      <ResultsView
        result={displayResult}
        mode="full"
      />

      {additionalRecommendations.length > 0 && (
        <section className="mt-10">

          <p className="section-label">
            PERSONALIZED GUIDANCE
          </p>

          <h2 className="mt-2 text-2xl font-bold text-zinc-900">
            Additional recommendations
          </h2>

          <p className="mt-2 text-sm leading-relaxed text-zinc-500">
            Practical suggestions to strengthen your
            resume and present your experience clearly.
          </p>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">

            {additionalRecommendations.map(
              (recommendation) => (
                <article
                  key={recommendation.id}
                  className="premium-card min-w-0 p-5 sm:p-6"
                >
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                    {recommendation.category === "occupational"
                      ? "Career guidance"
                      : "Content improvement"}
                  </p>

                  <h3 className="mt-3 break-words text-base font-bold text-zinc-900">
                    {recommendation.title}
                  </h3>

                  <p className="mt-2 break-words text-sm leading-relaxed text-zinc-600">
                    {recommendation.message}
                  </p>

                </article>
              )
            )}

          </div>

        </section>
      )}

      <div className="mt-10 rounded-2xl border border-indigo-200 bg-indigo-50 p-6 text-center">

        <h2 className="text-xl font-bold">
          Want a professional to fix it?
        </h2>

        <p className="mt-1 text-sm text-gray-700">
          A writer rewrites your resume so it reads
          well for people and for software.
        </p>

        <a
          href="/#pricing"
          className="mt-4 inline-block rounded-lg bg-indigo-600 px-6 py-3 font-semibold text-white"
        >
          See the resume rewrite
        </a>

        <p className="mt-4 text-sm">
          <a
            href="/#check"
            className="text-indigo-600 underline"
          >
            Check another resume
          </a>
        </p>

      </div>
    </>
  );
}

export default function ReportPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">

      <a
        href="/"
        className="text-sm text-indigo-600"
      >
        &larr; {site.name}
      </a>

      <Suspense
        fallback={
          <p className="mt-10 text-gray-500">
            Loading your report...
          </p>
        }
      >
        <Report params={params} />
      </Suspense>

    </main>
  );
}