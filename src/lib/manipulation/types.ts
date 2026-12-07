export type ManipulationCategory =
  | "keyword-stuffing"
  | "repeated-skills"
  | "duplicate-content"
  | "suspicious-metrics"
  | "empty-sections"
  | "hidden-text";

export type ManipulationConfidence =
  | "low"
  | "moderate"
  | "high";

export type ManipulationSeverity =
  | "informational"
  | "warning"
  | "significant";

export type ManipulationEvidenceStatus =
  | "observed"
  | "suspected"
  | "verified";

export type ManipulationCoverageStatus =
  | "complete"
  | "partial"
  | "unavailable";

export type ManipulationEvidence = {
  type: string;

  count: number;

  section: string | null;

  lineIndices: number[];
};

export type ManipulationFinding = {
  id: string;

  category: ManipulationCategory;

  confidence: ManipulationConfidence;

  severity: ManipulationSeverity;

  evidenceStatus: ManipulationEvidenceStatus;

  message: string;

  recommendation: string;

  evidence: ManipulationEvidence[];

  penaltyEligible: boolean;

  existingQualityIssue: boolean;
};

export type ManipulationCoverage = {
  status: ManipulationCoverageStatus;

  extractionReliable: boolean;

  inputCharacters: number;

  analyzedCharacters: number;

  tokenCount: number;

  lineCount: number;

  truncated: boolean;
};

export type ManipulationSummary = {
  findingCount: number;

  informationalCount: number;

  warningCount: number;

  significantCount: number;

  observedCount: number;

  suspectedCount: number;

  verifiedCount: number;

  penaltyEligibleCount: number;
};

export type ManipulationResult = {
  name: string;

  version: string;

  coverage: ManipulationCoverage;

  findings: ManipulationFinding[];

  summary: ManipulationSummary;

  warnings: string[];

  notes: string[];
};

export type ManipulationToken = {
  value: string;

  normalized: string;

  start: number;

  end: number;
};

export type ManipulationTokenizationResult = {
  tokens: ManipulationToken[];

  inputCharacters: number;

  analyzedCharacters: number;

  truncated: boolean;
};

export type RepeatedToken = {
  token: string;

  count: number;

  ratio: number;
};

export type ConsecutiveRepetition = {
  token: string;

  count: number;

  startIndex: number;

  endIndex: number;
};