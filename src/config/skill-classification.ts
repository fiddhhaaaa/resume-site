export const SKILL_CLASSIFICATION_CONFIG = {
  version: "1.0.0",

  categories: {
    technical: "Technical Skills",

    digital: "Digital Tools and Software",

    analytical: "Analytical Skills",

    interpersonal:
      "Professional and Interpersonal Skills",

    management:
      "Management and Leadership",

    industry:
      "Industry-Specific Skills",

    knowledge:
      "Knowledge and Competencies",

    operational:
      "Operational Skills",

    unclassified:
      "Unclassified Skills",
  },

  sources: {
    esco: "esco-1.2.1",
    onet: "onet-31.0",
  },

  limits: {
    maximumSkills: 1000,
    maximumLookupBatch: 100,
    maximumHierarchyDepth: 12,
    maximumGroupsPerSkill: 100,
  },

  evidenceWeights: {
    experienced: {
      demonstrated: 1,
      listed: 0.6,
      studied: 0.5,
      aspirational: 0,
      negated: 0,
      incidental: 0,
      unknown: 0,
    },

    fresher: {
      demonstrated: 1,
      listed: 0.6,
      studied: 0.8,
      aspirational: 0,
      negated: 0,
      incidental: 0,
      unknown: 0,
    },
  },

  conflictingEvidenceFactor: 0.5,
} as const;

export type SkillCategory =
  keyof typeof SKILL_CLASSIFICATION_CONFIG.categories;