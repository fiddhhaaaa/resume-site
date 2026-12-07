export {
  RELEVANCE_CONFIG,
} from "@/config/relevance";

export type * from "./types";

export {
  validateRelevanceCareerLevel,
  getRelevanceWeights,
  isPositiveOccupationalEvidence,
  hasVerifiedOccupationalImportance,
  evaluateRelevanceCoverage,
} from "./coverage";

export {
  roundRelevancePoints,
  isCoreOccupationalSkill,
  isSupplementaryOccupationalSkill,
  calculateEvidenceStrength,
  calculateRelevanceComponents,
} from "./components";

export {
  scoreOccupationalRelevance,
} from "./score";

export {
  createSkillRecommendation,
  prioritizeRecommendations,
  generateRelevanceRecommendations,
} from "./recommendations";

export type {
  RecommendationPriority,
  RecommendationKind,
  RelevanceRecommendation,
  RelevanceRecommendationResult,
} from "./recommendations";