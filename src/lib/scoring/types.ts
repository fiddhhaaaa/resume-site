import type {
  Level,
  Market,
} from "@/lib/types";

import type {
  ParsedResume,
} from "@/lib/parsers";

import type {
  PreparedResume,
} from "@/lib/preprocessing";

import type {
  StructureValidationResult,
} from "@/lib/structure";

import type {
  QualityResult,
} from "@/lib/quality/types";

export type ScoreInput = {
  parsed: ParsedResume;
  level: Level;
  applyingTo: Market;
  role: string | null;
  jobAd: string;
};

export type PreparedScoreInput =
  ScoreInput & {
    prepared: PreparedResume;
  };

export type Issue = {
  message: string;
  lost: number;
};

export type ModuleResult = {
  id: string;
  label: string;

  points: number;
  max: number;

  issues: Issue[];
  passed: string[];
  tips: string[];

  caps?: Cap[];

  assessedMax?: number;
  unassessedMax?: number;
  coverage?: number;
};

export type Cap = {
  max: number;
  reason: string;
};

export type RelevanceResult = {
  status:
    | "available"
    | "not-requested"
    | "insufficient-data";

  mode:
    | "job-description"
    | "target-role"
    | "none";

  score: number | null;

  version: string;

  module?: ModuleResult;

  notes: string[];
};

export type QualityPreview = {
  name: string;
  version: string;

  status:
    | "scored"
    | "provisional";

  coverage: number;

  assessedMax: number;
  unassessedMax: number;

  structureStatus:
    | "pass"
    | "fail";

  maximumScore: number;
};

export type CheckResult = {
  // Existing compatibility fields.

  total: number;

  band:
    | "good"
    | "fair"
    | "poor";

  modules: ModuleResult[];

  topIssues: (
    Issue & {
      module: string;
    }
  )[];

  notes: string[];

  rawTotal: number;

  caps: Cap[];

  // Mandatory structure details.

  structure?: StructureValidationResult;

  // New quality scoring details.

  quality?: QualityResult;

  // Safe public quality summary.

  qualityPreview?: QualityPreview;

  // Independent keyword relevance.

  relevance?: RelevanceResult;
};