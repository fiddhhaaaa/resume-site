import { NLP_CONFIG } from "@/config/nlp";

import {
  findSkillsBatch,
} from "@/lib/knowledge";

import type {
  SkillMatch,
  BatchSkillMatch,
} from "@/lib/knowledge";

import {
  extractSectionPhrases,
  getUniquePhraseTerms,
} from "./phrases";

import type {
  NLPSectionInput,
  PhraseCandidate,
} from "./types";

export interface VocabularyMatch {
  phrase: PhraseCandidate;
  matches: SkillMatch[];
}

export interface VocabularyResult {
  version: string;
  candidateCount: number;
  uniqueTermCount: number;
  matchedTermCount: number;
  unmatchedTermCount: number;
  lookupBatches: number;
  truncated: boolean;
  matches: VocabularyMatch[];
}

export type VocabularyLookup = (
  terms: string[]
) => Promise<BatchSkillMatch[]>;

const MATCH_LIMIT = 20;

const defaultLookup: VocabularyLookup =
  async (terms) => {
    return findSkillsBatch(terms, {
      limit: MATCH_LIMIT,
    });
  };

export function createLookupBatches(
  terms: readonly string[]
): string[][] {
  const uniqueTerms = Array.from(
    new Set(terms)
  );

  const batches: string[][] = [];

  const size =
    NLP_CONFIG.limits.maximumLookupBatch;

  for (
    let index = 0;
    index < uniqueTerms.length;
    index += size
  ) {
    batches.push(
      uniqueTerms.slice(
        index,
        index + size
      )
    );
  }

  return batches;
}

function compareVocabularyMatches(
  a: VocabularyMatch,
  b: VocabularyMatch
): number {
  return (
    a.phrase.start - b.phrase.start ||
    b.phrase.wordCount -
      a.phrase.wordCount ||
    b.phrase.end - a.phrase.end
  );
}

export async function matchVocabulary(
  phrases: readonly PhraseCandidate[],
  lookup: VocabularyLookup = defaultLookup
): Promise<VocabularyResult> {
  const limit =
    NLP_CONFIG.limits.maximumPhraseCandidates;

  const selected = phrases.slice(
    0,
    limit
  );

  const terms =
    getUniquePhraseTerms(selected);

  const batches =
    createLookupBatches(terms);

  const matchesByTerm = new Map<
    string,
    SkillMatch[]
  >();

  for (const batch of batches) {
    const rows = await lookup(batch);

    const allowed = new Set(batch);

    for (const row of rows) {
      if (
        !allowed.has(
          row.normalizedTerm
        )
      ) {
        continue;
      }

      const unique = new Map<
        string,
        SkillMatch
      >();

      for (const match of row.matches) {
        if (!unique.has(match.id)) {
          unique.set(
            match.id,
            match
          );
        }
      }

      matchesByTerm.set(
        row.normalizedTerm,
        Array.from(unique.values())
      );
    }
  }

  const matches: VocabularyMatch[] = [];

  for (const phrase of selected) {
    const skillMatches =
      matchesByTerm.get(
        phrase.normalized
      ) ?? [];

    if (skillMatches.length === 0) {
      continue;
    }

    matches.push({
      phrase,
      matches: skillMatches,
    });
  }

  const matchedTermCount =
    terms.filter(
      (term) =>
        (matchesByTerm.get(term)
          ?.length ?? 0) > 0
    ).length;

  matches.sort(
    compareVocabularyMatches
  );

  return {
    version: NLP_CONFIG.version,

    candidateCount: selected.length,

    uniqueTermCount: terms.length,

    matchedTermCount,

    unmatchedTermCount:
      terms.length - matchedTermCount,

    lookupBatches: batches.length,

    truncated:
      phrases.length > selected.length,

    matches,
  };
}

export async function matchSectionVocabulary(
  input: NLPSectionInput,
  lookup: VocabularyLookup = defaultLookup
): Promise<VocabularyResult> {
  const extracted =
    extractSectionPhrases(input);

  const result =
    await matchVocabulary(
      extracted.phrases,
      lookup
    );

  return {
    ...result,

    truncated:
      extracted.truncated ||
      result.truncated,
  };
}