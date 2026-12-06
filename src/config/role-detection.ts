export const ROLE_DETECTION_CONFIG = {
  version: "1.0.0",

  limits: {
    maximumEvidenceLines: 250,
    maximumEvidenceLineLength: 500,
    maximumTitleWords: 8,
    maximumLookupTerms: 1000,
    maximumLookupBatch: 100,
    maximumMatchesPerTerm: 100,
    maximumCandidates: 100,
    maximumTermLength: 200,
  },

  weights: {
    experienced: {
      header: 40,
      summary: 20,
      experience: 20,
      skills: 15,
      educationAndProjects: 5,
    },

    fresher: {
      header: 25,
      summary: 20,
      experience: 10,
      skills: 25,
      educationAndProjects: 20,
    },
  },

  evidenceStrength: {
    header: 100,
    summary: 75,
    experience: 80,
    internships: 65,
    projects: 45,
    education: 30,
    training: 25,
  },

  aliasStrength: {
    preferred: 100,
    alternative: 90,
    short: 80,
    reported: 70,
    regional: 60,
    hidden: 50,
  },
} as const;