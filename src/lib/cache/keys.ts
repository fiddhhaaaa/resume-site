import type {
  Level,
  Market,
} from "@/lib/types";

import {
  SCORING_VERSIONS,
  type ScoringVersions,
} from "@/config/scoring-versions";

import {
  sha256,
  isSha256,
  createJobDescriptionFingerprint,
} from "./fingerprint";

export type QualityCacheInput = {
  resumeFingerprint: string;
  level: Level;
  applyingTo: Market;
};

export type RelevanceCacheInput =
  QualityCacheInput & {
    role: string | null;
    jobAd: string;
  };

export type ScoringCacheKeys = {
  quality: string;
  relevance: string | null;
};

function validateBaseInput(
  input: QualityCacheInput
): void {
  if (!isSha256(input.resumeFingerprint)) {
    throw new Error(
      "Invalid resume fingerprint."
    );
  }

  if (
    input.level !== "fresher" &&
    input.level !== "experienced"
  ) {
    throw new Error(
      "Invalid career level."
    );
  }

  if (
    input.applyingTo !== "IN" &&
    input.applyingTo !== "AE"
  ) {
    throw new Error(
      "Invalid target market."
    );
  }
}

function validateVersions(
  versions: ScoringVersions
): void {
  const requiredKeys = [
    "cacheSchema",
    "parser",
    "preprocessing",
    "structure",
    "quality",
    "scoringEngine",
    "relevance",
    "knowledgeBase",
  ] as const;

  for (const key of requiredKeys) {
    const value = versions[key];

    if (
      typeof value !== "string" ||
      value.trim().length === 0
    ) {
      throw new Error(
        `Invalid scoring version: ${key}`
      );
    }
  }
}

export function createQualityCacheKey(
  input: QualityCacheInput,

  versions: ScoringVersions =
    SCORING_VERSIONS
): string {
  validateBaseInput(input);

  validateVersions(versions);

  // Explicit field order ensures deterministic
  // serialization.
  //
  // Role, job description and occupational
  // knowledge are intentionally excluded.

  const payload = {
    namespace: "resume-quality",

    cacheSchema: versions.cacheSchema,

    resumeFingerprint:
      input.resumeFingerprint,

    level: input.level,

    applyingTo: input.applyingTo,

    parserVersion: versions.parser,

    preprocessingVersion:
      versions.preprocessing,

    structureVersion:
      versions.structure,

    qualityVersion:
      versions.quality,

    scoringEngineVersion:
      versions.scoringEngine,
  };

  return `quality:${sha256(
    JSON.stringify(payload)
  )}`;
}

export function createRelevanceCacheKey(
  input: RelevanceCacheInput,

  versions: ScoringVersions =
    SCORING_VERSIONS
): string | null {
  validateBaseInput(input);

  validateVersions(versions);

  if (
    input.role !== null &&
    typeof input.role !== "string"
  ) {
    throw new Error(
      "Invalid target role."
    );
  }

  if (typeof input.jobAd !== "string") {
    throw new Error(
      "Invalid job description."
    );
  }

  const hasRole = Boolean(input.role);

  const hasJobAd =
    input.jobAd.trim().length > 0;

  // No relevance calculation is required.

  if (!hasRole && !hasJobAd) {
    return null;
  }

  const payload = {
    namespace: "resume-relevance",

    cacheSchema: versions.cacheSchema,

    resumeFingerprint:
      input.resumeFingerprint,

    level: input.level,

    applyingTo: input.applyingTo,

    parserVersion: versions.parser,

    preprocessingVersion:
      versions.preprocessing,

    scoringEngineVersion:
      versions.scoringEngine,

    relevanceVersion:
      versions.relevance,

    knowledgeBaseVersion:
      versions.knowledgeBase,

    role: input.role,

    jobDescriptionFingerprint:
      createJobDescriptionFingerprint(
        input.jobAd
      ),
  };

  return `relevance:${sha256(
    JSON.stringify(payload)
  )}`;
}

export function createScoringCacheKeys(
  input: RelevanceCacheInput,

  versions: ScoringVersions =
    SCORING_VERSIONS
): ScoringCacheKeys {
  return {
    quality: createQualityCacheKey(
      input,
      versions
    ),

    relevance: createRelevanceCacheKey(
      input,
      versions
    ),
  };
}

export function isQualityCacheKey(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    /^quality:[a-f0-9]{64}$/.test(value)
  );
}

export function isRelevanceCacheKey(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    /^relevance:[a-f0-9]{64}$/.test(value)
  );
}