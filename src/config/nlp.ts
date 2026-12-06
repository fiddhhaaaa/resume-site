export const NLP_CONFIG = {
  version: "1.0.0",

  language: "en",

  limits: {
    maximumTextLength: 250_000,
    maximumTokens: 50_000,
    maximumPhraseWords: 8,
    maximumPhraseCandidates: 5_000,
    maximumLookupBatch: 100,
    maximumEvidenceLength: 500,
  },

  tokenization: {
    preserveTechnicalPunctuation: true,
    preserveNumericExpressions: true,
    preserveOriginalOffsets: true,
    preserveLineBoundaries: true,
  },

  context: {
    negationWindow: 5,
    actionWindow: 8,
    evidenceWindow: 12,
  },

  supportedSections: [
    "header",
    "summary",
    "skills",
    "experience",
    "projects",
    "education",
    "certifications",
    "training",
    "achievements",
    "volunteer",
    "languages",
    "additional",
    "unknown",
  ],
} as const;

export type NLPSection =
  (typeof NLP_CONFIG.supportedSections)[number];
