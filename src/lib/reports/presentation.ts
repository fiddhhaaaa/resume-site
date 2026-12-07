import type {
  CheckResult,
} from "@/lib/scoring/types";

import type {
  OccupationalReport,
} from "@/lib/scoring/occupational";

import type {
  ManipulationResult,
} from "@/lib/manipulation";

import type {
  ReportRecommendation,
  ResumeReportPresentation,
  ResumeReportPreview,
} from "./types";

import {
  presentReportQuality,
  presentQualityModules,
} from "./quality";

import {
  presentOccupation,
  presentOccupationalRecommendations,
} from "./occupational";

import {
  presentIntegrity,
  presentIntegrityRecommendations,
} from "./integrity";

export const REPORT_PRESENTATION_VERSION =
  "1.0.0";

export type ReportSource =
  CheckResult & {
    occupational?: OccupationalReport;
    integrity?: ManipulationResult;
  };

const MAXIMUM_RECOMMENDATIONS = 30;

const PRIORITY_ORDER = {
  high: 3,
  medium: 2,
  low: 1,
} as const;

export function normalizeRecommendation(
  message: string
): string {
  return message
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/gu, " ")
    .trim()
    .replace(/[.!?]+$/gu, "")
    .trim();
}

export function presentQualityRecommendations(
  result: CheckResult
): ReportRecommendation[] {
  const recommendations: ReportRecommendation[] = [];

  for (
    const [index, issue] of
    (result.topIssues ?? []).entries()
  ) {
    if (!issue.message.trim()) {
      continue;
    }

    recommendations.push({
      id: "quality-issue-" + index,

      category: "quality",

      title: issue.module,

      message: issue.message,

      priority:
        issue.lost > 0
          ? "high"
          : "medium",
    });
  }

  for (const module of result.modules ?? []) {
    for (
      const [index, tip] of
      (module.tips ?? []).entries()
    ) {
      if (!tip.trim()) {
        continue;
      }

      recommendations.push({
        id:
          "quality-tip-" +
          module.id +
          "-" +
          index,

        category: "quality",

        title: module.label,

        message: tip,

        priority: "medium",
      });
    }
  }

  return recommendations;
}

export function finalizeReportRecommendations(
  recommendations:
    readonly ReportRecommendation[]
): ReportRecommendation[] {
  const sorted = [...recommendations].sort(
    (first, second) =>
      PRIORITY_ORDER[second.priority] -
      PRIORITY_ORDER[first.priority]
  );

  const seen = new Set<string>();

  const results: ReportRecommendation[] = [];

  for (const item of sorted) {
    const key =
      normalizeRecommendation(
        item.message
      );

    if (!key || seen.has(key)) {
      continue;
    }

    seen.add(key);

    results.push({
      ...item,
      message: item.message.trim(),
    });

    if (
      results.length >=
      MAXIMUM_RECOMMENDATIONS
    ) {
      break;
    }
  }

  return results;
}

export function createReportPresentation(
  result: ReportSource
): ResumeReportPresentation {
  const quality =
    presentReportQuality(result);

  const modules =
    presentQualityModules(result);

  const occupation =
    presentOccupation(
      result.occupational
    );

  const integrity =
    presentIntegrity(
      result.integrity
    );

  const recommendations =
    finalizeReportRecommendations([
      ...presentQualityRecommendations(
        result
      ),

      ...presentOccupationalRecommendations(
        result.occupational
      ),

      ...presentIntegrityRecommendations(
        result.integrity
      ),
    ]);

  const limitations = [
    "This is the Posting Global Resume Quality Score, not a universal ATS score.",

    "Actual recruitment systems and employer requirements may differ.",

    "Occupational relevance is assessed independently of resume quality.",

    "An overall occupational relevance score is unavailable until calibration.",
  ];

  if (
    quality.status === "provisional"
  ) {
    limitations.push(
      quality.description
    );
  }

  if (
    quality.structureStatus === "fail"
  ) {
    limitations.push(
      quality.eligibleMaximum === null
        ? "Mandatory structure requirements were not satisfied."
        : "Mandatory structure requirements were not satisfied. Maximum eligible score: " +
          quality.eligibleMaximum +
          "."
    );
  }

  if (
    quality.status === "legacy"
  ) {
    limitations.push(
      "Some assessment details are unavailable for older reports."
    );
  }

  if (
    occupation.status !== "identified"
  ) {
    limitations.push(
      occupation.description
    );
  }

  if (
    integrity.status !== "complete"
  ) {
    limitations.push(
      integrity.description
    );
  }

  limitations.push(
    ...integrity.warnings
  );

  return {
    version:
      REPORT_PRESENTATION_VERSION,

    quality,
    modules,
    occupation,
    integrity,
    recommendations,

    limitations: [
      ...new Set(limitations),
    ],
  };
}

export function createReportPreview(
  report: ResumeReportPresentation
): ResumeReportPreview {
  // Preserve the existing free preview:
  // two visible recommendations and
  // up to two locked recommendation indicators.

  const visibleRecommendations =
    report.recommendations
      .slice(0, 2)
      .map((item) => ({
        ...item,
      }));

  const lockedRecommendationCount =
    Math.min(
      2,
      Math.max(
        0,
        report.recommendations.length -
          visibleRecommendations.length
      )
    );

  const limitations = [
    "This is the Posting Global Resume Quality Score, not a universal ATS score.",
  ];

  if (
    report.quality.status === "provisional" ||
    report.quality.status === "legacy"
  ) {
    limitations.push(
      report.quality.description
    );
  }

  if (
    report.quality.structureStatus === "fail"
  ) {
    limitations.push(
      "Mandatory structure requirements were not satisfied."
    );
  }

  return {
    version: report.version,

    quality: {
      ...report.quality,
    },

    occupationStatus:
      report.occupation.status,

    visibleRecommendations,

    lockedRecommendationCount,

    limitations,
  };
}