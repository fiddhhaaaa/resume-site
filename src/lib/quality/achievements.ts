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
  normalizeComparison,
  ratioPoints,
} from "./utils";

const BULLET_RE =
  /^(?:[•●▪◦‣∙*–—-]|\d+[.)])\s*/u;

const ACTION_RE =
  /^(?:develop(?:ed|ing)?|build|built|design(?:ed|ing)?|implement(?:ed|ing)?|creat(?:e|ed|ing)|manag(?:e|ed|ing)|led|lead|coordinat(?:e|ed|ing)|analy[sz](?:e|ed|ing)|automat(?:e|ed|ing)|maintain(?:ed|ing)?|support(?:ed|ing)?|deliver(?:ed|ing)?|prepar(?:e|ed|ing)|conduct(?:ed|ing)?|organiz(?:e|ed|ing)|organis(?:e|ed|ing)|test(?:ed|ing)?|monitor(?:ed|ing)?|train(?:ed|ing)?|teach|taught|assist(?:ed|ing)?|handl(?:e|ed|ing)|process(?:ed|ing)?|review(?:ed|ing)?|resolv(?:e|ed|ing)|research(?:ed|ing)?|improv(?:e|ed|ing)|reduc(?:e|ed|ing)|increas(?:e|ed|ing)|achiev(?:e|ed|ing)|complet(?:e|ed|ing)|provid(?:e|ed|ing)|perform(?:ed|ing)?|contribut(?:e|ed|ing)|collaborat(?:e|ed|ing)|document(?:ed|ing)?|publish(?:ed|ing)?|deploy(?:ed|ing)?|launch(?:ed|ing)?|wrote|write|evaluat(?:e|ed|ing)|operat(?:e|ed|ing)|ensur(?:e|ed|ing))\b/i;

const METHOD_RE =
  /\b(?:using|through|with|via|by applying|based on|methodology|framework|tools|techniques|procedures|protocols|standards|software|systems|analysis|testing|research|assessment|inspection|planning)\b/i;

const OUTCOME_RE =
  /\b(?:improved|reduced|increased|achieved|saved|resolved|completed|delivered|deployed|launched|published|awarded|optimized|optimised|enhanced|streamlined|automated|resulted in|enabled|successfully|learned|demonstrated|accuracy|efficiency|reliability|quality|satisfaction|performance)\b/i;

const MEASUREMENT_RE =
  /(?:\b\d+(?:[.,]\d+)?\s*(?:%|percent\b|percentage points\b|hours?\b|minutes?\b|days?\b|weeks?\b|customers?\b|clients?\b|users?\b|students?\b|patients?\b|projects?\b|reports?\b|transactions?\b|employees?\b|members?\b|units?\b|records?\b|requests?\b|tickets?\b|orders?\b|files?\b|applications?\b|devices?\b|sites?\b|locations?\b|tonnes?\b|kg\b|km\b)|(?:₹|\$|AED\s*|INR\s*|USD\s*)\d[\d,.]*)/i;

type Statement = {
  text: string;
  lineIndex: number;
  words: number;
};

export function extractQualityStatements(
  input: QualityInput
): Statement[] {
  const sections =
    getPopulatedSections(
      input.prepared,
      [
        "experience",
        "internships",
        "projects",
      ]
    );

  const minimum =
    QUALITY_CONFIG.recommendations
      .statements.minimumWords;

  const seen = new Set<string>();

  const result: Statement[] = [];

  for (const section of sections) {
    for (const line of section.lines) {
      const text = line.text
        .replace(BULLET_RE, "")
        .trim();

      const words = countWords(text);

      if (words < minimum) {
        continue;
      }

      const key =
        normalizeComparison(text)
          .replace(/[.!?]+$/g, "");

      if (seen.has(key)) {
        continue;
      }

      seen.add(key);

      result.push({
        text,
        lineIndex: line.index,
        words,
      });
    }
  }

  return result;
}

