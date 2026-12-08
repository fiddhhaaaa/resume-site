import {
  ROLE_DETECTION_CONFIG,
} from "@/config/role-detection";

import type {
  PreparedResume,
} from "@/lib/preprocessing";

import type {
  OccupationMatch,
} from "@/lib/knowledge";

import {
  extractRoleEvidence,
} from "./evidence";

import {
  findOccupationsBatch,
} from "./lookup";

import type {
  OccupationBatchLookup,
  RoleEvidenceResult,
  RoleCandidate,
  RoleCandidateEvidence,
  RoleCandidateResult,
  RoleTitlePhrase,
} from "./types";

const LIMITS =
  ROLE_DETECTION_CONFIG.limits;

export function createRoleLookupBatches(
  terms: string[]
): string[][] {
  const unique = Array.from(
    new Set(terms)
  );

  const batches: string[][] = [];

  for (
    let index = 0;
    index < unique.length;
    index += LIMITS.maximumLookupBatch
  ) {
    batches.push(
      unique.slice(
        index,
        index +
          LIMITS.maximumLookupBatch
      )
    );
  }

  return batches;
}

function calculateAmbiguityFactor(
  normalizedTerm: string,
  match: OccupationMatch,
  distinctOccupationCount: number
): number {
  const exactCanonicalMatch =
    match.normalized_title ===
    normalizedTerm;

  if (exactCanonicalMatch) {
    return 1;
  }

  if (distinctOccupationCount <= 1) {
    return 1;
  }

  return 1 / Math.sqrt(
    distinctOccupationCount
  );
}

function calculateEvidenceStrength(
  phrase: RoleTitlePhrase,
  match: OccupationMatch,
  distinctOccupationCount: number
): number {
  const aliasFactor =
    Math.max(
      0,
      Math.min(
        100,
        match.match_priority
      )
    ) / 100;

  const intentFactor =
    phrase.intent === "aspirational"
      ? 0.6
      : 1;

  const completenessFactor =
    phrase.wholeLine
      ? 1
      : 0.85;

  const ambiguityFactor =
    calculateAmbiguityFactor(
      phrase.normalizedTerm,
      match,
      distinctOccupationCount
    );

  return Math.round(
    phrase.strength *
      aliasFactor *
      intentFactor *
      completenessFactor *
      ambiguityFactor
  );
}

function compareText(
  a: string,
  b: string
): number {
  if (a === b) {
    return 0;
  }

  return a < b ? -1 : 1;
}

