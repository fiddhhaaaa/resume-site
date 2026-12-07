import { MANIPULATION_CONFIG } from "@/config/manipulation";
import type { ManipulationFinding } from "./types";

export type MetricAnalysisLine = {
  text: string;
  lineIndex: number;
  section: string | null;
};

export type MetricOccurrence = {
  value: number;
  kind: "percentage" | "multiplier";
  lineIndex: number;
  section: string | null;
};

export type MetricAnalysisInput = {
  lines: readonly MetricAnalysisLine[];
  extractionReliable: boolean;
};

export function extractMetricOccurrences(
  input: MetricAnalysisInput
): MetricOccurrence[] {
  if (
    !input.extractionReliable ||
    input.lines.length >
      MANIPULATION_CONFIG.limits.maximumLines
  ) {
    return [];
  }

  const totalCharacters = input.lines.reduce(
    (total, line) => total + line.text.length,
    0
  );

  if (
    totalCharacters >
    MANIPULATION_CONFIG.limits.maximumInputCharacters
  ) {
    return [];
  }

  const occurrences: MetricOccurrence[] = [];
  const seenLines = new Set<number>();

  for (const line of input.lines) {
    if (
      !Number.isSafeInteger(line.lineIndex) ||
      line.lineIndex < 0 ||
      seenLines.has(line.lineIndex)
    ) {
      continue;
    }

    seenLines.add(line.lineIndex);

    const pattern =
      /(?<![\p{L}\p{N}.,])([+-]?\d+(?:,\d{3})*(?:\.\d+)?)\s*(%|[xX×])(?![\p{L}\p{N}])/gu;

    for (const match of line.text.matchAll(pattern)) {
      const value = Number(
        match[1].replace(/,/g, "")
      );

      if (!Number.isFinite(value)) {
        continue;
      }

      occurrences.push({
        value,

        kind:
          match[2] === "%"
            ? "percentage"
            : "multiplier",

        lineIndex: line.lineIndex,

        section: line.section,
      });
    }
  }

  return occurrences;
}

export function detectSuspiciousMetrics(
  input: MetricAnalysisInput
): ManipulationFinding[] {
  const occurrences =
    extractMetricOccurrences(input);

  const findings: ManipulationFinding[] = [];

  const unusualPercentages =
    occurrences.filter(
      (item) =>
        item.kind === "percentage" &&
        Math.abs(item.value) >=
          MANIPULATION_CONFIG.metrics
            .suspiciousPercentage
    );

  if (unusualPercentages.length > 0) {
    findings.push({
      id: "unusual-percentage-magnitude",

      category: "suspicious-metrics",

      confidence: "low",

      severity: "informational",

      evidenceStatus: "suspected",

      message:
        "Some percentage claims may benefit from additional context.",

      recommendation:
        "Verify the calculation and explain the baseline, measurement period and outcome where appropriate.",

      evidence: unusualPercentages
        .slice(
          0,
          MANIPULATION_CONFIG.limits.maximumEvidenceItems
        )
        .map((item) => ({
          type: "unusual-percentage",

          count: 1,

          section: item.section,

          lineIndices: [item.lineIndex],
        })),

      penaltyEligible: false,

      existingQualityIssue: false,
    });
  }

  const groups = new Map<
    string,
    {
      section: string | null;
      lineIndices: Set<number>;
    }
  >();

  for (const item of occurrences) {
    const key = JSON.stringify([
      item.section,
      item.kind,
      item.value,
    ]);

    const existing = groups.get(key);

    if (existing) {
      existing.lineIndices.add(item.lineIndex);
    } else {
      groups.set(key, {
        section: item.section,

        lineIndices: new Set([
          item.lineIndex,
        ]),
      });
    }
  }

  const repeated = Array.from(
    groups.values()
  )
    .filter(
      (item) =>
        item.lineIndices.size >=
        MANIPULATION_CONFIG.metrics
          .minimumRepeatedMetricOccurrences
    )
    .sort(
      (a, b) =>
        b.lineIndices.size -
        a.lineIndices.size
    );

  if (repeated.length > 0) {
    findings.push({
      id: "repeated-numerical-claims",

      category: "suspicious-metrics",

      confidence: "low",

      severity: "informational",

      evidenceStatus: "observed",

      message:
        "Identical numerical values appear in several resume statements.",

      recommendation:
        "Check that each numerical claim accurately describes its specific achievement. Retain repeated values when they are correct.",

      evidence: repeated
        .slice(
          0,
          MANIPULATION_CONFIG.limits.maximumEvidenceItems
        )
        .map((item) => ({
          type: "repeated-metric",

          count: item.lineIndices.size,

          section: item.section,

          lineIndices: Array.from(
            item.lineIndices
          )
            .sort((a, b) => a - b)
            .slice(
              0,
              MANIPULATION_CONFIG.limits
                .maximumEvidenceItems
            ),
        })),

      penaltyEligible: false,

      existingQualityIssue: false,
    });
  }

  return findings;
}