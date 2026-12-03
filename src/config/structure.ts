export const STRUCTURE_STANDARD = {
  name: "Posting Global Resume Structure Standard",

  version: "1.0.0",

  maximumScoreOnFailure: 79,

  layout: {
    requireSingleColumn: true,
    requireVerifiedReadingOrder: true,
    requireVerifiedPhysicalLines: true,
  },

  header: {
    requireName: true,
    requireLocation: true,
    requirePhone: true,
    requireEmail: true,

    requireJobTitle: {
      fresher: false,
      experienced: true,
    },

    allowSameLineContact: true,
    allowSeparateLineContact: true,

    requirePhoneBeforeEmail: true,
    requireLinksAfterEmail: true,
  },

  sections: {
    requireSummary: true,
    requireSkills: true,
    requireEducation: true,

    requireExperience: {
      fresher: false,
      experienced: true,
    },

    requireNonEmptyMandatorySections: true,
    requireSummaryBeforeSkills: true,
    requireSkillsBeforePracticalSections: true,
    requireEducationAfterPracticalSections: true,
    requireAdditionalSectionsAfterEducation: true,
  },
} as const;