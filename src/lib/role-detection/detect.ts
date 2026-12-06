import {
  ROLE_DETECTION_CONFIG,
} from "@/config/role-detection";

import {
  analyzePreparedResume,
} from "@/lib/nlp";

import type {
  DocumentAnalysisResult,
  VocabularyLookup,
} from "@/lib/nlp";

import type {
  PreparedResume,
} from "@/lib/preprocessing";

import {
  generatePreparedRoleCandidates,
} from "./candidates";

import {
  rankRoleCandidates,
} from "./ranking";

import type {
  RoleRankingResult,
} from "./ranking";

import {
  assessRoleConfidence,
} from "./confidence";

import type {
  RoleConfidenceResult,
} from "./confidence";

import type {
  RoleSkillLookup,
} from "./skill-lookup";

import type {
  RoleCareerLevel,
  RoleCandidateResult,
  OccupationBatchLookup,
} from "./types";

export interface RoleDetectionOptions {
  document?: DocumentAnalysisResult;

  vocabularyLookup?: VocabularyLookup;

  occupationLookup?: OccupationBatchLookup;

  skillLookup?: RoleSkillLookup;
}

export interface RoleDetectionResult {
  version: string;

  careerLevel: RoleCareerLevel;

  document: DocumentAnalysisResult;

  candidates: RoleCandidateResult;

  ranking: RoleRankingResult;

  confidence: RoleConfidenceResult;

  warnings: string[];
}

export async function detectPreparedResumeRole(
  prepared: PreparedResume,

  level: RoleCareerLevel,

  options: RoleDetectionOptions = {}
): Promise<RoleDetectionResult> {
  if (
    level !== "fresher" &&
    level !== "experienced"
  ) {
    throw new Error(
      "Unsupported role detection career level."
    );
  }

  const document =
    options.document ??
    await analyzePreparedResume(
      prepared,
      options.vocabularyLookup
    );

  const candidates =
    await generatePreparedRoleCandidates(
      prepared,
      options.occupationLookup
    );

  const ranking =
    await rankRoleCandidates(
      candidates,
      document,
      level,
      options.skillLookup
    );

  const confidence =
    assessRoleConfidence(ranking);

  const documentWarnings =
    document.warnings.map(
      (warning) =>
        warning.code +
        ": " +
        warning.message
    );

  return {
    version:
      ROLE_DETECTION_CONFIG.version,

    careerLevel: level,

    document,

    candidates,

    ranking,

    confidence,

    warnings: Array.from(
      new Set([
        ...documentWarnings,
        ...candidates.warnings,
        ...ranking.warnings,
        ...confidence.reasons,
      ])
    ),
  };
}