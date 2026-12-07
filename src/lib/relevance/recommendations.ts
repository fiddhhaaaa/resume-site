import {
  RELEVANCE_CONFIG,
} from "@/config/relevance";

import type {
  ResumeSkillAnalysisResult,
} from "@/lib/skill-classification";

import {
  evaluateRelevanceCoverage,
} from "./coverage";

import {
  isCoreOccupationalSkill,
  isSupplementaryOccupationalSkill,
} from "./components";

import type {
  RelevanceCareerLevel,
  RelevanceEvidenceRecord,
} from "./types";

export type RecommendationPriority =
  | "high"
  | "medium"
  | "low";

export type RecommendationKind =
  | "strengthen-core-evidence"
  | "strengthen-supplementary-evidence"
  | "highlight-academic-evidence"
  | "connect-learning-to-practice"
  | "clarify-professional-focus"
  | "improve-evidence-clarity";

export interface RelevanceRecommendation {
  id: string;

  kind: RecommendationKind;

  priority: RecommendationPriority;

  title: string;

  message: string;

  reason: string;

  skillId: string | null;

  sourceId: string | null;

  skillLabel: string | null;

  occupationSpecific: boolean;
}

export interface RelevanceRecommendationResult {
  version: string;

  careerLevel: RelevanceCareerLevel;

  status:
    | "available"
    | "general-only"
    | "unavailable"
    | "no-improvements";

  occupationId: string | null;

  occupationTitle: string | null;

  recommendations:
    RelevanceRecommendation[];

  totalCandidates: number;

  omittedCount: number;

  notes: string[];
}

const PRIORITY_ORDER: Record<
  RecommendationPriority,
  number
> = {
  high: 0,
  medium: 1,
  low: 2,
};

function compareText(
  a: string,
  b: string
): number {
  return a === b
    ? 0
    : a < b
      ? -1
      : 1;
}

export function createSkillRecommendation(
  item: RelevanceEvidenceRecord,

  level: RelevanceCareerLevel
): RelevanceRecommendation | null {
  if (
    level !== "experienced" &&
    level !== "fresher"
  ) {
    throw new Error(
      "Unsupported recommendation career level."
    );
  }

  if (
    !item.skillId.trim() ||

    !item.sourceId.trim() ||

    !item.label.trim() ||

    !Number.isFinite(
      item.evidenceWeight
    ) ||

    item.evidenceWeight <= 0 ||

    item.evidenceWeight > 1
  ) {
    return null;
  }

  if (
    item.evidenceStatus !== "listed" &&
    item.evidenceStatus !== "studied"
  ) {
    return null;
  }

  const core =
    isCoreOccupationalSkill(item);

  const supplementary =
    isSupplementaryOccupationalSkill(
      item
    );

  if (!core && !supplementary) {
    return null;
  }

  const base = {
    skillId: item.skillId,

    sourceId: item.sourceId,

    skillLabel: item.label,

    occupationSpecific: true,
  };

  const priority:
    RecommendationPriority =
      core ? "high" : "medium";

  const reason = core
    ? "This skill has core occupational importance under the current source-based assessment."
    : "This skill has supplementary occupational relevance under the current source-based assessment.";

  const id =
    JSON.stringify([
      item.sourceId,
      item.skillId,
    ]);

  if (
    item.evidenceStatus === "studied"
  ) {
    if (level === "fresher") {
      return {
        ...base,

        id:
          "academic:" + id,

        kind:
          "highlight-academic-evidence",

        priority,

        title:
          "Highlight academic evidence for " +
          item.label,

        message:
          "If you completed relevant coursework, training or academic projects involving " +
          item.label +
          ", describe what you learned, applied or produced. Include only genuine evidence.",

        reason,
      };
    }

    return {
      ...base,

      id:
        "application:" + id,

      kind:
        "connect-learning-to-practice",

      priority,

      title:
        "Connect learning to practical application: " +
        item.label,

      message:
        "If you have applied " +
        item.label +
        " in professional work, projects or practical training, describe that application and its actual outcome. Do not claim experience you do not have.",

      reason,
    };
  }

  const message =
    level === "fresher"

      ? "If you have used " +
        item.label +
        " in academic projects, internships, training or personal projects, explain your contribution and the actual result."

      : "If you have applied " +
        item.label +
        " in professional work or relevant projects, describe the task, your contribution and any genuine outcome.";

  return {
    ...base,

    id:
      "strengthen:" + id,

    kind:
      core

        ? "strengthen-core-evidence"

        : "strengthen-supplementary-evidence",

    priority,

    title:
      "Strengthen evidence for " +
      item.label,

    message,

    reason,
  };
}

