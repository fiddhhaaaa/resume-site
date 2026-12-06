import type {
  OccupationMatch,
  OccupationRecord,
  OccupationMatchType,
  LookupOptions,
} from "@/lib/knowledge";

export type RoleCareerLevel =
  | "fresher"
  | "experienced";

export type RoleEvidenceSource =
  | "header"
  | "summary"
  | "experience"
  | "internships"
  | "projects"
  | "education"
  | "training";

export type RoleEvidenceIntent =
  | "declared"
  | "historical"
  | "aspirational"
  | "contextual";

export interface RoleEvidenceLine {
  source: RoleEvidenceSource;
  intent: RoleEvidenceIntent;
  text: string;
  lineIndex: number;
  strength: number;
}

export interface RoleTitlePhrase {
  text: string;
  normalizedTerm: string;
  source: RoleEvidenceSource;
  intent: RoleEvidenceIntent;
  lineIndex: number;
  start: number;
  end: number;
  strength: number;
  wholeLine: boolean;
}

export interface RoleEvidenceResult {
  lines: RoleEvidenceLine[];
  phrases: RoleTitlePhrase[];
  lookupTerms: string[];
  truncated: boolean;
  warnings: string[];
}

export interface BatchOccupationMatch {
  normalizedTerm: string;
  matches: OccupationMatch[];
  truncated: boolean;
}

export type OccupationBatchLookup = (
  terms: string[],
  options?: LookupOptions
) => Promise<BatchOccupationMatch[]>;

export interface RoleCandidateEvidence {
  phrase: RoleTitlePhrase;
  matchedAlias: string;
  matchType: OccupationMatchType;
  matchPriority: number;
  strength: number;
}

export interface RoleCandidate {
  occupation: OccupationRecord;
  evidence: RoleCandidateEvidence[];
  evidenceCount: number;
  strongestEvidence: number;
  evidenceSources: RoleEvidenceSource[];
}

export interface RoleCandidateCoverage {
  status: "complete" | "partial";
  evidenceLines: number;
  phraseCount: number;
  uniqueTerms: number;
  matchedTerms: number;
  unmatchedTerms: number;
  lookupBatches: number;
  candidateCount: number;
  truncated: boolean;
}

export interface RoleCandidateResult {
  version: string;
  candidates: RoleCandidate[];
  coverage: RoleCandidateCoverage;
  warnings: string[];
}