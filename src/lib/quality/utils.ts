import {
  QUALITY_CONFIG,
} from "@/config/quality";

import type {
  QualityModuleId,
  QualityBand,
} from "@/config/quality";

import type {
  PreparedResume,
  PreparedSection,
  SectionId,
} from "@/lib/preprocessing";

import type {
  QualityCriterion,
  QualityEvidence,
  QualityModuleResult,
  QualityIssue,
} from "./types";

// --------------------------------------------------
// NUMERICAL UTILITIES
// --------------------------------------------------

export function clamp(
  value: number,
  minimum: number,
  maximum: number
): number {
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(minimum) ||
    !Number.isFinite(maximum) ||
    minimum > maximum
  ) {
    throw new Error(
      "Invalid numerical scoring input."
    );
  }

  return Math.min(
    maximum,
    Math.max(minimum, value)
  );
}

export function roundPoints(
  value: number
): number {
  if (!Number.isFinite(value)) {
    throw new Error(
      "Invalid quality scoring points."
    );
  }

  return Math.round(value * 100) / 100;
}

export function ratioPoints(
  earned: number,
  target: number,
  maximum: number
): number {
  if (
    !Number.isFinite(earned) ||
    !Number.isFinite(target) ||
    !Number.isFinite(maximum) ||
    target <= 0 ||
    maximum < 0
  ) {
    throw new Error(
      "Invalid ratio scoring configuration."
    );
  }

  return roundPoints(
    clamp(earned / target, 0, 1) *
      maximum
  );
}

export function percentage(
  numerator: number,
  denominator: number
): number {
  if (
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    denominator < 0
  ) {
    throw new Error(
      "Invalid percentage input."
    );
  }

  if (denominator === 0) {
    return 0;
  }

  return roundPoints(
    clamp(
      (numerator / denominator) * 100,
      0,
      100
    )
  );
}

export function qualityBand(
  score: number
): QualityBand {
  const bounded = clamp(score, 0, 100);

  if (
    bounded >= QUALITY_CONFIG.bands.good
  ) {
    return "good";
  }

  if (
    bounded >= QUALITY_CONFIG.bands.fair
  ) {
    return "fair";
  }

  return "poor";
}

// --------------------------------------------------
// TEXT UTILITIES
// --------------------------------------------------

