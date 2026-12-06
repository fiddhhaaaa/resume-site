import { QUALITY_CONFIG } from "@/config/quality";

import type {
  QualityInput,
  QualityModuleResult,
} from "./types";

import {
  countWords,
  createCriterion,
  createQualityModule,
  getPopulatedSections,
  getSectionEvidence,
  ratioPoints,
  uniqueText,
} from "./utils";

const BULLET_RE =
  /^(?:[•●▪◦‣∙*–—-]|\d+[.)])\s*/u;

const CATEGORY_RE =
  /^[\p{L}\p{N}][\p{L}\p{N}\s&/+().-]{1,45}:\s*/u;

const GENERIC_RE =
  /^(?:skills?|technical skills|hard skills|soft skills|none|n\/a|etc\.?|good|excellent|basic|advanced)$/i;

export function extractQualitySkillEntries(
  lines: readonly string[]
): string[] {
  return lines
    .flatMap((line) =>
      line
        .replace(BULLET_RE, "")
        .replace(CATEGORY_RE, "")
        .split(/[,;|•●▪]+/u)
    )
    .map(
      (entry) => entry.trim()
    )
    .filter(
      (entry) =>
        entry.length > 0
    );
}

function isMeaningful(
  entry: string
): boolean {
  return (
    /[\p{L}]/u.test(entry) &&
    entry.length <= 100 &&
    countWords(entry) <= 10 &&
    !GENERIC_RE.test(entry)
  );
}

export function scoreQualitySkills({
  prepared,
}: QualityInput): QualityModuleResult {
  const weights =
    QUALITY_CONFIG.criteria.skills;

  const limits =
    QUALITY_CONFIG.recommendations.skills;

  const sections =
    getPopulatedSections(
      prepared,
      ["skills"]
    );

  const lines = sections.flatMap(
    (section) =>
      section.lines.map(
        (line) => line.text
      )
  );

  const entries =
    extractQualitySkillEntries(lines);

  const meaningful =
    entries.filter(isMeaningful);

  const unique =
    uniqueText(meaningful);

  const present =
    lines.length > 0;

  const evidence =
    getSectionEvidence(sections);

  const meaningfulPoints =
    ratioPoints(
      unique.length,
      limits.preferredMinimum,
      weights.meaningfulEntries
    );

  const categorized =
    lines.some(
      (line) =>
        CATEGORY_RE.test(
          line.replace(BULLET_RE, "")
        )
    );

  const structured =
    categorized ||
    (
      unique.length >= 3 &&
      (
        lines.length >= 2 ||
        lines.some(
          (line) => /[,;|]/.test(line)
        )
      )
    );

  const organizationPoints =
    unique.length === 0
      ? 0
      : structured
        ? weights.organization
        : weights.organization / 2;

  const duplicationPoints =
    meaningful.length === 0
      ? 0
      : ratioPoints(
          unique.length,
          meaningful.length,
          weights.duplication
        );

  const presentationPoints =
    entries.length === 0
      ? 0
      : ratioPoints(
          meaningful.length,
          entries.length,
          weights.presentation
        );

  const tips: string[] = [];

  if (
    unique.length >
      limits.preferredMaximum
  ) {
    tips.push(
      "Consider prioritizing your strongest skills and grouping related competencies."
    );
  }

  return createQualityModule({
    id: "skills",
    label: "Skills presentation",

    criteria: [
      createCriterion({
        id: "QSK_PRESENCE",
        label: "Skills section",
        max: weights.presence,
        points:
          present
            ? weights.presence
            : 0,
        message:
          present
            ? "A populated skills section is available."
            : "Add a dedicated skills section.",
        evidence,
      }),

      createCriterion({
        id: "QSK_ENTRIES",
        label: "Distinct skill entries",
        max: weights.meaningfulEntries,
        points: meaningfulPoints,
        message:
          meaningfulPoints ===
            weights.meaningfulEntries
            ? `${unique.length} distinct skill-like entries identified.`
            : "List additional genuine and specific competencies where applicable.",
        evidence,
      }),

      createCriterion({
        id: "QSK_ORGANIZATION",
        label: "Skills organization",
        max: weights.organization,
        points: organizationPoints,
        message:
          organizationPoints ===
            weights.organization
            ? "Skills are presented in a structured list."
            : "Separate individual skills or group related competencies.",
        evidence,
      }),

      createCriterion({
        id: "QSK_DUPLICATION",
        label: "Skill duplication",
        max: weights.duplication,
        points: duplicationPoints,
        message:
          duplicationPoints ===
            weights.duplication
            ? "No exact duplicate skill entries detected."
            : "Remove repeated skill entries and retain distinct competencies.",
        evidence,
      }),

      createCriterion({
        id: "QSK_PRESENTATION",
        label: "Skills clarity",
        max: weights.presentation,
        points: presentationPoints,
        message:
          presentationPoints ===
            weights.presentation
            ? "Skill entries are presented as concise text."
            : "Replace vague or overly long entries with specific skills.",
        evidence,
      }),
    ],

    tips,
  });
}