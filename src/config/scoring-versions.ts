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

// Version of the cache key format.

export const CACHE_SCHEMA_VERSION = "1.0.0";

// Version of the existing scoring adapter.
//
// Increment this when compatibility fields
// or scoring orchestration change.

export const SCORING_ENGINE_VERSION = "1.0.0";

// Existing preliminary relevance engine.
//
// Keep synchronized with relevance.ts until
// the relevance engine is centralized.

export const RELEVANCE_ENGINE_VERSION =
  "legacy-keywords-1.0.0";

// Current occupational knowledge source.

export const KNOWLEDGE_BASE_VERSION =
  "legacy-skill-dictionary-1.0.0";

// Central version snapshot.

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