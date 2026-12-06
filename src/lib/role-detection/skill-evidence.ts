import type {
  DocumentAnalysisResult,
  EvidenceContext,
} from "@/lib/nlp";

import type {
  RoleCareerLevel,
} from "./types";

export interface RoleSkillEvidence {
  skillId: string;
  sourceId: string;
  label: string;
  normalizedLabel: string;
  context: EvidenceContext;
  weight: number;
  conflicting: boolean;
}

export interface RoleSkillEvidenceResult {
  skills: RoleSkillEvidence[];
  excludedCount: number;
  truncated: boolean;
}

const MAXIMUM_SKILLS = 200;

const CONTEXT_WEIGHTS: Record<
  RoleCareerLevel,
  Record<EvidenceContext, number>
> = {
  experienced: {
    demonstrated: 1,
    listed: 0.6,
    studied: 0.4,
    aspirational: 0,
    negated: 0,
    incidental: 0,
    unknown: 0,
  },

  fresher: {
    demonstrated: 1,
    listed: 0.7,
    studied: 0.8,
    aspirational: 0,
    negated: 0,
    incidental: 0,
    unknown: 0,
  },
};

export function getRoleSkillWeight(
  context: EvidenceContext,
  level: RoleCareerLevel,
  conflicting = false
): number {
  const weight =
    CONTEXT_WEIGHTS[level][context];

  return conflicting
    ? weight * 0.5
    : weight;
}

export function extractRoleSkillEvidence(
  document: DocumentAnalysisResult,
  level: RoleCareerLevel
): RoleSkillEvidenceResult {
  const unique = new Map<
    string,
    RoleSkillEvidence
  >();

  let excludedCount = 0;

  for (const item of document.skills) {
    const weight = getRoleSkillWeight(
      item.strongestContext,
      level,
      item.conflictingEvidence
    );

    if (
      !item.hasPositiveEvidence ||
      weight <= 0
    ) {
      excludedCount++;
      continue;
    }

    const evidence: RoleSkillEvidence = {
      skillId: item.skill.id,
      sourceId: item.skill.source_id,
      label: item.skill.label,

      normalizedLabel:
        item.skill.normalized_label,

      context: item.strongestContext,

      weight,

      conflicting:
        item.conflictingEvidence,
    };

    const previous = unique.get(
      evidence.skillId
    );

    if (
      !previous ||
      evidence.weight > previous.weight
    ) {
      unique.set(
        evidence.skillId,
        evidence
      );
    }
  }

  const ranked = Array.from(
    unique.values()
  ).sort(
    (a, b) =>
      b.weight - a.weight ||
      a.skillId.localeCompare(b.skillId)
  );

  return {
    skills: ranked.slice(
      0,
      MAXIMUM_SKILLS
    ),

    excludedCount,

    truncated:
      ranked.length > MAXIMUM_SKILLS,
  };
}