export function scoreQualityAchievements(
  input: QualityInput
): QualityModuleResult {
  const { level } = input;

  const experienced =
    level === "experienced";

  const weights = experienced
    ? QUALITY_CONFIG.criteria
        .achievements.experienced
    : QUALITY_CONFIG.criteria
        .achievements.fresher;

  const statements =
    extractQualityStatements(input);

  const actionStatements =
    statements.filter(
      (statement) =>
        ACTION_RE.test(statement.text)
    );

  const methodStatements =
    statements.filter(
      (statement) =>
        METHOD_RE.test(statement.text)
    );

  const outcomeStatements =
    statements.filter(
      (statement) =>
        OUTCOME_RE.test(statement.text)
    );

  const quantifiedStatements =
    statements.filter(
      (statement) =>
        MEASUREMENT_RE.test(statement.text) &&
        (
          ACTION_RE.test(statement.text) ||
          OUTCOME_RE.test(statement.text)
        )
    );

  const preferredMaximum =
    QUALITY_CONFIG.recommendations
      .statements.preferredMaximumWords;

  const conciseStatements =
    statements.filter(
      (statement) =>
        statement.words <=
          preferredMaximum
    );

  const responsibilityWeight =
    experienced
      ? QUALITY_CONFIG.criteria
          .achievements.experienced
          .responsibilities
      : QUALITY_CONFIG.criteria
          .achievements.fresher
          .practicalEvidence;

  const contributionWeight =
    experienced
      ? QUALITY_CONFIG.criteria
          .achievements.experienced
          .contributions
      : QUALITY_CONFIG.criteria
          .achievements.fresher
          .individualContribution;

  const descriptionWeight =
    experienced
      ? QUALITY_CONFIG.criteria
          .achievements.experienced
          .actionLanguage
      : QUALITY_CONFIG.criteria
          .achievements.fresher
          .descriptions;

  function evidence(
    items: Statement[]
  ) {
    return createEvidence(
      items.map(
        (item) => item.lineIndex
      )
    );
  }

  const detailPoints =
    ratioPoints(
      statements.length,
      experienced ? 4 : 3,
      responsibilityWeight
    );

  const contributionPoints =
    ratioPoints(
      actionStatements.length,
      experienced ? 3 : 2,
      contributionWeight
    );

  const descriptionPoints =
    statements.length === 0
      ? 0
      : ratioPoints(
          experienced
            ? actionStatements.length
            : conciseStatements.length,
          statements.length,
          descriptionWeight
        );

  const methodPoints =
    ratioPoints(
      methodStatements.length,
      2,
      weights.methods
    );

  const outcomePoints =
    ratioPoints(
      outcomeStatements.length,
      2,
      weights.outcomes
    );

  const quantificationPoints =
    ratioPoints(
      quantifiedStatements.length,
      2,
      weights.quantification
    );

  return createQualityModule({
    id: "achievements",

    label:
      experienced
        ? "Experience and achievements"
        : "Projects and practical achievements",

    criteria: [
      createCriterion({
        id: "QA_DETAIL",
        label:
          experienced
            ? "Responsibilities"
            : "Practical evidence",
        max: responsibilityWeight,
        points: detailPoints,
        message:
          detailPoints === responsibilityWeight
            ? "Practical sections contain descriptive statements."
            : "Provide more detail about your work or academic projects.",
        evidence: evidence(statements),
      }),

      createCriterion({
        id: "QA_CONTRIBUTION",
        label: "Individual contributions",
        max: contributionWeight,
        points: contributionPoints,
        message:
          contributionPoints ===
            contributionWeight
            ? "Statements contain contribution and action indicators."
            : "Explain your own responsibilities and contributions.",
        evidence:
          evidence(actionStatements),
      }),

      createCriterion({
        id: "QA_DESCRIPTION",
        label:
          experienced
            ? "Action language"
            : "Concise descriptions",
        max: descriptionWeight,
        points: descriptionPoints,
        message:
          descriptionPoints ===
            descriptionWeight
            ? experienced
              ? "Descriptive statements use recognized action language."
              : "Practical descriptions are concise."
            : experienced
              ? "Start suitable work statements with specific action verbs."
              : "Keep project descriptions concise and focused.",
        evidence:
          evidence(
            experienced
              ? actionStatements
              : conciseStatements
          ),
      }),

      createCriterion({
        id: "QA_METHODS",
        label: "Methods and tools",
        max: weights.methods,
        points: methodPoints,
        message:
          methodPoints === weights.methods
            ? "Statements contain method or tool indicators."
            : "Describe the methods, tools or processes you used.",
        evidence:
          evidence(methodStatements),
      }),

      createCriterion({
        id: "QA_OUTCOMES",
        label: "Outcomes and results",
        max: weights.outcomes,
        points: outcomePoints,
        message:
          outcomePoints === weights.outcomes
            ? "Statements contain outcome indicators."
            : "Explain the actual outcomes, deliverables or learning achieved.",
        evidence:
          evidence(outcomeStatements),
      }),

      createCriterion({
        id: "QA_QUANTIFICATION",
        label: "Meaningful quantification",
        max: weights.quantification,
        points: quantificationPoints,
        message:
          quantificationPoints ===
            weights.quantification
            ? "Statements contain contextual numerical evidence."
            : "Where appropriate, include accurate figures describing scale or results.",
        evidence:
          evidence(quantifiedStatements),
      }),
    ],

    tips: [
      "Use only genuine responsibilities, outcomes and numerical evidence. Do not invent achievements.",
    ],
  });
}