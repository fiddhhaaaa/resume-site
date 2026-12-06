import { QUALITY_CONFIG } from "@/config/quality";

import type {
  QualityInput,
  QualityModuleResult,
} from "./types";

import {
  countWords,
  createCriterion,
  createEvidence,
  createQualityModule,
  getPopulatedSections,
  getSectionEvidence,
  ratioPoints,
} from "./utils";

export function scoreQualitySections({
  prepared,
  level,
}: QualityInput): QualityModuleResult {
  const weights =
    QUALITY_CONFIG.criteria.sections[level];

  const practical =
    getPopulatedSections(
      prepared,
      level === "experienced"
        ? ["experience"]
        : [
            "experience",
            "internships",
            "projects",
          ]
    );

  const education =
    getPopulatedSections(
      prepared,
      ["education"]
    );

  const skills =
    getPopulatedSections(
      prepared,
      ["skills"]
    );

  const practicalWords = countWords(
    practical
      .map((section) => section.text)
      .join(" ")
  );

  const educationWords = countWords(
    education
      .map((section) => section.text)
      .join(" ")
  );

  const skillsWords = countWords(
    skills
      .map((section) => section.text)
      .join(" ")
  );

  const practicalPoints =
    ratioPoints(
      practicalWords,
      level === "experienced" ? 20 : 15,
      weights.practicalEvidence
    );

  const educationPoints =
    ratioPoints(
      educationWords,
      4,
      weights.education
    );

  const skillsPoints =
    ratioPoints(
      skillsWords,
      3,
      weights.skills
    );

  const relevantRanges =
    prepared.dates.ranges.filter(
      (range) =>
        level === "experienced"
          ? range.sectionId === "experience"
          : range.sectionId === "education"
    );

  const educationDates =
    prepared.dates.occurrences.filter(
      (date) =>
        date.sectionId === "education" &&
        date.date.year !== null
    );

  const reversed =
    relevantRanges.filter(
      (range) =>
        range.chronological === false
    );

  const validRanges =
    relevantRanges.filter(
      (range) =>
        range.chronological !== false
    );

  const hasDateEvidence =
    validRanges.length > 0 ||
    (
      level === "fresher" &&
      educationDates.length > 0
    );

  const datePoints =
    !hasDateEvidence
      ? 0
      : reversed.length > 0
        ? weights.dates / 2
        : weights.dates;

  return createQualityModule({
    id: "sections",
    label: "Section completeness",

    criteria: [
      createCriterion({
        id: "QSE_PRACTICAL",
        label: "Practical evidence",
        max: weights.practicalEvidence,
        points: practicalPoints,
        message:
          practicalPoints ===
            weights.practicalEvidence
            ? "Practical experience contains descriptive content."
            : level === "experienced"
              ? "Provide more detail about your professional experience."
              : "Describe relevant academic projects, internships or practical work.",
        evidence:
          getSectionEvidence(practical),
      }),

      createCriterion({
        id: "QSE_EDUCATION",
        label: "Education completeness",
        max: weights.education,
        points: educationPoints,
        message:
          educationPoints ===
            weights.education
            ? "Education contains descriptive information."
            : "Include your qualification and educational institution.",
        evidence:
          getSectionEvidence(education),
      }),

      createCriterion({
        id: "QSE_SKILLS",
        label: "Skills completeness",
        max: weights.skills,
        points: skillsPoints,
        message:
          skillsPoints === weights.skills
            ? "The skills section contains descriptive content."
            : "Populate the skills section with genuine competencies.",
        evidence:
          getSectionEvidence(skills),
      }),

      createCriterion({
        id: "QSE_DATES",
        label: "Date information",
        max: weights.dates,
        points: datePoints,
        message:
          reversed.length > 0
            ? "Review date ranges where the end date precedes the start date."
            : hasDateEvidence
              ? "Relevant date information is available."
              : level === "experienced"
                ? "Add clear employment date ranges."
                : "Add your education dates or graduation year.",
        evidence: createEvidence([
          ...relevantRanges.map(
            (range) => range.lineIndex
          ),
          ...(
            level === "fresher"
              ? educationDates.map(
                  (date) => date.lineIndex
                )
              : []
          ),
        ]),
      }),
    ],
  });
}