export function countWords(
  text: string
): number {
  return (
    text.match(
      /[\p{L}\p{N}]+(?:[.'’+-][\p{L}\p{N}]+)*/gu
    )?.length ?? 0
  );
}

export function normalizeComparison(
  text: string
): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function uniqueText(
  values: readonly string[]
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const value of values) {
    const trimmed = value.trim();

    const key =
      normalizeComparison(trimmed);

    if (!key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(trimmed);
  }

  return result;
}

// --------------------------------------------------
// SECTION UTILITIES
// --------------------------------------------------

export function getQualitySections(
  prepared: PreparedResume,
  ids: readonly SectionId[]
): PreparedSection[] {
  return prepared.sections
    .filter(
      (section) =>
        ids.includes(section.id)
    )
    .sort(
      (a, b) =>
        a.headingIndex - b.headingIndex
    );
}

export function hasSectionContent(
  section: PreparedSection
): boolean {
  return section.lines.some(
    (line) =>
      /[\p{L}\p{N}]/u.test(line.text)
  );
}

export function getPopulatedSections(
  prepared: PreparedResume,
  ids: readonly SectionId[]
): PreparedSection[] {
  return getQualitySections(
    prepared,
    ids
  ).filter(hasSectionContent);
}

export function getSectionText(
  prepared: PreparedResume,
  ids: readonly SectionId[]
): string {
  return getQualitySections(
    prepared,
    ids
  )
    .map((section) => section.text)
    .filter(Boolean)
    .join("\n");
}

export function getSectionEvidence(
  sections: readonly PreparedSection[]
): QualityEvidence {
  const lineIndices = sections.flatMap(
    (section) => [
      section.headingIndex,
      ...section.lines.map(
        (line) => line.index
      ),
    ]
  );

  const ids = new Set(
    sections.map(
      (section) => section.id
    )
  );

  return {
    lineIndices: [
      ...new Set(lineIndices),
    ].sort((a, b) => a - b),

    ...(ids.size === 1
      ? {
          sectionId:
            sections[0].id,
        }
      : {}),
  };
}

// --------------------------------------------------
// EVIDENCE UTILITIES
// --------------------------------------------------

export function createEvidence(
  lineIndices: readonly number[] = [],
  sectionId?: SectionId
): QualityEvidence {
  return {
    lineIndices: [
      ...new Set(
        lineIndices.filter(
          (index) =>
            Number.isInteger(index) &&
            index >= 0
        )
      ),
    ].sort((a, b) => a - b),

    ...(sectionId
      ? { sectionId }
      : {}),
  };
}

// --------------------------------------------------
// CRITERION CONSTRUCTION
// --------------------------------------------------

type CriterionInput = {
  id: string;
  label: string;
  points: number | null;
  max: number;
  message: string;
  evidence?: QualityEvidence;
};

export function createCriterion(
  input: CriterionInput
): QualityCriterion {
  if (
    !Number.isFinite(input.max) ||
    input.max <= 0
  ) {
    throw new Error(
      `Invalid maximum for criterion: ${input.id}`
    );
  }

  const evidence =
    input.evidence ??
    createEvidence();

  if (input.points === null) {
    return {
      id: input.id,
      label: input.label,
      status: "unassessed",
      points: null,
      max: input.max,
      message: input.message,
      evidence,
    };
  }

  if (
    !Number.isFinite(input.points) ||
    input.points < 0 ||
    input.points > input.max
  ) {
    throw new Error(
      `Invalid points for criterion: ${input.id}`
    );
  }

  const points = roundPoints(
    input.points
  );

  const status =
    points === 0
      ? "fail"
      : points === input.max
        ? "pass"
        : "partial";

  return {
    id: input.id,
    label: input.label,
    status,
    points,
    max: input.max,
    message: input.message,
    evidence,
  };
}

// --------------------------------------------------
// MODULE CONSTRUCTION
// --------------------------------------------------

type ModuleInput = {
  id: QualityModuleId;
  label: string;
  criteria: QualityCriterion[];
  tips?: string[];
};

export function createQualityModule(
  input: ModuleInput
): QualityModuleResult {
  const max =
    QUALITY_CONFIG.weights[input.id];

  const configuredTotal = roundPoints(
    input.criteria.reduce(
      (sum, criterion) =>
        sum + criterion.max,
      0
    )
  );

  if (configuredTotal !== max) {
    throw new Error(
      `Quality module ${input.id} has ${configuredTotal} configured points; expected ${max}.`
    );
  }

  const identifiers = new Set(
    input.criteria.map(
      (criterion) => criterion.id
    )
  );

  if (
    identifiers.size !==
    input.criteria.length
  ) {
    throw new Error(
      `Duplicate criterion identifiers in module: ${input.id}`
    );
  }

  const assessed = input.criteria.filter(
    (criterion) =>
      criterion.points !== null
  );

  const unassessed = input.criteria.filter(
    (criterion) =>
      criterion.points === null
  );

  const points = roundPoints(
    assessed.reduce(
      (sum, criterion) =>
        sum + (criterion.points ?? 0),
      0
    )
  );

  const assessedMax = roundPoints(
    assessed.reduce(
      (sum, criterion) =>
        sum + criterion.max,
      0
    )
  );

  const unassessedMax = roundPoints(
    unassessed.reduce(
      (sum, criterion) =>
        sum + criterion.max,
      0
    )
  );

  const issues: QualityIssue[] =
    assessed
      .filter(
        (criterion) =>
          criterion.status === "fail" ||
          criterion.status === "partial"
      )
      .map((criterion) => ({
        code: criterion.id,

        message: criterion.message,

        lost: roundPoints(
          criterion.max -
            (criterion.points ?? 0)
        ),

        evidence:
          criterion.evidence,
      }));

  const passed = assessed
    .filter(
      (criterion) =>
        criterion.status === "pass"
    )
    .map(
      (criterion) =>
        criterion.message
    );

  const tips = uniqueText([
    ...(input.tips ?? []),

    ...unassessed.map(
      (criterion) =>
        criterion.message
    ),
  ]);

  return {
    id: input.id,
    label: input.label,

    points,
    max,
    assessedMax,
    unassessedMax,

    coverage: percentage(
      assessedMax,
      max
    ),

    criteria: input.criteria,

    issues,
    passed,
    tips,
  };
}