import {
  MANIPULATION_CONFIG,
} from "@/config/manipulation";

import type {
  ManipulationFinding,
} from "./types";

import {
  normalizeManipulationLine,
  tokenizeManipulationText,
} from "./normalization";

export type DuplicateContentLine = {
  text: string;

  lineIndex: number;

  section: string | null;
};

export type DuplicateContentGroup = {
  count: number;

  section: string | null;

  lineIndices: number[];
};

export function findDuplicateContent(
  lines: readonly DuplicateContentLine[]
): DuplicateContentGroup[] {
  if (
    lines.length >
    MANIPULATION_CONFIG.limits.maximumLines
  ) {
    return [];
  }

  const totalCharacters =
    lines.reduce(
      (total, line) =>
        total + line.text.length,
      0
    );

  if (
    totalCharacters >
    MANIPULATION_CONFIG.limits
      .maximumInputCharacters
  ) {
    return [];
  }

  const groups =
    new Map<
      string,
      DuplicateContentGroup
    >();

  for (const line of lines) {
    if (
      !Number.isSafeInteger(
        line.lineIndex
      ) ||
      line.lineIndex < 0
    ) {
      continue;
    }

    const normalized =
      normalizeManipulationLine(
        line.text
      );

    if (!normalized) {
      continue;
    }

    const tokenization =
      tokenizeManipulationText(
        normalized
      );

    if (
      tokenization.truncated ||
      tokenization.tokens.length <
        MANIPULATION_CONFIG.repetition
          .minimumDuplicateLineWords
    ) {
      continue;
    }

    // Group exact duplicates within the same
    // section. Similar professional experience
    // across different sections is not flagged.

    const key =
      JSON.stringify([
        line.section,
        normalized,
      ]);

    const existing =
      groups.get(key);

    if (existing) {
      if (
        !existing.lineIndices.includes(
          line.lineIndex
        )
      ) {
        existing.lineIndices.push(
          line.lineIndex
        );

        existing.count++;
      }

      continue;
    }

    groups.set(key, {
      count: 1,

      section: line.section,

      lineIndices: [
        line.lineIndex,
      ],
    });
  }

  return Array.from(
    groups.values()
  )
    .filter(
      (group) =>
        group.count >=
        MANIPULATION_CONFIG.repetition
          .minimumDuplicateLineOccurrences
    )
    .map((group) => ({
      ...group,

      lineIndices: [
        ...group.lineIndices,
      ].sort(
        (a, b) => a - b
      ),
    }))
    .sort((first, second) => {
      if (
        first.count !==
        second.count
      ) {
        return (
          second.count -
          first.count
        );
      }

      return (
        first.lineIndices[0] -
        second.lineIndices[0]
      );
    });
}

export function detectDuplicateContent(
  lines: readonly DuplicateContentLine[],
  extractionReliable: boolean
): ManipulationFinding[] {
  if (!extractionReliable) {
    return [];
  }

  const groups =
    findDuplicateContent(
      lines
    );

  if (groups.length === 0) {
    return [];
  }

  return [
    {
      id: "duplicate-resume-content",

      category: "duplicate-content",

      confidence: "high",

      severity: "warning",

      evidenceStatus: "observed",

      message:
        "Identical resume statements appear multiple times.",

      recommendation:
        "Remove accidental duplicates and use distinct descriptions for different responsibilities or achievements.",

      evidence: groups
        .slice(
          0,
          MANIPULATION_CONFIG.limits
            .maximumEvidenceItems
        )
        .map((group) => ({
          type: "duplicate-line",

          count: group.count,

          section: group.section,

          lineIndices:
            group.lineIndices.slice(
              0,
              MANIPULATION_CONFIG.limits
                .maximumEvidenceItems
            ),
        })),

      penaltyEligible: false,

      existingQualityIssue: false,
    },
  ];
}