import type {
  PreparedResume,
  SectionId,
} from "../preprocessing";

import type {
  Level,
  Market,
} from "../types";

export type StructureStatus =
  | "pass"
  | "fail"
  | "uncertain";

export type StructureCategory =
  | "layout"
  | "header"
  | "contact"
  | "section-presence"
  | "section-order"
  | "section-content";

export type StructureRuleStatus =
  | "pass"
  | "fail"
  | "uncertain"
  | "not-applicable";

export type StructureRuleResult = {
  id: string;
  category: StructureCategory;
  status: StructureRuleStatus;
  message: string;
  lineIndices: number[];
  sectionId?: SectionId;
};

export type StructureViolation = {
  code: string;
  category: StructureCategory;
  message: string;
  lineIndices: number[];
  sectionId?: SectionId;
};

export type StructureValidationInput = {
  prepared: PreparedResume;
  level: Level;
  applyingTo: Market;
};

export type StructureValidationResult = {
  standardName: string;
  standardVersion: string;

  status: StructureStatus;

  eligibleForHigherScore: boolean;

  maximumScore: number | null;

  rules: StructureRuleResult[];

  violations: StructureViolation[];

  uncertainties: StructureViolation[];

  passedRules: number;
  failedRules: number;
  uncertainRules: number;
  notApplicableRules: number;
};