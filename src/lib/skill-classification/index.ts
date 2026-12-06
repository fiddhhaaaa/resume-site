export {
  SKILL_CLASSIFICATION_CONFIG,
} from "@/config/skill-classification";

export type * from "./types";

export {
  getSkillCategoryLabel,
  classifySkill,
  calculateSkillEvidenceWeight,
  classifySkillEvidence,
  summarizeSkillCategories,
  classifyDocumentSkills,
} from "./classify";

export {
  createHierarchyBatches,
  getSkillHierarchyBatch,
} from "./hierarchy";

export type {
  SkillHierarchyResult,
  SkillHierarchyLookup,
} from "./hierarchy";

export {
  ESCO_TAXONOMY_RULES,
  matchTaxonomyCode,
  classifySkillWithHierarchy,
} from "./taxonomy";

export {
  classifyDocumentSkillsWithHierarchy,
} from "./enrich";

export type {
  EnrichedSkillClassificationResult,
} from "./enrich";

export {
  normalizeImportanceRating,
  getImportanceLevel,
  calculateSkillImportance,
} from "./importance";

export type {
  ImportanceLevel,
  SkillImportance,
} from "./importance";

export {
  getSkillEvidenceStatus,
  assessOccupationProfile,
  assessDetectedOccupation,
} from "./assessment";

export type {
  SkillEvidenceStatus,
  OccupationalSkillAssessment,
  OccupationalAssessmentResult,
  OccupationProfileLookup,
} from "./assessment";

export {
  analyzePreparedResumeSkills,
} from "./analyze";

export type {
  ResumeSkillAnalysisOptions,
  ResumeSkillAnalysisResult,
} from "./analyze";