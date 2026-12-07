import {
  MANIPULATION_CONFIG,
} from "@/config/manipulation";

import type {
  ManipulationFinding,
  ManipulationSummary,
} from "./types";

const SEVERITY_PRIORITY = {
  significant: 3,
  warning: 2,
  informational: 1,
} as const;

const CONFIDENCE_PRIORITY = {
  high: 3,
  moderate: 2,
  low: 1,
} as const;

export function compareFindingPriority(
  first: ManipulationFinding,
  second: ManipulationFinding
): number {
  const severityDifference =
    SEVERITY_PRIORITY[second.severity] -
    SEVERITY_PRIORITY[first.severity];

  if (severityDifference !== 0) {
    return severityDifference;
  }

  const confidenceDifference =
    CONFIDENCE_PRIORITY[second.confidence] -
    CONFIDENCE_PRIORITY[first.confidence];

  if (confidenceDifference !== 0) {
    return confidenceDifference;
  }

  if (first.id < second.id) {
    return -1;
  }

  if (first.id > second.id) {
    return 1;
  }

  return 0;
}

export function finalizeManipulationFindings(
  findings: readonly ManipulationFinding[],
  limit: number =
    MANIPULATION_CONFIG.limits.maximumFindings
): ManipulationFinding[] {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit >
      MANIPULATION_CONFIG.limits.maximumFindings
  ) {
    throw new Error(
      "Invalid manipulation finding limit."
    );
  }

  const sorted = [...findings].sort(
    compareFindingPriority
  );

  const seen = new Set<string>();

  const results: ManipulationFinding[] = [];

  for (const finding of sorted) {
    if (
      !finding.id.trim() ||
      seen.has(finding.id)
    ) {
      continue;
    }

    seen.add(finding.id);

    results.push({
      ...finding,

      // Batch 2 findings are advisory only.

      penaltyEligible: false,

      evidence: finding.evidence
        .slice(
          0,
          MANIPULATION_CONFIG.limits
            .maximumEvidenceItems
        )
        .map((item) => ({
          ...item,

          lineIndices: [
            ...new Set(
              item.lineIndices.filter(
                (index) =>
                  Number.isSafeInteger(index) &&
                  index >= 0
              )
            ),
          ]
            .sort((a, b) => a - b)
            .slice(
              0,
              MANIPULATION_CONFIG.limits
                .maximumEvidenceItems
            ),
        })),
    });

    if (results.length >= limit) {
      break;
    }
  }

  return results;
}

export function summarizeManipulationFindings(
  findings: readonly ManipulationFinding[]
): ManipulationSummary {
  return {
    findingCount: findings.length,

    informationalCount:
      findings.filter(
        (item) =>
          item.severity === "informational"
      ).length,

    warningCount:
      findings.filter(
        (item) =>
          item.severity === "warning"
      ).length,

    significantCount:
      findings.filter(
        (item) =>
          item.severity === "significant"
      ).length,

    observedCount:
      findings.filter(
        (item) =>
          item.evidenceStatus === "observed"
      ).length,

    suspectedCount:
      findings.filter(
        (item) =>
          item.evidenceStatus === "suspected"
      ).length,

    verifiedCount:
      findings.filter(
        (item) =>
          item.evidenceStatus === "verified"
      ).length,

    penaltyEligibleCount:
      findings.filter(
        (item) =>
          item.penaltyEligible
      ).length,
  };
}