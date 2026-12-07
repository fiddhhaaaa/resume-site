import { PARSER_VERSION } from "@/lib/parsers";

import {
  PREPROCESSING_VERSION,
} from "@/lib/preprocessing";

import {
  QUALITY_CONFIG,
} from "@/config/quality";

import {
  STRUCTURE_STANDARD,
} from "@/config/structure";

export const CACHE_SCHEMA_VERSION = "1.0.0";

export const SCORING_ENGINE_VERSION = "1.1.0";

// Legacy cache compatibility.

export const RELEVANCE_ENGINE_VERSION =
  "legacy-keywords-1.0.0";

export const KNOWLEDGE_BASE_VERSION =
  "legacy-skill-dictionary-1.0.0";

// Automatic occupational scoring versions.

export const OCCUPATIONAL_ENGINE_VERSION =
  "1.0.0";

export const OCCUPATIONAL_KNOWLEDGE_VERSION =
  "esco-1.2.1-onet-31.0";

export const SCORING_VERSIONS = Object.freeze({
  cacheSchema: CACHE_SCHEMA_VERSION,

  parser: PARSER_VERSION,

  preprocessing: PREPROCESSING_VERSION,

  structure: STRUCTURE_STANDARD.version,

  quality: QUALITY_CONFIG.version,

  scoringEngine: SCORING_ENGINE_VERSION,

  relevance: RELEVANCE_ENGINE_VERSION,

  knowledgeBase: KNOWLEDGE_BASE_VERSION,
});

export type ScoringVersions = {
  readonly [Key in keyof typeof SCORING_VERSIONS]:
    string;
};

export function getScoringVersions(): ScoringVersions {
  return {
    ...SCORING_VERSIONS,
  };
}