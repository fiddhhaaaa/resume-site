import { MANIPULATION_CONFIG } from "@/config/manipulation";

import type {
  ManipulationFinding,
} from "./types";

import {
  normalizeManipulationText,
} from "./normalization";

export type IntegritySection = {
  id: string;

  headingLineIndex: number;

  contentLines: readonly string[];

  boundaryVerified: boolean;
};

export type EmptySectionAnalysisInput = {
  sections: readonly IntegritySection[];

  extractionReliable: boolean;
};

const PLACEHOLDER_VALUES = new Set([
  "n/a",
  "na",
  "none",
  "nil",
  "not applicable",
  "not available",
  "coming soon",
  "to be updated",
  "tbd",
  "placeholder",
]);

export function hasMeaningfulSectionContent(
  contentLines: readonly string[]
): boolean {
  for (const line of contentLines) {
    const normalized =
      normalizeManipulationText(line)
        .replace(
          /^[\s•●▪◦‣–—*-]+/u,
          ""
        )
        .trim();

    if (!normalized) {
      continue;
    }

    const placeholderCandidate =
      normalized.replace(
        /[.!;:]+$/gu,
        ""
      ).trim();

    if (
      PLACEHOLDER_VALUES.has(
        placeholderCandidate
      )
    ) {
      continue;
    }

    // Preserve short but valid content,
    // including C, R, SQL and numeric data.

    if (/\p{L}|\p{N}/u.test(normalized)) {
      return true;
    }
  }

  return false;
}

export function detectEmptySections(
  input: EmptySectionAnalysisInput
): ManipulationFinding[] {
  if (
    !input.extractionReliable ||
    input.sections.length >
      MANIPULATION_CONFIG.limits.maximumLines
  ) {
    return [];
  }

  let totalCharacters = 0;
  let totalLines = 0;

  for (const section of input.sections) {
    totalLines += section.contentLines.length;

    for (const line of section.contentLines) {
      totalCharacters += line.length;

      if (
        totalCharacters >
          MANIPULATION_CONFIG.limits
            .maximumInputCharacters ||
        totalLines >
          MANIPULATION_CONFIG.limits
            .maximumLines
      ) {
        return [];
      }
    }
  }

  const emptySections: IntegritySection[] = [];
  const seen = new Set<number>();

  for (const section of input.sections) {
    if (
      !section.boundaryVerified ||
      !section.id.trim() ||
      !Number.isSafeInteger(
        section.headingLineIndex
      ) ||
      section.headingLineIndex < 0 ||
      seen.has(section.headingLineIndex)
    ) {
      continue;
    }

    seen.add(section.headingLineIndex);

    if (
      !hasMeaningfulSectionContent(
        section.contentLines
      )
    ) {
      emptySections.push(section);
    }
  }

  if (emptySections.length === 0) {
    return [];
  }

  return [
    {
      id: "empty-or-placeholder-sections",

      category: "empty-sections",

      confidence: "high",

      severity: "warning",

      evidenceStatus: "observed",

      message:
        "One or more resume sections contain no substantive information.",

      recommendation:
        "Complete applicable sections with genuine information and remove unnecessary empty optional sections.",

      evidence: emptySections
        .slice(
          0,
          MANIPULATION_CONFIG.limits.maximumEvidenceItems
        )
        .map((section) => ({
          type: "empty-section",

          count: 1,

          section: section.id,

          lineIndices: [
            section.headingLineIndex,
          ],
        })),

      penaltyEligible: false,

      // Empty mandatory sections are already
      // handled by the structure and quality engines.
      // Do not introduce another deduction.

      existingQualityIssue: true,
    },
  ];
}