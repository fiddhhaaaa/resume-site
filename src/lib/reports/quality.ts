import type {
  CheckResult,
  ModuleResult,
} from "@/lib/scoring/types";

import type {
  ReportQuality,
  ReportQualityModule,
} from "./types";

export function isValidNumber(
  value: unknown,
  minimum = 0,
  maximum = 100
): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= minimum &&
    value <= maximum
  );
}

export function presentReportQuality(
  result: CheckResult
): ReportQuality {
  const preview = result.qualityPreview;

  const score = isValidNumber(result.total)
    ? result.total
    : null;

  const band =
    score !== null &&
    (
      result.band === "good" ||
      result.band === "fair" ||
      result.band === "poor"
    )
      ? result.band
      : null;

  const coverage =
    isValidNumber(preview?.coverage)
      ? preview.coverage
      : null;

  const structureStatus =
    preview?.structureStatus === "pass" ||
    preview?.structureStatus === "fail"
      ? preview.structureStatus
      : "unavailable";

  const eligibleMaximum =
    isValidNumber(preview?.maximumScore)
      ? preview.maximumScore
      : null;

  let status: ReportQuality["status"] =
    "unavailable";

  if (score !== null) {
    if (!preview) {
      status = "legacy";
    } else if (
      preview.status === "provisional" ||
      coverage === null ||
      coverage < 100
    ) {
      status = "provisional";
    } else if (
      preview.status === "scored"
    ) {
      status = "complete";
    }
  }

  let description =
    "Resume quality assessment is unavailable.";

  if (status === "complete") {
    description =
      "Resume quality assessed using the Posting Global scoring standard.";
  }

  if (status === "provisional") {
    description =
      coverage === null
        ? "Provisional resume quality assessment with incomplete coverage information."
        : "Provisional resume quality assessment based on " +
          coverage +
          "% assessment coverage.";
  }

  if (status === "legacy") {
    description =
      "This report was generated using an earlier scoring version.";
  }

  return {
    name: "Posting Global Resume Quality Score",
    score,
    maximumScore: 100,
    band,
    status,
    coverage,
    structureStatus,
    eligibleMaximum,
    description,
  };
}

export function presentQualityModule(
  module: ModuleResult
): ReportQualityModule {
  const maximumPoints =
    isValidNumber(module.max)
      ? module.max
      : 0;

  const assessedPoints =
    isValidNumber(
      module.assessedMax,
      0,
      maximumPoints
    )
      ? module.assessedMax
      : null;

  const unassessedPoints =
    isValidNumber(
      module.unassessedMax,
      0,
      maximumPoints
    )
      ? module.unassessedMax
      : null;

  const coverage =
    isValidNumber(module.coverage)
      ? module.coverage
      : null;

  const validPoints =
    isValidNumber(
      module.points,
      0,
      assessedPoints ?? maximumPoints
    );

  let status: ReportQualityModule["status"] =
    "legacy";

  if (
    maximumPoints === 0 ||
    assessedPoints === 0 ||
    !validPoints
  ) {
    status = "unavailable";
  } else if (
    assessedPoints !== null &&
    assessedPoints < maximumPoints
  ) {
    status = "partial";
  } else if (
    coverage !== null &&
    coverage < 100
  ) {
    status = "partial";
  } else if (
    assessedPoints === maximumPoints &&
    coverage === 100
  ) {
    status = "complete";
  }

  return {
    id: module.id,
    label: module.label,

    points:
      status === "unavailable"
        ? null
        : module.points,

    maximumPoints,
    assessedPoints,
    unassessedPoints,
    coverage,
    status,

    issues: (module.issues ?? []).map(
      (issue) => ({
        message: issue.message,
        lost: issue.lost,
      })
    ),

    passed: [...(module.passed ?? [])],

    tips: [...(module.tips ?? [])],
  };
}

export function presentQualityModules(
  result: CheckResult
): ReportQualityModule[] {
  return (result.modules ?? []).map(
    presentQualityModule
  );
}