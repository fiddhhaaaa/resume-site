export const MANIPULATION_CONFIG = {
  name: "Posting Global Resume Integrity Engine",

  version: "1.0.0",

  limits: {
    maximumFindings: 50,

    maximumInputCharacters: 200000,

    maximumTokens: 30000,

    maximumLines: 5000,

    maximumEvidenceItems: 5,
  },

  repetition: {
    minimumTokenLength: 3,

    minimumRepeatedOccurrences: 5,

    minimumConsecutiveOccurrences: 4,

    minimumDocumentTokens: 50,

    suspiciousTokenRatio: 0.15,

    minimumDuplicateLineWords: 6,

    minimumDuplicateLineOccurrences: 3,
  },

  keywordStuffing: {
    minimumSectionTokens: 20,

    minimumSkillOccurrences: 10,

    minimumUniqueSkills: 3,

    suspiciousRepetitionRatio: 0.65,
  },

  metrics: {
    minimumRepeatedMetricOccurrences: 4,

    suspiciousPercentage: 1000,
  },

  safeguards: {
    penalizeSuspicionAlone: false,

    allowAutomaticFraudClassification: false,

    allowAutomaticSevereCaps: false,

    allowDuplicatePenalties: false,

    affectOccupationalRelevanceScore: false,

    requireReliableExtraction: true,

    requireVerifiedHiddenTextEvidence: true,
  },
} as const;