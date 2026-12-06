import {
  getOccupationProfile,
} from "@/lib/knowledge";

import type {
  OccupationProfile,
  OccupationalSkill,
} from "@/lib/knowledge";

import type {
  RoleDetectionResult,
} from "@/lib/role-detection";

import type {
  SkillClassificationResult,
  ClassifiedSkillEvidence,
} from "./types";

import {
  calculateSkillImportance,
} from "./importance";

import type {
  SkillImportance,
} from "./importance";

export type SkillEvidenceStatus =
  | "demonstrated"
  | "listed"
  | "studied"
  | "conflicting"
  | "not-evidenced"
  | "unverified";

export interface OccupationalSkillAssessment {
  skillId: string;

  sourceId: string;

  label: string;

  importance: SkillImportance;

  evidenceStatus: SkillEvidenceStatus;

  evidenceWeight: number;

  recognizedInResume: boolean;

  potentialGap: boolean;
}

export interface OccupationalAssessmentResult {
  version: string;

  status:
    | "available"
    | "role-uncertain"
    | "incomplete"
    | "unavailable";

  occupationId: string | null;

  occupationTitle: string | null;

  skills: OccupationalSkillAssessment[];

  summary: {
    occupationalSkillCount: number;
    demonstratedCount: number;
    listedCount: number;
    studiedCount: number;
    conflictingCount: number;
    notEvidencedCount: number;
    unverifiedCount: number;
    potentialGapCount: number;
  };

  allowRecommendations: boolean;

  warnings: string[];
}

export type OccupationProfileLookup = (
  occupationId: string
) => Promise<OccupationProfile | null>;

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

function emptyResult(
  status: OccupationalAssessmentResult["status"],
  warnings: string[]
): OccupationalAssessmentResult {
  return {
    version: "1.0.0",

    status,

    occupationId: null,

    occupationTitle: null,

    skills: [],

    summary: {
      occupationalSkillCount: 0,
      demonstratedCount: 0,
      listedCount: 0,
      studiedCount: 0,
      conflictingCount: 0,
      notEvidencedCount: 0,
      unverifiedCount: 0,
      potentialGapCount: 0,
    },

    allowRecommendations: false,

    warnings,
  };
}

export function getSkillEvidenceStatus(
  evidence:
    | ClassifiedSkillEvidence
    | undefined,

  coverageComplete: boolean
): SkillEvidenceStatus {
  if (!evidence) {
    return coverageComplete
      ? "not-evidenced"
      : "unverified";
  }

  if (evidence.conflictingEvidence) {
    return "conflicting";
  }

  if (
    evidence.hasPositiveEvidence &&
    evidence.evidenceWeight > 0
  ) {
    if (
      evidence.hasDemonstratedEvidence &&
      evidence.contexts.demonstrated > 0
    ) {
      return "demonstrated";
    }

    if (evidence.contexts.listed > 0) {
      return "listed";
    }

    if (evidence.contexts.studied > 0) {
      return "studied";
    }
  }

  return coverageComplete
    ? "not-evidenced"
    : "unverified";
}

function skillKey(
  sourceId: string,
  skillId: string
): string {
  return JSON.stringify([
    sourceId,
    skillId,
  ]);
}

function relationPriority(
  skill: OccupationalSkill
): number {
  switch (skill.relation_type) {
    case "essential":
      return 5;

    case "competency":
    case "knowledge":
      return 4;

    case "software":
      return 3;

    case "optional":
      return 2;

    default:
      return 1;
  }
}

