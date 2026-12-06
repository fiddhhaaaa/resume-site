export const QUALITY_CONFIG = {
  name: "Posting Global Resume Quality Score",
  version: "1.0.0",

  maximumScore: 100,

  bands: {
    good: 80,
    fair: 60,
  },

  weights: {
    structure: 10,
    readability: 20,
    contact: 10,
    sections: 15,
    summary: 10,
    skills: 10,
    achievements: 25,
  },

  criteria: {
    structure: {
      header: 2,
      sectionOrder: 3,
      headings: 2,
      grouping: 2,
      additionalSections: 1,
    },

    readability: {
      extraction: 5,
      readingOrder: 4,
      columns: 3,
      tablesAndTextBoxes: 3,
      length: 2,
      bulletPresentation: 2,
      graphics: 1,
    },

    contact: {
      name: 2,
      phone: 3,
      email: 3,
      location: 2,
    },

    sections: {
      experienced: {
        practicalEvidence: 6,
        education: 3,
        skills: 3,
        dates: 3,
      },

      fresher: {
        practicalEvidence: 4,
        education: 5,
        skills: 3,
        dates: 3,
      },
    },

    summary: {
      presence: 2,
      length: 2,
      professionalBackground: 2,
      competencies: 2,
      clarity: 2,
    },

    skills: {
      presence: 2,
      meaningfulEntries: 3,
      organization: 2,
      duplication: 2,
      presentation: 1,
    },

    achievements: {
      experienced: {
        responsibilities: 5,
        contributions: 5,
        actionLanguage: 4,
        methods: 4,
        outcomes: 5,
        quantification: 2,
      },

      fresher: {
        practicalEvidence: 5,
        individualContribution: 5,
        descriptions: 4,
        methods: 4,
        outcomes: 5,
        quantification: 2,
      },
    },
  },

  recommendations: {
    pages: {
      fresher: 1,
      experienced: 2,
    },

    summaryWords: {
      minimum: 20,
      preferredMinimum: 35,
      preferredMaximum: 90,
      maximum: 120,
    },

    skills: {
      preferredMinimum: 5,
      preferredMaximum: 25,
    },

    statements: {
      minimumWords: 5,
      preferredMaximumWords: 40,
    },
  },
} as const;

export const QUALITY_MODULE_IDS = [
  "structure",
  "readability",
  "contact",
  "sections",
  "summary",
  "skills",
  "achievements",
] as const;

export type QualityModuleId =
  (typeof QUALITY_MODULE_IDS)[number];

export type QualityBand =
  keyof typeof QUALITY_CONFIG.bands | "poor";