import type {
  SkillCategory,
} from "@/config/skill-classification";

import type {
  SkillRecord,
} from "@/lib/knowledge";

import type {
  EvidenceContext,
  NLPSection,
} from "@/lib/nlp";

export type {
  SkillCategory,
};

export type SkillCareerLevel =
  | "fresher"
  | "experienced";

export type ClassificationMethod =
  | "source-type"
  | "source-metadata"
  | "source-hierarchy"
  | "unclassified";

export type ClassificationConfidence =
  | "high"
  | "moderate"
  | "unknown";

export interface SkillGroup {
  id: string;
  sourceId: string;
  externalId: string;
  label: string;
  code: string | null;
  depth: number;
}

export interface SkillClassification {
  skillId: string;
  sourceId: string;
  externalId: string;

  label: string;
  normalizedLabel: string;

  category: SkillCategory;
  categoryLabel: string;

  sourceSkillType: string;
  sourceCategory: string | null;
  reuseLevel: string | null;

  method: ClassificationMethod;
  confidence: ClassificationConfidence;

  groups: SkillGroup[];

  reasons: string[];
}

export interface ClassifiedSkillEvidence {
  skill: SkillRecord;

  classification: SkillClassification;

  occurrenceCount: number;

  contexts: Record<
    EvidenceContext,
    number
  >;

  sections: NLPSection[];

  strongestContext: EvidenceContext;

  hasPositiveEvidence: boolean;

  hasDemonstratedEvidence: boolean;

  hasNegatedEvidence: boolean;

  conflictingEvidence: boolean;

  evidenceWeight: number;
}

export interface SkillCategorySummary {
  category: SkillCategory;
  label: string;

  skillCount: number;

  positiveSkillCount: number;

  demonstratedSkillCount: number;

  conflictingSkillCount: number;

  skills: ClassifiedSkillEvidence[];
}

export interface SkillClassificationResult {
  version: string;

  careerLevel: SkillCareerLevel;

  skills: ClassifiedSkillEvidence[];

  categories: SkillCategorySummary[];

  coverage: {
    status:
      | "complete"
      | "partial"
      | "empty";

    inputSkillCount: number;

    processedSkillCount: number;

    classifiedSkillCount: number;

    unclassifiedSkillCount: number;

    positiveSkillCount: number;

    demonstratedSkillCount: number;

    conflictingSkillCount: number;

    truncated: boolean;
  };

  warnings: string[];
}