import type {
  Level,
  Market,
} from "@/lib/types";

import type {
  PreparedResume,
  SectionId,
} from "@/lib/preprocessing";

import type {
  StructureValidationResult,
} from "@/lib/structure";

import type {
  QualityModuleId,
  QualityBand,
} from "@/config/quality";

export type QualityCriterionStatus =
  | "pass"
  | "partial"
  | "fail"
  | "unassessed";

export type QualityInput = {
  prepared: PreparedResume;
  structure: StructureValidationResult;
  level: Level;
  applyingTo: Market;
};

export type QualityEvidence = {
  lineIndices: number[];
  sectionId?: SectionId;
};

export type QualityCriterion = {
  id: string;
  label: string;

  status: QualityCriterionStatus;

  points: number | null;
  max: number;

  message: string;

  evidence: QualityEvidence;
};

export type QualityIssue = {
  code: string;
  message: string;
  lost: number;
  evidence: QualityEvidence;
};

export type QualityModuleResult = {
  id: QualityModuleId;
  label: string;

  points: number;

  // Configured maximum.
  max: number;

  // Maximum points actually assessed.
  assessedMax: number;

  // Points that could not be evaluated.
  unassessedMax: number;

  coverage: number;

  criteria: QualityCriterion[];

  issues: QualityIssue[];
  passed: string[];
  tips: string[];
};

export type QualityCap = {
  code: string;
  max: number;
  reason: string;
};

export type QualityResult = {
  name: string;
  version: string;

  status:
    | "scored"
    | "provisional"
    | "unscorable";

  rawScore: number | null;
  finalScore: number | null;

  band: QualityBand | null;

  earnedPoints: number;
  assessedMax: number;
  configuredMax: number;
  unassessedMax: number;

  coverage: number;

  structure: StructureValidationResult;

  modules: QualityModuleResult[];

  caps: QualityCap[];

  topIssues: (
    QualityIssue & {
      module: string;
    }
  )[];

  warnings: string[];
  notes: string[];
};