export async function generateRoleCandidates(
  evidence: RoleEvidenceResult,
  lookup: OccupationBatchLookup =
    findOccupationsBatch
): Promise<RoleCandidateResult> {
  const warnings = [
    ...evidence.warnings,
  ];

  let truncated =
    evidence.truncated;

  const uniqueTerms = Array.from(
    new Set(evidence.lookupTerms)
  );

  if (
    uniqueTerms.length >
    LIMITS.maximumLookupTerms
  ) {
    truncated = true;
  }

  const terms = uniqueTerms.slice(
    0,
    LIMITS.maximumLookupTerms
  );

  const batches =
    createRoleLookupBatches(terms);

  const phrasesByTerm =
    new Map<string, RoleTitlePhrase[]>();

  for (const phrase of evidence.phrases) {
    const phrases =
      phrasesByTerm.get(
        phrase.normalizedTerm
      ) ?? [];

    phrases.push(phrase);

    phrasesByTerm.set(
      phrase.normalizedTerm,
      phrases
    );
  }

  const candidates =
    new Map<string, RoleCandidate>();

  const matchedTerms =
    new Set<string>();

  const evidenceKeys =
    new Map<string, Set<string>>();

  for (const batch of batches) {
    const allowedTerms =
      new Set(batch);

    const results = await lookup(
      batch,
      {
        limit:
          LIMITS.maximumMatchesPerTerm,
      }
    );

    const returnedTerms =
      new Set<string>();

    for (const result of results) {
      if (
        !allowedTerms.has(
          result.normalizedTerm
        )
      ) {
        continue;
      }

      returnedTerms.add(
        result.normalizedTerm
      );

      if (result.truncated) {
        truncated = true;
      }

      const phrases =
        phrasesByTerm.get(
          result.normalizedTerm
        ) ?? [];

      if (phrases.length === 0) {
        continue;
      }

      const uniqueMatches =
        new Map<string, OccupationMatch>();

      for (const match of result.matches) {
        const previous =
          uniqueMatches.get(match.id);

        if (
          !previous ||
          match.match_priority >
            previous.match_priority ||
          (
            match.match_priority ===
              previous.match_priority &&
            compareText(
              match.matched_alias,
              previous.matched_alias
            ) < 0
          )
        ) {
          uniqueMatches.set(
            match.id,
            match
          );
        }
      }

      const distinctOccupationCount =
        uniqueMatches.size;

      const matches = Array.from(
        uniqueMatches.values()
      ).sort(
        (a, b) =>
          b.match_priority -
            a.match_priority ||
          compareText(a.id, b.id)
      );

      for (const match of matches) {
        matchedTerms.add(
          result.normalizedTerm
        );

        const {
          matched_alias,
          match_type,
          match_priority,
          ...occupation
        } = match;

        let candidate =
          candidates.get(match.id);

        if (!candidate) {
          candidate = {
            occupation,
            evidence: [],
            evidenceCount: 0,
            strongestEvidence: 0,
            evidenceSources: [],
          };

          candidates.set(
            match.id,
            candidate
          );
        }

        const keys =
          evidenceKeys.get(match.id) ??
          new Set<string>();

        for (const phrase of phrases) {
          const key = [
            phrase.source,
            phrase.lineIndex,
            phrase.start,
            phrase.end,
            phrase.normalizedTerm,
          ].join(":");

          if (keys.has(key)) {
            continue;
          }

          keys.add(key);

          const strength =
            calculateEvidenceStrength(
              phrase,
              match,
              distinctOccupationCount
            );

          const item: RoleCandidateEvidence = {
            phrase,

            matchedAlias:
              matched_alias,

            matchType:
              match_type,

            matchPriority:
              match_priority,

            strength,
          };

          candidate.evidence.push(item);

          candidate.strongestEvidence =
            Math.max(
              candidate.strongestEvidence,
              strength
            );

          if (
            !candidate.evidenceSources.includes(
              phrase.source
            )
          ) {
            candidate.evidenceSources.push(
              phrase.source
            );
          }
        }

        evidenceKeys.set(
          match.id,
          keys
        );

        candidate.evidenceCount =
          candidate.evidence.length;
      }
    }

    if (
      returnedTerms.size !==
      batch.length
    ) {
      truncated = true;

      warnings.push(
        "Occupation lookup returned incomplete term coverage."
      );
    }
  }

  const ranked = Array.from(
    candidates.values()
  );

  for (const candidate of ranked) {
    candidate.evidence.sort(
      (a, b) =>
        b.strength - a.strength ||
        a.phrase.lineIndex -
          b.phrase.lineIndex ||
        a.phrase.start -
          b.phrase.start ||
        compareText(
          a.phrase.normalizedTerm,
          b.phrase.normalizedTerm
        )
    );

    candidate.evidenceSources.sort(
      compareText
    );
  }

  ranked.sort(
    (a, b) =>
      b.strongestEvidence -
        a.strongestEvidence ||

      b.evidenceSources.length -
        a.evidenceSources.length ||

      compareText(
        a.occupation.normalized_title,
        b.occupation.normalized_title
      ) ||

      compareText(
        a.occupation.source_id,
        b.occupation.source_id
      ) ||

      compareText(
        a.occupation.id,
        b.occupation.id
      )
  );

  if (
    ranked.length >
    LIMITS.maximumCandidates
  ) {
    truncated = true;
  }

  const selected = ranked.slice(
    0,
    LIMITS.maximumCandidates
  );

  if (truncated) {
    warnings.push(
      "Occupation candidate coverage is incomplete."
    );
  }

  if (selected.length === 0) {
    warnings.push(
      "No occupation candidates could be identified from title evidence."
    );
  }

  return {
    version:
      ROLE_DETECTION_CONFIG.version,

    candidates: selected,

    coverage: {
      status:
        truncated
          ? "partial"
          : "complete",

      evidenceLines:
        evidence.lines.length,

      phraseCount:
        evidence.phrases.length,

      uniqueTerms:
        terms.length,

      matchedTerms:
        matchedTerms.size,

      unmatchedTerms:
        terms.length -
        matchedTerms.size,

      lookupBatches:
        batches.length,

      candidateCount:
        selected.length,

      truncated,
    },

    warnings: Array.from(
      new Set(warnings)
    ),
  };
}

export async function generatePreparedRoleCandidates(
  prepared: PreparedResume,
  lookup: OccupationBatchLookup =
    findOccupationsBatch
): Promise<RoleCandidateResult> {
  const evidence =
    extractRoleEvidence(prepared);

  const result =
    await generateRoleCandidates(
      evidence,
      lookup
    );

  const reliability =
    prepared.original.reliability;

  if (
    reliability.status !== "reliable" ||
    !reliability.readingOrderReliable ||
    !reliability.physicalLinesVerified
  ) {
    result.coverage.status = "partial";

    result.warnings.push(
      "Source document reliability is incomplete."
    );
  }

  return result;
}