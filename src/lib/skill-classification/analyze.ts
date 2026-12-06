import {
  SKILL_CLASSIFICATION_CONFIG,
} from "@/config/skill-classification";

import {
  detectPreparedResumeRole,
} from "@/lib/role-detection";

import type {
  RoleDetectionResult,
  RoleDetectionOptions,
} from "@/lib/role-detection/detect";

import type {
  PreparedResume,
} from "@/lib/preprocessing";

import {
  classifyDocumentSkillsWithHierarchy,
} from "./enrich";

import type {
  EnrichedSkillClassificationResult,
} from "./enrich";

import {
  assessDetectedOccupation,
} from "./assessment";

import type {
  OccupationalAssessmentResult,
  OccupationProfileLookup,
} from "./assessment";

import type {
  SkillHierarchyLookup,
} from "./hierarchy";

import type {
  SkillCareerLevel,
} from "./types";

export interface ResumeSkillAnalysisOptions
  extends RoleDetectionOptions {
  hierarchyLookup?: SkillHierarchyLookup;

  profileLookup?: OccupationProfileLookup;
}

export interface ResumeSkillAnalysisResult {
  version: string;

  careerLevel: SkillCareerLevel;

  detection: RoleDetectionResult;

  classification:
    EnrichedSkillClassificationResult;

  assessment:
    OccupationalAssessmentResult;

  coverage: {
    status:
      | "complete"
      | "partial"
      | "empty";

    nlpComplete: boolean;

    roleDetectionComplete: boolean;

    classificationComplete: boolean;

    occupationalAssessmentAvailable:
      boolean;

    allowRoleRecommendations: boolean;
  };

  warnings: string[];
}

export async function analyzePreparedResumeSkills(
  prepared: PreparedResume,

  level: SkillCareerLevel,

  options: ResumeSkillAnalysisOptions = {}
): Promise<ResumeSkillAnalysisResult> {
  if (
    level !== "fresher" &&
    level !== "experienced"
  ) {
    throw new Error(
      "Unsupported skill analysis career level."
    );
  }

  const detection =
    await detectPreparedResumeRole(
      prepared,
      level,
      {
        document: options.document,

        vocabularyLookup:
          options.vocabularyLookup,

        occupationLookup:
          options.occupationLookup,

        skillLookup:
          options.skillLookup,
      }
    );

  const classification =
    await classifyDocumentSkillsWithHierarchy(
      detection.document,
      level,
      options.hierarchyLookup
    );

  const assessment =
    await assessDetectedOccupation(
      detection,
      classification,
      options.profileLookup
    );

  const nlpComplete =
    detection.document.coverage.status ===
      "complete" &&

    !detection.document.coverage.truncated;

  const roleDetectionComplete =
    detection.ranking.coverage.status ===
      "complete" &&

    !detection.ranking.coverage.truncated;

  const classificationComplete =
    classification.coverage.status ===
      "complete" &&

    !classification.coverage.truncated;

  const occupationalAssessmentAvailable =
    assessment.status === "available";

  const partial =
    detection.document.coverage.status ===
      "partial" ||

    detection.document.coverage.truncated ||

    !roleDetectionComplete ||

    classification.coverage.status ===
      "partial" ||

    classification.coverage.truncated ||

    assessment.status === "incomplete" ||

    (
      detection.confidence
        .allowRoleRecommendations &&

      assessment.status === "unavailable"
    );

  const empty =
    detection.document.coverage.status ===
      "empty" &&

    classification.skills.length === 0 &&

    detection.ranking.roles.length === 0;

  const status =
    partial
      ? "partial"
      : empty
        ? "empty"
        : "complete";

  const allowRoleRecommendations =
    status === "complete" &&

    nlpComplete &&

    roleDetectionComplete &&

    classificationComplete &&

    occupationalAssessmentAvailable &&

    detection.confidence.status === "high" &&

    detection.confidence
      .allowRoleRecommendations &&

    assessment.allowRecommendations;

  return {
    version:
      SKILL_CLASSIFICATION_CONFIG.version,

    careerLevel: level,

    detection,

    classification,

    assessment,

    coverage: {
      status,

      nlpComplete,

      roleDetectionComplete,

      classificationComplete,

      occupationalAssessmentAvailable,

      allowRoleRecommendations,
    },

    warnings: Array.from(
      new Set([
        ...detection.warnings,

        ...classification.warnings,

        ...assessment.warnings,
      ])
    ),
  };
}