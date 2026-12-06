import { CAP } from "./caps";
import { ParserError } from "@/lib/parsers/validation";
import { preprocessResume } from "@/lib/preprocessing";
import { validateResumeStructure } from "@/lib/structure";

import {
  runQualityScoring,
  type QualityResult,
} from "@/lib/quality";

import { runRelevanceScoring } from "./relevance";

import type {
  Cap,
  CheckResult,
  ModuleResult,
  ScoreInput,
  PreparedScoreInput,
  RelevanceResult,
} from "./types";

// --------------------------------------------------
// SCORING ELIGIBILITY
// --------------------------------------------------

export function assertScoringEligibility(
  input: ScoreInput
): void {
  const { parsed } = input;

  if (parsed.reliability.status === "unreadable") {
    throw new ParserError(
      "UNREADABLE_DOCUMENT",
      "Insufficient readable text."
    );
  }

  if (parsed.reliability.status !== "reliable") {
    throw new ParserError(
      "UNRELIABLE_EXTRACTION",
      "Resume extraction could not be reliably verified."
    );
  }

  if (!parsed.reliability.readingOrderReliable) {
    throw new ParserError(
      "UNRELIABLE_EXTRACTION",
      "Resume reading order could not be verified."
    );
  }

  if (!parsed.reliability.physicalLinesVerified) {
    throw new ParserError(
      "UNRELIABLE_EXTRACTION",
      "Physical line placement could not be verified."
    );
  }

  if (
    parsed.detailedLayout.columns.status === "unknown" ||
    !parsed.layoutKind ||
    parsed.layoutKind === "unknown" ||
    parsed.columnCount == null
  ) {
    throw new ParserError(
      "UNRELIABLE_EXTRACTION",
      "Resume column layout could not be verified."
    );
  }

  const nonEmptyLines = parsed.lines.filter(
    (line) => line.text.trim().length > 0
  );

  if (nonEmptyLines.length < 8) {
    throw new ParserError(
      "UNRELIABLE_EXTRACTION",
      "Insufficient lines for mandatory structure validation."
    );
  }
}

// --------------------------------------------------
// PREPARE SCORING INPUT
// --------------------------------------------------

export function prepareScoringInput(
  input: ScoreInput
): PreparedScoreInput {
  assertScoringEligibility(input);

  const prepared = preprocessResume(input.parsed);

  return {
    ...input,
    prepared,
  };
}

// --------------------------------------------------
// LEGACY LAYOUT CAP SUPPORT
// --------------------------------------------------

export function getLayoutCaps(
  input: ScoreInput
): Cap[] {
  const { parsed } = input;

  const verifiedMultiColumn =
    parsed.reliability.status === "reliable" &&
    parsed.reliability.physicalLinesVerified &&
    parsed.reliability.readingOrderReliable &&
    parsed.detailedLayout.columns.status === "detected" &&
    (parsed.columnCount ?? 0) > 1 &&
    (
      parsed.layoutKind === "multi-column" ||
      parsed.layoutKind === "mixed"
    );

  if (!verifiedMultiColumn) {
    return [];
  }

  return [
    {
      max: CAP.nonSingleColumn,
      reason:
        "A verified non-single-column layout was detected. Under the Posting Global Resume Structure Standard, multi-column and mixed-layout resumes have a maximum score of 79. Use a single-column layout to become eligible for a higher score.",
    },
  ];
}

export function applyScoreCaps(
  rawTotal: number,
  caps: Cap[]
): number {
  return Math.min(
    rawTotal,
    ...caps.map((cap) => cap.max)
  );
}

// --------------------------------------------------
// INDEPENDENT QUALITY SCORING
// --------------------------------------------------

export function calculateQuality(
  input: PreparedScoreInput
): QualityResult {
  const structure = validateResumeStructure({
    prepared: input.prepared,
    level: input.level,
    applyingTo: input.applyingTo,
  });

  if (
    structure.status === "uncertain" ||
    structure.maximumScore === null
  ) {
    throw new ParserError(
      "UNRELIABLE_EXTRACTION",
      "Mandatory resume structure could not be reliably verified."
    );
  }

  const quality = runQualityScoring({
    prepared: input.prepared,
    structure,
    level: input.level,
    applyingTo: input.applyingTo,
  });

  assertQualityResult(quality);

  return quality;
}

// --------------------------------------------------
// QUALITY RESULT ELIGIBILITY
// --------------------------------------------------

export function assertQualityResult(
  quality: QualityResult
): void {
  if (
    quality.status === "unscorable" ||
    quality.finalScore === null ||
    quality.rawScore === null ||
    quality.band === null ||
    quality.structure.status === "uncertain" ||
    quality.structure.maximumScore === null
  ) {
    throw new ParserError(
      "UNRELIABLE_EXTRACTION",
      "Insufficient reliable evidence for a resume quality score."
    );
  }
}

// --------------------------------------------------
// INDEPENDENT RELEVANCE SCORING
// --------------------------------------------------

export function calculateRelevance(
  input: ScoreInput
): RelevanceResult {
  return runRelevanceScoring(input);
}

// --------------------------------------------------
// ASSEMBLE COMPLETE REPORT
// --------------------------------------------------

export function assembleScoringResult(
  quality: QualityResult,
  relevance: RelevanceResult
): CheckResult {
  assertQualityResult(quality);

  const structure = quality.structure;

  if (
    quality.status === "unscorable" ||
    quality.finalScore === null ||
    quality.rawScore === null ||
    quality.band === null ||
    structure.status === "uncertain" ||
    structure.maximumScore === null
  ) {
    throw new ParserError(
      "UNRELIABLE_EXTRACTION",
      "Insufficient reliable evidence for a resume quality score."
    );
  }

  const modules: ModuleResult[] =
    quality.modules.map((module) => ({
      id: module.id,
      label: module.label,
      points: module.points,
      max: module.max,
      assessedMax: module.assessedMax,
      unassessedMax: module.unassessedMax,
      coverage: module.coverage,

      issues: module.issues.map((issue) => ({
        message: issue.message,
        lost: issue.lost,
      })),

      passed: module.passed,
      tips: module.tips,
    }));

  const caps = quality.caps
    .filter(
      (cap) => cap.max < quality.rawScore!
    )
    .map((cap) => ({
      max: cap.max,
      reason: cap.reason,
    }));

  const topIssues = quality.topIssues.map(
    (issue) => ({
      message: issue.message,
      lost: issue.lost,
      module: issue.module,
    })
  );

  const notes = [
    ...quality.notes,
    ...quality.warnings,
    ...relevance.notes,
  ];

  return {
    total: quality.finalScore,
    rawTotal: quality.rawScore,
    band: quality.band,

    modules,
    topIssues,
    caps,
    notes,

    structure,
    quality,

    qualityPreview: {
      name: quality.name,
      version: quality.version,
      status: quality.status,
      coverage: quality.coverage,
      assessedMax: quality.assessedMax,
      unassessedMax: quality.unassessedMax,
      structureStatus: structure.status,
      maximumScore: structure.maximumScore,
    },

    relevance,
  };
}

// --------------------------------------------------
// STANDARD SCORING ENTRY POINT
// --------------------------------------------------

export function runScoring(
  input: ScoreInput
): CheckResult {
  const scoringInput =
    prepareScoringInput(input);

  const quality =
    calculateQuality(scoringInput);

  const relevance =
    calculateRelevance(scoringInput);

  return assembleScoringResult(
    quality,
    relevance
  );
}