import type {
  KnowledgeMarket,
} from "@/config/knowledge";

export type KnowledgeMetadata =
  Record<string, unknown>;

export type OccupationMatchType =
  | "preferred"
  | "alternative"
  | "short"
  | "reported"
  | "hidden"
  | "regional";

export type SkillMatchType =
  | "preferred"
  | "alternative"
  | "hidden"
  | "abbreviation"
  | "regional";

export type SkillRelationType =
  | "essential"
  | "optional"
  | "software"
  | "competency"
  | "knowledge"
  | "regional";

export type KnowledgeCareerLevel =
  | "fresher"
  | "experienced";

export interface OccupationRecord {
  id: string;
  source_id: string;
  external_id: string;
  title: string;
  normalized_title: string;
  description: string | null;
  classification_code: string | null;
  isco_group: string | null;
  status: string;
  metadata: KnowledgeMetadata;
}

export interface OccupationMatch
  extends OccupationRecord {
  matched_alias: string;
  match_type: OccupationMatchType;
  match_priority: number;
}

export interface SkillRecord {
  id: string;
  source_id: string;
  external_id: string;
  label: string;
  normalized_label: string;
  skill_type: string;
  reuse_level: string | null;
  description: string | null;
  status: string;
  metadata: KnowledgeMetadata;
}

export interface SkillMatch extends SkillRecord {
  matched_alias: string;
  match_type: SkillMatchType;
  match_priority: number;
}

export interface OccupationalSkill
  extends SkillRecord {
  relation_type: SkillRelationType;
  relation_source_id: string;
  relation_metadata: KnowledgeMetadata;
}

export interface OccupationalTask {
  id: string;
  occupation_id: string;
  source_id: string;
  external_id: string;
  task_text: string;
  task_type: string | null;
  metadata: KnowledgeMetadata;
}

export interface OccupationalRating {
  id: string;
  occupation_id: string;
  source_id: string;
  skill_id: string | null;
  domain: string;
  element_id: string;
  element_name: string;
  scale_id: string;
  scale_name: string;
  category: string;
  data_value: number | null;
  scale_min: number | null;
  scale_max: number | null;
  sample_size: number | null;
  suppressed: boolean;
  not_relevant: boolean;
  metadata: KnowledgeMetadata;
}

export interface OccupationProfile {
  occupation: OccupationRecord;
  skills: OccupationalSkill[];
  tasks: OccupationalTask[];
  ratings: OccupationalRating[];

  truncated: {
    skills: boolean;
    tasks: boolean;
    ratings: boolean;
  };
}

export interface MarketOverride {
  id: string;
  occupation_id: string;
  skill_id: string | null;
  market: KnowledgeMarket;
  career_level:
    | "all"
    | KnowledgeCareerLevel;
  override_type:
    | "title"
    | "skill"
    | "qualification"
    | "certification"
    | "guidance";
  label: string;
  rationale: string;
  evidence_url: string;
  review_status: "verified";
  reviewed_at: Date;
  metadata: KnowledgeMetadata;
}

export interface MarketKnowledge {
  market: KnowledgeMarket;
  careerLevel: KnowledgeCareerLevel;
  status:
    | "verified-adaptations"
    | "source-only";
  overrides: MarketOverride[];
  notes: string[];
}

export interface LookupOptions {
  limit?: number;
  sourceId?: string;
}

export interface BatchSkillMatch {
  normalizedTerm: string;
  matches: SkillMatch[];
}