export function prioritizeRecommendations(
  recommendations:
    readonly RelevanceRecommendation[],

  limit: number = 
    RELEVANCE_CONFIG.limits
      .maximumRecommendations
): RelevanceRecommendation[] {
  if (
    !Number.isSafeInteger(limit) ||

    limit < 1 ||

    limit >
      RELEVANCE_CONFIG.limits
        .maximumRecommendations
  ) {
    throw new Error(
      "Invalid recommendation limit."
    );
  }

  const sorted =
    [...recommendations].sort(
      (a, b) =>
        PRIORITY_ORDER[a.priority] -
        PRIORITY_ORDER[b.priority] ||

        compareText(a.id, b.id) ||

        compareText(
          a.message,
          b.message
        )
    );

  const seen =
    new Set<string>();

  const selected:
    RelevanceRecommendation[] = [];

  for (const item of sorted) {
    const key =
      item.skillId !== null &&
      item.sourceId !== null

        ? JSON.stringify([
            item.sourceId,
            item.skillId,
          ])

        : item.id;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);

    selected.push({
      ...item,
    });

    if (
      selected.length >= limit
    ) {
      break;
    }
  }

  return selected;
}

function createGeneralRecommendation(
  level: RelevanceCareerLevel,

  uncertainRole: boolean
): RelevanceRecommendation {
  if (uncertainRole) {
    return {
      id:
        "general:professional-focus",

      kind:
        "clarify-professional-focus",

      priority: "medium",

      title:
        "Clarify your professional focus",

      message:
        level === "fresher"

          ? "Make your genuine career interests, relevant education and project experience clear in your professional summary."

          : "Make your actual professional title, responsibilities and relevant experience clear and consistent throughout the resume.",

      reason:
        "The available resume evidence did not establish a sufficiently confident occupational identification.",

      skillId: null,

      sourceId: null,

      skillLabel: null,

      occupationSpecific: false,
    };
  }

  return {
    id:
      "general:evidence-clarity",

    kind:
      "improve-evidence-clarity",

    priority: "medium",

    title:
      "Make your existing skills easier to assess",

    message:
      level === "fresher"

        ? "Describe genuine coursework, projects, internships or training that demonstrate how you applied your existing skills."

        : "Describe genuine responsibilities, projects and outcomes that demonstrate how you applied your existing skills.",

    reason:
      "There is insufficient verified occupational evidence for detailed personalized recommendations.",

    skillId: null,

    sourceId: null,

    skillLabel: null,

    occupationSpecific: false,
  };
}

export function generateRelevanceRecommendations(
  analysis: ResumeSkillAnalysisResult
): RelevanceRecommendationResult {
  const coverage =
    evaluateRelevanceCoverage(
      analysis
    );

  const level =
    coverage.careerLevel;

  const result:
    RelevanceRecommendationResult = {
      version:
        RELEVANCE_CONFIG.version,

      careerLevel: level,

      status: "unavailable",

      occupationId: null,

      occupationTitle: null,

      recommendations: [],

      totalCandidates: 0,

      omittedCount: 0,

      notes: [
        "Recommendations are based on available resume evidence.",

        "Missing evidence does not establish missing competency.",

        "Include only truthful skills, experience, qualifications and outcomes.",

        "Recommendations do not modify the resume quality score.",
      ],
    };

  const incomplete =
    analysis.coverage.status !==
      "complete" ||

    !analysis.coverage.nlpComplete ||

    !analysis.coverage
      .roleDetectionComplete ||

    !analysis.coverage
      .classificationComplete ||

    analysis.detection.document
      .coverage.status !==
        "complete" ||

    analysis.detection.document
      .coverage.truncated ||

    analysis.detection.ranking
      .coverage.status !==
        "complete" ||

    analysis.detection.ranking
      .coverage.truncated ||

    analysis.classification
      .coverage.status !==
        "complete" ||

    analysis.classification
      .coverage.truncated ||

    coverage.status ===
      "incomplete";

  if (incomplete) {
    result.notes.push(
      "Incomplete analysis prevents reliable personalized recommendations."
    );

    return result;
  }

  if (
    coverage.status ===
      "role-uncertain" ||

    coverage.status ===
      "insufficient-evidence"
  ) {
    result.status =
      "general-only";

    result.recommendations = [
      createGeneralRecommendation(
        level,

        coverage.status ===
          "role-uncertain"
      ),
    ];

    result.totalCandidates = 1;

    return result;
  }

  if (
    coverage.status !== "eligible" ||

    !coverage.allowEvidenceAssessment ||

    !coverage.allowRecommendations
  ) {
    result.notes.push(
      "Occupational recommendations are not authorized by the current assessment."
    );

    return result;
  }

  result.occupationId =
    coverage.occupationId;

  result.occupationTitle =
    coverage.occupationTitle;

  const candidates:
    RelevanceRecommendation[] = [];

  for (
    const item of
      coverage.evidence
  ) {
    const recommendation =
      createSkillRecommendation(
        item,
        level
      );

    if (recommendation) {
      candidates.push(
        recommendation
      );
    }
  }

  const selected =
    prioritizeRecommendations(
      candidates
    );

  result.recommendations =
    selected;

  result.totalCandidates =
    candidates.length;

  result.omittedCount =
    candidates.length -
    selected.length;

  result.status =
    selected.length > 0

      ? "available"

      : "no-improvements";

  if (
    result.status ===
      "no-improvements"
  ) {
    result.notes.push(
      "No additional skill-specific evidence improvements were identified within the verified occupational evidence."
    );

    result.notes.push(
      "This does not establish that the resume satisfies every occupational requirement."
    );
  }

  if (result.omittedCount > 0) {
    result.notes.push(
      "Recommendations are limited to the highest-priority evidence improvements."
    );
  }

  return result;
}