import { STRUCTURE_STANDARD } from "@/config/structure";

import type {
  PreparedSection,
  SectionId,
} from "../preprocessing";

import type {
  StructureValidationInput,
  StructureRuleResult,
  StructureCategory,
  StructureRuleStatus,
} from "./types";

const PRACTICAL_SECTIONS: SectionId[] = [
  "experience",
  "internships",
  "projects",
];

const CORE_SECTIONS: SectionId[] = [
  "summary",
  "skills",
  "experience",
  "internships",
  "projects",
  "education",
];

function createRule(
  id: string,
  category: StructureCategory,
  status: StructureRuleStatus,
  message: string,
  sections: PreparedSection[] = [],
  sectionId?: SectionId
): StructureRuleResult {
  return {
    id,
    category,
    status,
    message,
    lineIndices: [
      ...new Set(
        sections.map(
          (section) => section.headingIndex
        )
      ),
    ].sort((a, b) => a - b),
    ...(sectionId ? { sectionId } : {}),
  };
}

function hasContent(
  section: PreparedSection
): boolean {
  return section.lines.some(
    (line) => /[\p{L}\p{N}]/u.test(line.text)
  );
}

export function validateSections(
  input: StructureValidationInput
): StructureRuleResult[] {
  const { prepared, level } = input;

  const config = STRUCTURE_STANDARD.sections;

  const sections = [...prepared.sections].sort(
    (a, b) => a.headingIndex - b.headingIndex
  );

  const rules: StructureRuleResult[] = [];

  function findSections(
    id: SectionId
  ): PreparedSection[] {
    return sections.filter(
      (section) => section.id === id
    );
  }

  const summaries = findSections("summary");
  const skills = findSections("skills");
  const education = findSections("education");
  const experience = findSections("experience");

  const practical = sections.filter(
    (section) =>
      PRACTICAL_SECTIONS.includes(section.id)
  );

  const additional = sections.filter(
    (section) =>
      !CORE_SECTIONS.includes(section.id)
  );

  // SECTION PRESENCE AND CONTENT

  function checkRequiredSection(
    ruleId: string,
    sectionId: SectionId,
    label: string,
    required: boolean
  ): void {
    const matches = findSections(sectionId);

    if (!required && matches.length === 0) {
      rules.push(
        createRule(
          `${ruleId}_PRESENCE`,
          "section-presence",
          "not-applicable",
          `${label} is optional for this resume.`,
          [],
          sectionId
        )
      );

      rules.push(
        createRule(
          `${ruleId}_CONTENT`,
          "section-content",
          "not-applicable",
          `${label} content is not applicable.`,
          [],
          sectionId
        )
      );

      return;
    }

    rules.push(
      createRule(
        `${ruleId}_PRESENCE`,
        "section-presence",
        matches.length > 0 ? "pass" : "fail",
        matches.length > 0
          ? `${label} section identified.`
          : `Include a recognizable ${label.toLowerCase()} section.`,
        matches,
        sectionId
      )
    );

    if (
      matches.length === 0 ||
      !config.requireNonEmptyMandatorySections
    ) {
      rules.push(
        createRule(
          `${ruleId}_CONTENT`,
          "section-content",
          "not-applicable",
          `${label} content cannot be evaluated.`,
          matches,
          sectionId
        )
      );

      return;
    }

    const emptySections = matches.filter(
      (section) => !hasContent(section)
    );

    rules.push(
      createRule(
        `${ruleId}_CONTENT`,
        "section-content",
        emptySections.length === 0
          ? "pass"
          : "fail",
        emptySections.length === 0
          ? `${label} contains readable content.`
          : `Add meaningful content to the empty ${label.toLowerCase()} section.`,
        emptySections.length > 0
          ? emptySections
          : matches,
        sectionId
      )
    );
  }

  // S01 AND S02 - SUMMARY

  checkRequiredSection(
    "S01_SUMMARY",
    "summary",
    "Professional summary",
    config.requireSummary
  );

  // S03 AND S04 - SKILLS

  checkRequiredSection(
    "S02_SKILLS",
    "skills",
    "Skills or core competencies",
    config.requireSkills
  );

  // S05 AND S06 - EXPERIENCE

  checkRequiredSection(
    "S03_EXPERIENCE",
    "experience",
    "Professional experience",
    config.requireExperience[level]
  );

  // S07 AND S08 - EDUCATION

  checkRequiredSection(
    "S04_EDUCATION",
    "education",
    "Education",
    config.requireEducation
  );

  // S05 - SUMMARY BEFORE SKILLS

  if (
    !config.requireSummaryBeforeSkills ||
    summaries.length === 0 ||
    skills.length === 0
  ) {
    rules.push(
      createRule(
        "S05_SUMMARY_BEFORE_SKILLS",
        "section-order",
        "not-applicable",
        "Summary and skills order cannot be evaluated."
      )
    );
  } else {
    const valid = summaries.every(
      (summary) =>
        skills.every(
          (skill) =>
            summary.headingIndex <
            skill.headingIndex
        )
    );

    rules.push(
      createRule(
        "S05_SUMMARY_BEFORE_SKILLS",
        "section-order",
        valid ? "pass" : "fail",
        valid
          ? "Professional summary appears before skills."
          : "Place the professional summary before all skills sections.",
        [...summaries, ...skills]
      )
    );
  }

  // S06 - SKILLS BEFORE PRACTICAL SECTIONS

  if (
    !config.requireSkillsBeforePracticalSections ||
    skills.length === 0 ||
    practical.length === 0
  ) {
    rules.push(
      createRule(
        "S06_SKILLS_BEFORE_PRACTICAL",
        "section-order",
        "not-applicable",
        "Skills and practical section order cannot be evaluated."
      )
    );
  } else {
    const valid = skills.every(
      (skill) =>
        practical.every(
          (section) =>
            skill.headingIndex <
            section.headingIndex
        )
    );

    rules.push(
      createRule(
        "S06_SKILLS_BEFORE_PRACTICAL",
        "section-order",
        valid ? "pass" : "fail",
        valid
          ? "Skills appear before experience, internships and projects."
          : "Place skills before experience, internships and projects.",
        [...skills, ...practical]
      )
    );
  }

  // S07 - EDUCATION AFTER SKILLS

  if (
    skills.length === 0 ||
    education.length === 0
  ) {
    rules.push(
      createRule(
        "S07_EDUCATION_AFTER_SKILLS",
        "section-order",
        "not-applicable",
        "Education and skills order cannot be evaluated."
      )
    );
  } else {
    const valid = education.every(
      (item) =>
        skills.every(
          (skill) =>
            item.headingIndex >
            skill.headingIndex
        )
    );

    rules.push(
      createRule(
        "S07_EDUCATION_AFTER_SKILLS",
        "section-order",
        valid ? "pass" : "fail",
        valid
          ? "Education appears after skills."
          : "Place education after all skills sections.",
        [...skills, ...education]
      )
    );
  }

  // S08 - EDUCATION AFTER PRACTICAL SECTIONS

  if (
    !config.requireEducationAfterPracticalSections ||
    education.length === 0 ||
    practical.length === 0
  ) {
    rules.push(
      createRule(
        "S08_EDUCATION_AFTER_PRACTICAL",
        "section-order",
        "not-applicable",
        "Education and practical section order cannot be evaluated."
      )
    );
  } else {
    const valid = education.every(
      (item) =>
        practical.every(
          (section) =>
            item.headingIndex >
            section.headingIndex
        )
    );

    rules.push(
      createRule(
        "S08_EDUCATION_AFTER_PRACTICAL",
        "section-order",
        valid ? "pass" : "fail",
        valid
          ? "Education appears after practical sections."
          : "Place education after experience, internships and projects.",
        [...practical, ...education]
      )
    );
  }

  // S09 - ADDITIONAL SECTIONS AFTER EDUCATION

  if (
    !config.requireAdditionalSectionsAfterEducation ||
    additional.length === 0 ||
    education.length === 0
  ) {
    rules.push(
      createRule(
        "S09_ADDITIONAL_AFTER_EDUCATION",
        "section-order",
        "not-applicable",
        "Additional section order is not applicable or cannot be evaluated."
      )
    );
  } else {
    const valid = additional.every(
      (section) =>
        education.every(
          (item) =>
            section.headingIndex >
            item.headingIndex
        )
    );

    rules.push(
      createRule(
        "S09_ADDITIONAL_AFTER_EDUCATION",
        "section-order",
        valid ? "pass" : "fail",
        valid
          ? "Additional sections appear after education."
          : "Place certifications, training, languages, volunteering and other additional sections after education.",
        [...education, ...additional]
      )
    );
  }

  // S10 - SUMMARY AS FIRST SECTION

  if (summaries.length === 0) {
    rules.push(
      createRule(
        "S10_SUMMARY_FIRST",
        "section-order",
        "not-applicable",
        "The first section cannot be evaluated without a recognized summary."
      )
    );
  } else {
    const valid =
      sections[0]?.id === "summary";

    rules.push(
      createRule(
        "S10_SUMMARY_FIRST",
        "section-order",
        valid ? "pass" : "fail",
        valid
          ? "Professional summary is the first recognized section."
          : "Make the professional summary the first section after the header.",
        sections.slice(0, 1)
      )
    );
  }

  // S11 - OPTIONAL PRACTICAL SECTION CONTENT

  const optionalPractical = practical.filter(
    (section) => section.id !== "experience"
  );

  if (optionalPractical.length === 0) {
    rules.push(
      createRule(
        "S11_OPTIONAL_PRACTICAL_CONTENT",
        "section-content",
        "not-applicable",
        "No optional projects or internship sections are present."
      )
    );
  } else {
    const empty = optionalPractical.filter(
      (section) => !hasContent(section)
    );

    rules.push(
      createRule(
        "S11_OPTIONAL_PRACTICAL_CONTENT",
        "section-content",
        empty.length === 0 ? "pass" : "fail",
        empty.length === 0
          ? "Projects and internship sections contain readable content."
          : "Remove empty projects or internship sections, or add relevant content.",
        empty.length > 0
          ? empty
          : optionalPractical
      )
    );
  }

  return rules;
}