export function assessOccupationProfile(
  profile: OccupationProfile,

  classification: SkillClassificationResult,

  allowRoleRecommendations: boolean
): OccupationalAssessmentResult {
  if (!allowRoleRecommendations) {
    return emptyResult(
      "role-uncertain",
      [
        "Occupational recommendations require a sufficiently confident role."
      ]
    );
  }

  const warnings: string[] = [];

  const coverageComplete =
    classification.coverage.status ===
      "complete" &&

    !classification.coverage.truncated &&

    !profile.truncated.skills &&

    !profile.truncated.ratings;

  const evidenceById =
    new Map<
      string,
      ClassifiedSkillEvidence
    >();

  const duplicateEvidence =
    new Set<string>();

  for (const item of classification.skills) {
    const key = skillKey(
      item.skill.source_id,
      item.skill.id
    );

    if (evidenceById.has(key)) {
      duplicateEvidence.add(key);

      continue;
    }

    evidenceById.set(key, item);
  }

  const occupationalSkills =
    new Map<string, OccupationalSkill>();

  let invalidRelationship = false;

  for (const skill of profile.skills) {
    if (
      skill.source_id !==
        profile.occupation.source_id ||

      skill.relation_source_id !==
        profile.occupation.source_id
    ) {
      invalidRelationship = true;

      continue;
    }

    const key = skillKey(
      skill.source_id,
      skill.id
    );

    const previous =
      occupationalSkills.get(key);

    if (
      !previous ||
      relationPriority(skill) >
        relationPriority(previous)
    ) {
      occupationalSkills.set(
        key,
        skill
      );
    }
  }

  const complete =
    coverageComplete &&
    !invalidRelationship &&
    duplicateEvidence.size === 0;

  if (!complete) {
    warnings.push(
      "Occupational or resume evidence coverage is incomplete."
    );
  }

  if (invalidRelationship) {
    warnings.push(
      "Unverified cross-source relationships were excluded."
    );
  }

  if (duplicateEvidence.size > 0) {
    warnings.push(
      "Duplicate resume skill evidence requires verification."
    );
  }

  const skills: OccupationalSkillAssessment[] =
    [];

  for (const skill of occupationalSkills.values()) {
    const key = skillKey(
      skill.source_id,
      skill.id
    );

    const evidence =
      evidenceById.get(key);

    const importance =
      calculateSkillImportance(
        skill,
        profile.ratings,
        profile.occupation.id
      );

    const evidenceStatus =
      duplicateEvidence.has(key)
        ? "unverified"
        : getSkillEvidenceStatus(
            evidence,
            complete
          );

    skills.push({
      skillId: skill.id,

      sourceId: skill.source_id,

      label: skill.label,

      importance,

      evidenceStatus,

      evidenceWeight:
        duplicateEvidence.has(key)
          ? 0
          : evidence?.evidenceWeight ?? 0,

      recognizedInResume:
        evidence !== undefined,

      // Exact source matching alone cannot
      // establish a genuine skill gap.
      potentialGap: false,
    });
  }

  skills.sort(
    (a, b) =>
      compareText(
        a.label,
        b.label
      ) ||

      compareText(
        a.skillId,
        b.skillId
      )
  );

  const count = (
    status: SkillEvidenceStatus
  ): number =>
    skills.filter(
      (item) =>
        item.evidenceStatus === status
    ).length;

  warnings.push(
    "Skill matching uses exact source identifiers. Missing matches do not establish missing competencies."
  );

  warnings.push(
    "Occupational importance does not represent mandatory hiring requirements."
  );

  if (skills.length === 0) {
    warnings.push(
      "No occupational skill relationships were available."
    );
  }

  return {
    version: "1.0.0",

    status:
      !complete
        ? "incomplete"
        : skills.length === 0
          ? "unavailable"
          : "available",

    occupationId:
      profile.occupation.id,

    occupationTitle:
      profile.occupation.title,

    skills,

    summary: {
      occupationalSkillCount:
        skills.length,

      demonstratedCount:
        count("demonstrated"),

      listedCount:
        count("listed"),

      studiedCount:
        count("studied"),

      conflictingCount:
        count("conflicting"),

      notEvidencedCount:
        count("not-evidenced"),

      unverifiedCount:
        count("unverified"),

      potentialGapCount: 0,
    },

    allowRecommendations:
      complete &&
      skills.some(
        (item) =>
          item.importance.level !==
            "unverified" &&

          item.evidenceWeight > 0 &&

          item.evidenceStatus !==
            "conflicting" &&

          item.evidenceStatus !==
            "unverified"
      ),

    warnings,
  };
}

export async function assessDetectedOccupation(
  detection: RoleDetectionResult,

  classification: SkillClassificationResult,

  lookup: OccupationProfileLookup =
    getOccupationProfile
): Promise<OccupationalAssessmentResult> {
  const primary =
    detection.confidence.primaryRole;

  if (
    !primary ||
    detection.confidence.status !== "high" ||
    !detection.confidence.allowRoleRecommendations
  ) {
    return emptyResult(
      "role-uncertain",
      [
        "Automatic role detection is not sufficiently confident."
      ]
    );
  }

  if (
    detection.careerLevel !==
    classification.careerLevel
  ) {
    throw new Error(
      "Career level mismatch in occupational assessment."
    );
  }

  if (
    detection.document.coverage.status !==
      "complete" ||

    detection.document.coverage.truncated ||

    detection.ranking.coverage.status !==
      "complete" ||

    detection.ranking.coverage.truncated ||

    classification.coverage.status !==
      "complete" ||

    classification.coverage.truncated
  ) {
    return emptyResult(
      "incomplete",
      [
        "Incomplete analysis prevents occupational assessment."
      ]
    );
  }

  const profile =
    await lookup(
      primary.occupation.id
    );

  if (!profile) {
    return emptyResult(
      "unavailable",
      [
        "Occupational profile is unavailable."
      ]
    );
  }

  if (
    profile.occupation.id !==
      primary.occupation.id ||

    profile.occupation.source_id !==
      primary.occupation.source_id
  ) {
    return emptyResult(
      "incomplete",
      [
        "Returned occupational profile does not match the detected role."
      ]
    );
  }

  return assessOccupationProfile(
    profile,
    classification,
    true
  );
}