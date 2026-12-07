import {
  MANIPULATION_CONFIG,
} from "@/config/manipulation";

import type {
  ManipulationToken,
  RepeatedToken,
  ConsecutiveRepetition,
} from "./types";

import {
  normalizeManipulationToken,
} from "./normalization";

// --------------------------------------------------
// COMMON NON-SKILL WORDS
// --------------------------------------------------

const COMMON_WORDS =
  new Set([
    "the",
    "and",
    "for",
    "with",
    "from",
    "that",
    "this",
    "have",
    "has",
    "had",
    "was",
    "were",
    "are",
    "been",
    "being",
    "will",
    "would",
    "could",
    "should",
    "can",
    "may",
    "into",
    "using",
    "used",
    "use",
    "also",
    "such",
    "their",
    "them",
    "they",
    "our",
    "your",
    "his",
    "her",
    "its",
    "not",
    "but",
    "all",
    "each",
    "both",
    "more",
    "most",
    "other",
    "than",
    "then",
    "through",
    "within",
    "across",
    "about",
    "under",
    "over",
    "between",
  ]);

// --------------------------------------------------
// REPETITION ELIGIBILITY
// --------------------------------------------------

export function isRepetitionCandidate(
  value: string
): boolean {
  const normalized =
    normalizeManipulationToken(
      value
    );

  if (
    normalized.length <
    MANIPULATION_CONFIG.repetition
      .minimumTokenLength
  ) {
    return false;
  }

  if (
    COMMON_WORDS.has(
      normalized
    )
  ) {
    return false;
  }

  // Exclude purely numerical tokens.

  if (
    !/\p{L}/u.test(
      normalized
    )
  ) {
    return false;
  }

  return true;
}

// --------------------------------------------------
// TOKEN FREQUENCY
// --------------------------------------------------

export function countRepeatedTokens(
  tokens: readonly ManipulationToken[]
): RepeatedToken[] {
  if (tokens.length === 0) {
    return [];
  }

  const counts =
    new Map<string, number>();

  for (const token of tokens) {
    const normalized =
      normalizeManipulationToken(
        token.normalized
      );

    if (
      !isRepetitionCandidate(
        normalized
      )
    ) {
      continue;
    }

    counts.set(
      normalized,

      (counts.get(normalized) ?? 0) + 1
    );
  }

  const results: RepeatedToken[] = [];

  for (
    const [token, count] of counts
  ) {
    if (
      count <
      MANIPULATION_CONFIG.repetition
        .minimumRepeatedOccurrences
    ) {
      continue;
    }

    results.push({
      token,

      count,

      ratio:
        count / tokens.length,
    });
  }

  return results.sort(
    (first, second) => {
      if (
        first.count !==
        second.count
      ) {
        return (
          second.count -
          first.count
        );
      }

      if (
        first.token <
        second.token
      ) {
        return -1;
      }

      if (
        first.token >
        second.token
      ) {
        return 1;
      }

      return 0;
    }
  );
}

// --------------------------------------------------
// CONSECUTIVE TOKEN REPETITION
// --------------------------------------------------

export function findConsecutiveRepetitions(
  tokens: readonly ManipulationToken[]
): ConsecutiveRepetition[] {
  const results:
    ConsecutiveRepetition[] = [];

  let index = 0;

  while (index < tokens.length) {
    const token =
      normalizeManipulationToken(
        tokens[index].normalized
      );

    let end = index + 1;

    while (
      end < tokens.length &&
      normalizeManipulationToken(
        tokens[end].normalized
      ) === token
    ) {
      end++;
    }

    const count =
      end - index;

    if (
      isRepetitionCandidate(token) &&
      count >=
        MANIPULATION_CONFIG.repetition
          .minimumConsecutiveOccurrences
    ) {
      results.push({
        token,

        count,

        startIndex: index,

        endIndex: end - 1,
      });
    }

    index = end;
  }

  return results;
}