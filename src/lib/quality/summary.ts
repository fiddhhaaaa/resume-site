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
  normalizeComparison,
  ratioPoints,
} from "./utils";

const BACKGROUND_RE =
  /\b(?:experience|experienced|graduate|graduated|student|professional|specialist|engineer|developer|analyst|manager|teacher|assistant|officer|coordinator|technician|consultant|degree|qualified|background|trained|practitioner|administrator|designer|accountant|nurse|researcher)\b/i;

const COMPETENCY_RE =
  /\b(?:skilled|skills|proficient|proficiency|expertise|knowledge|competencies|specializing|specialising|capable|developing|managing|designing|implementing|analyzing|analysing|delivering|supporting|building|coordinating|maintaining|working with|using)\b/i;

const CONTRIBUTION_RE =
  /\b(?:improve|improved|improving|deliver|delivered|delivering|support|supported|supporting|develop|developed|developing|manage|managed|managing|create|created|creating|achieve|achieved|achieving|solve|solving|contribute|contributing|implement|implementing)\b/i;

const GENERIC_PHRASES = [
  "hardworking",
  "hard working",
  "team player",
  "self motivated",
  "self-motivated",
  "go-getter",
  "dynamic professional",
  "seeking a challenging position",
  "reputed organization",
  "reputed organisation",
];

export function scoreQualitySummary({
  prepared,
}: QualityInput): QualityModuleResult {
  const weights =
    QUALITY_CONFIG.criteria.summary;

  const limits =
    QUALITY_CONFIG.recommendations.summaryWords;

  const sections =
    getPopulatedSections(
      prepared,
      ["summary"]
    );

  const text = sections
    .map((section) => section.text)
    .join(" ")
    .trim();

  const words = countWords(text);

  const present = words > 0;

  const evidence =
    getSectionEvidence(sections);

  let lengthPoints = 0;

  if (
    words >= limits.preferredMinimum &&
    words <= limits.preferredMaximum
  ) {
    lengthPoints = weights.length;
  } else if (
    words >= limits.minimum &&
    words <= limits.maximum
  ) {
    lengthPoints =
      weights.length * 0.75;
  } else if (
    words > 0 &&
    words < limits.minimum
  ) {
    lengthPoints = ratioPoints(
      words,
      limits.minimum,
      weights.length / 2
    );
  } else if (words > limits.maximum) {
    lengthPoints =
      weights.length / 2;
  }

  const background =
    BACKGROUND_RE.test(text);

  const competency =
    COMPETENCY_RE.test(text);

  const contribution =
    CONTRIBUTION_RE.test(text);

  const normalized =
    normalizeComparison(text);

  const genericCount =
    GENERIC_PHRASES.filter(
      (phrase) =>
        normalized.includes(phrase)
    ).length;

  const clarityPoints =
    !present
      ? 0
      : genericCount === 0
        ? weights.clarity
        : genericCount === 1
          ? weights.clarity / 2
          : 0;

  const competencyPoints =
    (
      Number(competency) +
      Number(contribution)
    ) *
    (weights.competencies / 2);

  return createQualityModule({
    id: "summary",
    label: "Professional summary",

    criteria: [
      createCriterion({
        id: "QSU_PRESENCE",
        label: "Summary presence",
        max: weights.presence,
        points:
          present
            ? weights.presence
            : 0,
        message:
          present
            ? "A populated summary is available."
            : "Add a professional summary or career objective.",
        evidence,
      }),

      createCriterion({
        id: "QSU_LENGTH",
        label: "Summary length",
        max: weights.length,
        points: lengthPoints,
        message:
          lengthPoints === weights.length
            ? "Summary is within the preferred length."
            : "Aim for a concise summary of approximately 35 to 90 words.",
        evidence,
      }),

      createCriterion({
        id: "QSU_BACKGROUND",
        label: "Professional background",
        max: weights.professionalBackground,
        points:
          background
            ? weights.professionalBackground
            : 0,
        message:
          background
            ? "Summary contains professional or educational background indicators."
            : "Describe your professional or educational background clearly.",
        evidence,
      }),

      createCriterion({
        id: "QSU_COMPETENCIES",
        label: "Competencies and contributions",
        max: weights.competencies,
        points: competencyPoints,
        message:
          competencyPoints ===
            weights.competencies
            ? "Summary contains competency and contribution indicators."
            : "Explain your genuine competencies and the value you can contribute.",
        evidence,
      }),

      createCriterion({
        id: "QSU_CLARITY",
        label: "Summary specificity",
        max: weights.clarity,
        points: clarityPoints,
        message:
          clarityPoints === weights.clarity
            ? "No configured generic phrases detected in the summary."
            : "Replace generic expressions with specific background and capabilities.",
        evidence,
      }),
    ],
  });
}