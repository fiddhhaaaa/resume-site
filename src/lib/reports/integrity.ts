import type {
  ManipulationResult,
} from "@/lib/manipulation";

import type {
  ReportIntegrity,
  ReportRecommendation,
} from "./types";

export function presentIntegrity(
  result?: ManipulationResult | null
): ReportIntegrity {
  if (
    !result ||
    result.coverage.status === "unavailable"
  ) {
    return {
      status: "unavailable",
      findingCount: null,
      findings: [],

      warnings: [
        "Resume integrity assessment is unavailable.",
      ],

      description:
        "Document integrity could not be fully assessed.",
    };
  }

  const findings = result.findings.map(
    (item) => ({
      id: item.id,
      category: item.category,
      severity: item.severity,
      evidenceStatus: item.evidenceStatus,
      message: item.message,
      recommendation: item.recommendation,
    })
  );

  const status =
    result.coverage.status === "complete" &&
    !result.coverage.truncated
      ? "complete"
      : "partial";

  let description: string;

  if (findings.length === 0) {
    description =
      status === "partial"
        ? "No integrity concerns were identified within the available checks. Some checks remain unavailable."
        : "No integrity concerns were identified by the supported checks.";
  } else {
    description =
      "Some resume content may benefit from review. These findings do not establish dishonest intent.";
  }

  return {
    status,
    findingCount: findings.length,
    findings,
    warnings: [...result.warnings],
    description,
  };
}

export function presentIntegrityRecommendations(
  result?: ManipulationResult | null
): ReportRecommendation[] {
  const integrity =
    presentIntegrity(result);

  return integrity.findings
    .filter(
      (item) =>
        item.recommendation.trim().length > 0 &&
        item.category !== "empty-sections"
    )
    .map((item) => ({
      id: "integrity-" + item.id,

      category: "integrity",

      title: "Review resume content",

      message: item.recommendation,

      priority:
        item.severity === "informational"
          ? "low"
          : "medium",
    }));
}