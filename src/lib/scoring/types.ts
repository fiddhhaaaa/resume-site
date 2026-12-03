import type { Level, Market } from "@/lib/types";
import type { ParsedResume } from "@/lib/parsers";
import type { PreparedResume } from "@/lib/preprocessing";

import type {
  StructureValidationResult,
} from "@/lib/structure";

export type ScoreInput = {
  parsed: ParsedResume;
  level: Level;
  applyingTo: Market;
  role: string | null;
  jobAd: string;
};

export type PreparedScoreInput = ScoreInput & {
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
};

export type CheckResult = {
  total: number;
  band: "good" | "fair" | "poor";
  modules: ModuleResult[];
  topIssues: (Issue & { module: string })[];
  notes: string[];
  rawTotal: number;
  caps: Cap[];

  structure?: StructureValidationResult;
};

export type Cap = {
  max: number;
  reason: string;
};