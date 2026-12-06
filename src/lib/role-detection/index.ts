export {
  ROLE_DETECTION_CONFIG,
} from "@/config/role-detection";

export type * from "./types";

export {
  extractRoleTitlePhrases,
  extractRoleEvidence,
} from "./evidence";

export {
  findOccupationsBatch,
} from "./lookup";

export {
  createRoleLookupBatches,
  generateRoleCandidates,
  generatePreparedRoleCandidates,
} from "./candidates";

export {
  getRoleSkillWeight,
  extractRoleSkillEvidence,
} from "./skill-evidence";

export type {
  RoleSkillEvidence,
  RoleSkillEvidenceResult,
} from "./skill-evidence";

export {
  findOccupationsBySkills,
} from "./skill-lookup";

export type {
  RoleSkillRelation,
  RoleSkillLookupResult,
  RoleSkillLookup,
} from "./skill-lookup";

export {
  calculateSkillSpecificity,
  calculateTitleScore,
  calculateSkillContribution,
  calculateOccupationSkillScore,
  rankRoleCandidates,
} from "./ranking";

export type {
  RankedSkillMatch,
  RankedRole,
  RoleRankingResult,
} from "./ranking";

export {
  ROLE_CONFIDENCE_CONFIG,
  hasStrongDeclaredTitle,
  countDemonstratedSkills,
  assessRoleConfidence,
} from "./confidence";

export type {
  RoleConfidenceStatus,
  RoleConfidenceResult,
} from "./confidence";

export {
  detectPreparedResumeRole,
} from "./detect";

export type {
  RoleDetectionOptions,
  RoleDetectionResult,
} from "./detect";