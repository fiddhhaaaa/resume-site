import { NLP_CONFIG } from "@/config/nlp";

import {
  extractSectionPhrases,
} from "./phrases";

import {
  matchVocabulary,
} from "./vocabulary";

import {
  resolveVocabularyOverlaps,
} from "./overlaps";

import {
  analyzeSectionContext,
} from "./context";

import type {
  NLPSectionInput,
  NLPToken,
  PhraseCandidate,
  NLPWarning,
} from "./types";

import type {
  VocabularyLookup,
  VocabularyResult,
} from "./vocabulary";

import type {
  ContextAnalysisResult,
} from "./context";

export interface SectionAnalysisResult {
  version: string;

  section: NLPSectionInput["section"];

  tokens: NLPToken[];

  phrases: PhraseCandidate[];

  vocabulary: VocabularyResult;

  context: ContextAnalysisResult;

  removedOverlappingMatches: number;

  removedOverlappingSkillReferences: number;

  warnings: NLPWarning[];
}

export async function analyzeResumeSection(
  input: NLPSectionInput,
  lookup?: VocabularyLookup
): Promise<SectionAnalysisResult> {
  const extracted =
    extractSectionPhrases(input);

  const matched =
    await matchVocabulary(
      extracted.phrases,
      lookup
    );

  const vocabulary: VocabularyResult = {
    ...matched,

    truncated:
      extracted.truncated ||
      matched.truncated,
  };

  const resolved =
    resolveVocabularyOverlaps(
      vocabulary
    );

  const context =
    analyzeSectionContext(
      input,
      resolved.vocabulary
    );

  const warnings: NLPWarning[] = [];

  if (vocabulary.truncated) {
    warnings.push({
      code: "NLP_CANDIDATES_TRUNCATED",

      message:
        "Vocabulary analysis reached its candidate limit. Coverage may be incomplete.",
    });
  }

  return {
    version: NLP_CONFIG.version,

    section: input.section,

    tokens: extracted.tokens,

    phrases: extracted.phrases,

    vocabulary: resolved.vocabulary,

    context,

    removedOverlappingMatches:
      resolved.removedMatches,

    removedOverlappingSkillReferences:
      resolved.removedSkillReferences,

    warnings,
  };
}