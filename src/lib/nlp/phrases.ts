import { NLP_CONFIG } from "@/config/nlp";

import {
  normalizeKnowledgeTerm,
} from "@/lib/knowledge/normalize";

import {
  tokenizeResumeText,
  isLexicalToken,
} from "./tokenizer";

import type {
  NLPToken,
  NLPSectionInput,
  PhraseCandidate,
} from "./types";

export interface PhraseExtractionResult {
  tokens: NLPToken[];
  phrases: PhraseCandidate[];
  truncated: boolean;
}

const BOUNDARY_WORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "but",
  "with",
  "using",
  "from",
  "by",
  "to",
  "for",
  "in",
  "on",
  "at",
  "as",
  "of",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "this",
  "that",
  "these",
  "those",
  "my",
  "our",
  "their",
  "your",
  "i",
  "we",
  "you",
  "they",
  "it",
]);

const EXCLUDED_SECTIONS = new Set([
  "header",
  "languages",
]);

function isPhraseToken(
  token: NLPToken
): boolean {
  return isLexicalToken(token);
}

function isBoundaryWord(
  token: NLPToken
): boolean {
  return BOUNDARY_WORDS.has(
    token.normalized
  );
}

export function extractSectionPhrases(
  input: NLPSectionInput
): PhraseExtractionResult {
  const result = tokenizeResumeText(
    input.text,
    {
      section: input.section,
    }
  );

  const tokens = result.tokens;
  const phrases: PhraseCandidate[] = [];

  if (
    EXCLUDED_SECTIONS.has(
      input.section
    )
  ) {
    return {
      tokens,
      phrases,
      truncated: false,
    };
  }

  for (
    let start = 0;
    start < tokens.length;
    start++
  ) {
    const first = tokens[start];

    if (
      !isPhraseToken(first) ||
      isBoundaryWord(first)
    ) {
      continue;
    }

    const maximumEnd = Math.min(
      tokens.length,
      start +
        NLP_CONFIG.limits.maximumPhraseWords
    );

    for (
      let end = start;
      end < maximumEnd;
      end++
    ) {
      const last = tokens[end];

      if (
        !isPhraseToken(last) ||
        last.line !== first.line
      ) {
        break;
      }

      if (isBoundaryWord(last)) {
        continue;
      }

      const text = input.text.slice(
        first.start,
        last.end
      );

      const normalized =
        normalizeKnowledgeTerm(text);

      if (
        !normalized ||
        normalized.length > 200
      ) {
        continue;
      }

      if (
        phrases.length >=
        NLP_CONFIG.limits.maximumPhraseCandidates
      ) {
        return {
          tokens,
          phrases,
          truncated: true,
        };
      }

      phrases.push({
        text,
        normalized,
        section: input.section,
        start: first.start,
        end: last.end,
        tokenStart: start,
        tokenEnd: end + 1,
        wordCount: end - start + 1,
      });
    }
  }

  return {
    tokens,
    phrases,
    truncated: false,
  };
}

export function getUniquePhraseTerms(
  phrases: readonly PhraseCandidate[]
): string[] {
  const terms = new Set<string>();

  for (const phrase of phrases) {
    if (phrase.normalized) {
      terms.add(phrase.normalized);
    }
  }

  return Array.from(terms);
}