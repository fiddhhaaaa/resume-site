import type {
  RelevanceCareerLevel,
  RelevanceComponentId,
} from "@/config/relevance";

import type {
  ImportanceLevel,
  SkillEvidenceStatus,
} from "@/lib/skill-classification";

export type {
  RelevanceCareerLevel,
  RelevanceComponentId,
};

export type OccupationalRelevanceStatus =
  | "available"
  | "provisional"
  | "role-uncertain"
  | "incomplete"
  | "insufficient-evidence"
  | "unavailable";

export type RelevanceCoverageReason =
  | "ROLE_CONFIDENCE_INSUFFICIENT"
  | "NLP_INCOMPLETE"
  | "ROLE_DETECTION_INCOMPLETE"
  | "CLASSIFICATION_INCOMPLETE"
  | "ASSESSMENT_INCOMPLETE"
  | "ASSESSMENT_UNAVAILABLE"
  | "RECOMMENDATIONS_BLOCKED"
  | "CAREER_LEVEL_MISMATCH"
  | "OCCUPATION_MISMATCH"
  | "DUPLICATE_EVIDENCE"
  | "INVALID_EVIDENCE"
  | "EVIDENCE_LIMIT_EXCEEDED"
  | "INSUFFICIENT_MATCHED_SKILLS"
  | "INSUFFICIENT_IMPORTANCE_EVIDENCE"
  | "INSUFFICIENT_DEMONSTRATED_SKILLS"
  | "OVERALL_SCORE_NOT_CALIBRATED";

export interface RelevanceCoverageIssue {
  code: RelevanceCoverageReason;

  message: string;
}

export interface RelevanceEvidenceRecord {
  skillId: string;

  sourceId: string;

  label: string;

  importance: ImportanceLevel;

  normalizedImportance: number | null;

  evidenceStatus: SkillEvidenceStatus;

  evidenceWeight: number;
}

export interface RelevanceCoverageResult {
  status:
    | "eligible"
    | "role-uncertain"
    | "incomplete"
    | "insufficient-evidence"
    | "unavailable";

  careerLevel: RelevanceCareerLevel;

  occupationId: string | null;

  occupationTitle: string | null;

  occupationSourceId: string | null;

  occupationalSkillCount: number;

  matchedSkillCount: number;

  verifiedImportanceSkillCount: number;

  demonstratedSkillCount: number;

  listedSkillCount: number;

  studiedSkillCount: number;

  conflictingSkillCount: number;

  notEvidencedSkillCount: number;

  unverifiedSkillCount: number;

  evidence: RelevanceEvidenceRecord[];

  allowEvidenceAssessment: boolean;

  allowOverallScore: boolean;

  allowRecommendations: boolean;

  issues: RelevanceCoverageIssue[];
}

export interface RelevanceComponentResult {
  id: RelevanceComponentId;

  label: string;

  status:
    | "assessed"
    | "partial"
    | "unassessed";

  points: number | null;

  max: number;

  assessedMax: number;

  unassessedMax: number;

  evidenceCount: number;

  notes: string[];
}

export interface OccupationalRelevanceResult {
  name: string;

  version: string;

  careerLevel: RelevanceCareerLevel;

  status: OccupationalRelevanceStatus;

  score: number | null;

  maximumScore: number;

  occupationId: string | null;

  occupationTitle: string | null;

  occupationSourceId: string | null;

  components: RelevanceComponentResult[];

  coverage: RelevanceCoverageResult;

  notes: string[];
}