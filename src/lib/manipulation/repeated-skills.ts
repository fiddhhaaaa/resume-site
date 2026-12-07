import {
  MANIPULATION_CONFIG,
} from "@/config/manipulation";

import type {
  ManipulationFinding,
} from "./types";

export type RecognizedSkillOccurrence = {
  skillId: string;

  sourceId: string;

  sectionId: string;

  start: number;

  end: number;
};

export type SkillRepetitionInput = {
  sectionId: string;

  sectionTokenCount: number;

  occurrences:
    readonly RecognizedSkillOccurrence[];

  extractionReliable: boolean;

  recognitionComplete: boolean;
};

export type SkillRepetitionStatistics = {
  totalOccurrences: number;

  uniqueSkills: number;

  repeatedOccurrences: number;

  repetitionRatio: number;

  maximumOccurrences: number;
};

export function calculateSkillRepetition(
  input: SkillRepetitionInput
): SkillRepetitionStatistics | null {
  if (
    !input.extractionReliable ||
    !input.recognitionComplete ||
    !input.sectionId.trim() ||
    !Number.isSafeInteger(
      input.sectionTokenCount
    ) ||
    input.sectionTokenCount < 0 ||
    input.sectionTokenCount >
      MANIPULATION_CONFIG.limits
        .maximumTokens ||
    input.occurrences.length >
      MANIPULATION_CONFIG.limits
        .maximumTokens
  ) {
    return null;
  }

  const seen =
    new Set<string>();

  const counts =
    new Map<string, number>();

  let totalOccurrences = 0;

  // Different occupational sources may
  // recognize the same physical text span.
  //
  // Analyze each source independently to
  // avoid counting the same mention twice.

  const sources =
    new Set(
      input.occurrences.map(
        (item) => item.sourceId
      )
    );

  if (sources.size > 1) {
    return null;
  }

  for (
    const item of input.occurrences
  ) {
    if (
      !item.skillId.trim() ||
      !item.sourceId.trim() ||
      item.sectionId !==
        input.sectionId ||
      !Number.isSafeInteger(
        item.start
      ) ||
      !Number.isSafeInteger(
        item.end
      ) ||
      item.start < 0 ||
      item.end <= item.start ||
      item.end >
        MANIPULATION_CONFIG.limits
          .maximumInputCharacters
    ) {
      return null;
    }

    const occurrenceKey =
      JSON.stringify([
        item.sectionId,
        item.start,
        item.end,
      ]);

    if (
      seen.has(occurrenceKey)
    ) {
      continue;
    }

    seen.add(occurrenceKey);

    const skillKey =
      JSON.stringify([
        item.sourceId,
        item.skillId,
      ]);

    counts.set(
      skillKey,

      (counts.get(skillKey) ?? 0) + 1
    );

    totalOccurrences++;
  }

  if (
    totalOccurrences >
    input.sectionTokenCount
  ) {
    return null;
  }

  const uniqueSkills =
    counts.size;

  const repeatedOccurrences =
    totalOccurrences -
    uniqueSkills;

  return {
    totalOccurrences,

    uniqueSkills,

    repeatedOccurrences,

    repetitionRatio:
      totalOccurrences > 0
        ? repeatedOccurrences /
          totalOccurrences
        : 0,

    maximumOccurrences:
      Math.max(
        0,
        ...counts.values()
      ),
  };
}

export function detectRepeatedSkills(
  input: SkillRepetitionInput
): ManipulationFinding[] {
  const statistics =
    calculateSkillRepetition(
      input
    );

  if (!statistics) {
    return [];
  }

  const config =
    MANIPULATION_CONFIG.keywordStuffing;

  if (
    input.sectionTokenCount <
      config.minimumSectionTokens ||
    statistics.totalOccurrences <
      config.minimumSkillOccurrences ||
    statistics.uniqueSkills <
      config.minimumUniqueSkills ||
    statistics.repetitionRatio <
      config.suspiciousRepetitionRatio
  ) {
    return [];
  }

  return [
    {
      id: "repeated-recognized-skills",

      category: "repeated-skills",

      confidence: "moderate",

      severity: "informational",

      evidenceStatus: "suspected",

      message:
        "Recognized skills are repeated frequently within the analyzed section.",

      recommendation:
        "List each skill clearly and use relevant experience or projects to demonstrate how it was applied.",

      evidence: [
        {
          type: "repeated-skill-occurrences",

          count:
            statistics.repeatedOccurrences,

          section: input.sectionId,

          lineIndices: [],
        },
      ],

      penaltyEligible: false,

      existingQualityIssue: false,
    },
  ];
}