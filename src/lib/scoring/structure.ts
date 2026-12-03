import { STRUCTURE_STANDARD } from "@/config/structure";

import { preprocessResume } from "@/lib/preprocessing";

import {
  validateResumeStructure,
} from "@/lib/structure";

import type {
  StructureValidationResult,
} from "@/lib/structure";

import type {
  Cap,
  Issue,
  ModuleResult,
  ScoreInput,
  PreparedScoreInput,
} from "./types";

type RuleGroup = {
  weight: number;
  ruleIds: string[];
};

function getPreparedResume(
  input: ScoreInput | PreparedScoreInput
) {
  if ("prepared" in input) {
    return input.prepared;
  }

  return preprocessResume(input.parsed);
}

export function scoreStructure(
  input: ScoreInput | PreparedScoreInput,
  existingValidation?: StructureValidationResult
): ModuleResult {
  const prepared = getPreparedResume(input);

  const validation =
    existingValidation ??
    validateResumeStructure({
      prepared,
      level: input.level,
      applyingTo: input.applyingTo,
    });

  const issues: Issue[] = [];
  const passed: string[] = [];
  const tips: string[] = [];
  const caps: Cap[] = [];

  // Uncertain structure must not generate
  // speculative scoring deductions.

  if (validation.status === "uncertain") {
    return {
      id: "structure",
      label: "Resume structure",
      points: 0,
      max: 0,
      issues,
      passed,
      tips: validation.uncertainties.map(
        (item) => item.message
      ),
      caps,
    };
  }

  const layoutViolation =
    validation.violations.find(
      (item) =>
        item.code === "L06_SINGLE_COLUMN"
    );

  // A verified multi-column layout already
  // fails the mandatory structure standard.
  //
  // Header and section ordering were not
  // evaluated, so do not award or deduct
  // points for those unassessed rules.

  if (layoutViolation) {
    caps.push({
      max:
        STRUCTURE_STANDARD.maximumScoreOnFailure,
      reason: layoutViolation.message,
    });

    return {
      id: "structure",
      label: "Resume structure",
      points: 0,
      max: 0,
      issues: [],
      passed: [],
      tips: [
        layoutViolation.message,
        "Header and section ordering were not scored because the document does not use a single-column layout.",
      ],
      caps,
    };
  }

  // Preserve the existing structure scoring
  // weights for evaluated single-column resumes.
  //
  // Multiple related validation rules are
  // grouped to avoid duplicate deductions.

  const groups: RuleGroup[] = [
    {
      weight: 3,
      ruleIds: [
        "H01_NAME",
        "H02_NAME_POSITION",
      ],
    },
  ];

  if (input.level === "experienced") {
    groups.push({
      weight: 3,
      ruleIds: [
        "H03_JOB_TITLE",
        "H04_JOB_TITLE_POSITION",
      ],
    });
  }

  groups.push(
    {
      weight: 3,
      ruleIds: [
        "H05_LOCATION",
        "H06_LOCATION_POSITION",
      ],
    },
    {
      weight: 3,
      ruleIds: [
        "H07_PHONE",
        "H08_EMAIL",
        "H09_CONTACT_POSITION",
        "H10_CONTACT_FORMAT",
      ],
    },
    {
      weight: 2,
      ruleIds: [
        "H11_CONTACT_ORDER",
      ],
    }
  );

  if (prepared.header.links.length > 0) {
    groups.push({
      weight: 1,
      ruleIds: [
        "H12_LINK_ORDER",
      ],
    });
  }

  groups.push(
    {
      weight: 3,
      ruleIds: [
        "H13_HEADER_BOUNDARY",
        "S01_SUMMARY_PRESENCE",
        "S01_SUMMARY_CONTENT",
        "S10_SUMMARY_FIRST",
      ],
    },
    {
      weight: 3,
      ruleIds: [
        "S02_SKILLS_PRESENCE",
        "S02_SKILLS_CONTENT",
        "S05_SUMMARY_BEFORE_SKILLS",
      ],
    }
  );

  const hasPracticalSections =
    prepared.sections.some(
      (section) =>
        section.id === "experience" ||
        section.id === "internships" ||
        section.id === "projects"
    );

  if (
    input.level === "experienced" ||
    hasPracticalSections
  ) {
    groups.push({
      weight: 3,
      ruleIds: [
        "S03_EXPERIENCE_PRESENCE",
        "S03_EXPERIENCE_CONTENT",
        "S06_SKILLS_BEFORE_PRACTICAL",
        "S11_OPTIONAL_PRACTICAL_CONTENT",
      ],
    });
  }

  groups.push({
    weight: 3,
    ruleIds: [
      "S04_EDUCATION_PRESENCE",
      "S04_EDUCATION_CONTENT",
      "S07_EDUCATION_AFTER_SKILLS",
      "S08_EDUCATION_AFTER_PRACTICAL",
      "S09_ADDITIONAL_AFTER_EDUCATION",
    ],
  });

  let points = 0;
  let possible = 0;

  const rulesById = new Map(
    validation.rules.map(
      (rule) => [rule.id, rule]
    )
  );

  for (const group of groups) {
    const groupRules = validation.rules.filter(
      (rule) =>
        group.ruleIds.includes(rule.id)
    );

    const failedRules = groupRules.filter(
      (rule) => rule.status === "fail"
    );

    possible += group.weight;

    if (failedRules.length > 0) {
      issues.push({
        message: failedRules
          .map((rule) => rule.message)
          .join(" "),
        lost: group.weight,
      });

      continue;
    }

    points += group.weight;

    for (const id of group.ruleIds) {
      const rule = rulesById.get(id);

      if (rule?.status === "pass") {
        passed.push(rule.message);
      }
    }
  }

  // Preserve the mandatory cap independently
  // of the structure module's numerical points.

  if (validation.status === "fail") {
    caps.push({
      max:
        STRUCTURE_STANDARD.maximumScoreOnFailure,
      reason:
        "Your resume does not follow the required Posting Global Resume Structure Standard.",
    });

    for (const violation of validation.violations) {
      tips.push(violation.message);
    }
  }

  return {
    id: "structure",
    label: "Resume structure",
    points,
    max: possible,
    issues,
    passed: [...new Set(passed)],
    tips: [...new Set(tips)],
    caps,
  };
}