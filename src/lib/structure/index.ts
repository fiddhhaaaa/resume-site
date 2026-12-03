import { STRUCTURE_STANDARD } from "@/config/structure";

import { validateHeader } from "./header";
import { validateSections } from "./sections";
import { validateLayout } from "./layout";

import type {
  StructureValidationInput,
  StructureValidationResult,
  StructureRuleResult,
  StructureViolation,
  StructureStatus,
} from "./types";

function toViolation(
  rule: StructureRuleResult
): StructureViolation {
  return {
    code: rule.id,
    category: rule.category,
    message: rule.message,
    lineIndices: [...rule.lineIndices],
    ...(rule.sectionId
      ? { sectionId: rule.sectionId }
      : {}),
  };
}

function summarizeRules(
  rules: StructureRuleResult[]
): StructureValidationResult {
  const passed = rules.filter(
    (rule) => rule.status === "pass"
  );

  const failed = rules.filter(
    (rule) => rule.status === "fail"
  );

  const uncertain = rules.filter(
    (rule) => rule.status === "uncertain"
  );

  const notApplicable = rules.filter(
    (rule) =>
      rule.status === "not-applicable"
  );

  let status: StructureStatus;

  let maximumScore: number | null;

  // UNCERTAINTY TAKES PRIORITY

  if (uncertain.length > 0) {
    status = "uncertain";
    maximumScore = null;
  } else if (failed.length > 0) {
    status = "fail";

    maximumScore =
      STRUCTURE_STANDARD.maximumScoreOnFailure;
  } else {
    status = "pass";
    maximumScore = 100;
  }

  return {
    standardName:
      STRUCTURE_STANDARD.name,

    standardVersion:
      STRUCTURE_STANDARD.version,

    status,

    eligibleForHigherScore:
      status === "pass",

    maximumScore,

    rules,

    violations: failed.map(toViolation),

    uncertainties:
      uncertain.map(toViolation),

    passedRules: passed.length,

    failedRules: failed.length,

    uncertainRules: uncertain.length,

    notApplicableRules:
      notApplicable.length,
  };
}

export function validateResumeStructure(
  input: StructureValidationInput
): StructureValidationResult {
  const layoutRules = validateLayout(input);

  const layoutUncertain = layoutRules.some(
    (rule) =>
      rule.status === "uncertain"
  );

  // Do not infer header or section failures
  // from an unreliable document.

  if (layoutUncertain) {
    return summarizeRules(layoutRules);
  }

  // A verified multi-column document already
  // fails the mandatory layout standard.
  // Avoid speculative linear header and section
  // ordering violations across separate columns.

  const layoutFailed = layoutRules.some(
    (rule) => rule.status === "fail"
  );

  if (layoutFailed) {
    return summarizeRules(layoutRules);
  }

  const headerRules = validateHeader(input);

  const sectionRules =
    validateSections(input);

  const rules: StructureRuleResult[] = [
    ...layoutRules,
    ...headerRules,
    ...sectionRules,
  ];

  return summarizeRules(rules);
}

export {
  validateHeader,
} from "./header";

export {
  validateSections,
} from "./sections";

export {
  validateLayout,
} from "./layout";

export type {
  StructureStatus,
  StructureCategory,
  StructureRuleStatus,
  StructureRuleResult,
  StructureViolation,
  StructureValidationInput,
  StructureValidationResult,
} from "./types";