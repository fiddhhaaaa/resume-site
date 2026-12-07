export const RELEVANCE_CONFIG = {
  name: "Posting Global Occupational Relevance",

  version: "1.0.0",

  maximumScore: 100,

  weights: {
    experienced: {
      coreAlignment: 45,
      supplementaryAlignment: 15,
      practicalEvidence: 30,
      educationalEvidence: 10,
    },

    fresher: {
      coreAlignment: 40,
      supplementaryAlignment: 15,
      practicalEvidence: 20,
      educationalEvidence: 25,
    },
  },

  components: {
    coreAlignment:
      "Core Occupational Skill Alignment",

    supplementaryAlignment:
      "Supplementary Skill Alignment",

    practicalEvidence:
      "Practical Skill Evidence",

    educationalEvidence:
      "Educational and Training Evidence",
  },

  coverage: {
    minimumMatchedSkills: 3,

    minimumVerifiedImportanceSkills: 3,

    minimumDemonstratedSkills: {
      experienced: 1,
      fresher: 0,
    },
  },

  limits: {
    maximumRecommendations: 8,

    maximumEvidenceRecords: 1000,
  },

  safeguards: {
    requireHighRoleConfidence: true,

    requireCompleteNLP: true,

    requireCompleteClassification: true,

    requireCompleteOccupationalAssessment: true,

    allowUnverifiedSkillGaps: false,

    allowCrossSourceLabelMatching: false,

    allowUncalibratedOverallScore: false,

    affectResumeQualityScore: false,
  },
} as const;

export type RelevanceCareerLevel =
  keyof typeof RELEVANCE_CONFIG.weights;

export type RelevanceComponentId =
  keyof typeof RELEVANCE_CONFIG.components;