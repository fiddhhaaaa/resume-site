export {
  KNOWLEDGE_CONFIG,
} from "@/config/knowledge";

export type {
  KnowledgeMarket,
  KnowledgeSource,
} from "@/config/knowledge";

export type * from "./types";

export {
  normalizeKnowledgeTerm,
  prepareLookupTerm,
  prepareLookupTerms,
  resolveLookupLimit,
} from "./normalize";

export {
  findOccupations,
  getOccupation,
  getOccupationTasks,
  getOccupationRatings,
  getOccupationProfile,
} from "./occupations";

export {
  findSkills,
  findSkillsBatch,
  getSkill,
  getOccupationSkills,
} from "./skills";

export {
  getMarketOverrides,
  getMarketKnowledge,
} from "./markets";
