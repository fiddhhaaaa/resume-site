import { scoreAchievements } from "./achievements";
import { scoreContact } from "./contact";
import { scoreKeywords } from "./keywords";
import { scoreReadability } from "./readability";
import { scoreSections } from "./sections";
import { scoreStructure } from "./structure";
import { CAP } from "./caps";

import { ParserError } from "@/lib/parsers/validation";
import { preprocessResume } from "@/lib/preprocessing";

import {
  validateResumeStructure,
} from "@/lib/structure";

import type {
  Cap,
  CheckResult,
  ModuleResult,
  ScoreInput,
  PreparedScoreInput,
} from "./types";

function bandFor(
  total: number
): CheckResult["band"] {
  if (total >= 80) return "good";
  if (total >= 60) return "fair";
  return "poor";
}

// SCORING ELIGIBILITY

export function assertScoringEligibility(
  input: ScoreInput
): void {
  const { parsed } = input;
  const { reliability } = parsed;

  if (reliability.status === "unreadable") {
    throw new ParserError(
      "UNREADABLE_DOCUMENT",
      "Insufficient readable text."
    );
  }

  if (reliability.status !== "reliable") {
    throw new ParserError(
      "UNRELIABLE_EXTRACTION",
      "Resume extraction could not be reliably verified."
    );
  }

  if (!reliability.readingOrderReliable) {
    throw new ParserError(
      "UNRELIABLE_EXTRACTION",
      "Resume reading order could not be verified."
    );
  }

  if (!reliability.physicalLinesVerified) {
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

// PREPARE SCORING INPUT

export function prepareScoringInput(
  input: ScoreInput
): PreparedScoreInput {
  assertScoringEligibility(input);

  const prepared = preprocessResume(
    input.parsed
  );

  return {
    ...input,
    prepared,
  };
}

// MANDATORY COLUMN LAYOUT CAP
//
// Retained as a public helper for existing
// callers and regression tests.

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

// APPLY SCORE CAPS

export function applyScoreCaps(
  rawTotal: number,
  caps: Cap[]
): number {
  return Math.min(
    rawTotal,
    ...caps.map((cap) => cap.max)
  );
}

// MAIN SCORING ENGINE

export function runScoring(
  input: ScoreInput
): CheckResult {
  const scoringInput =
    prepareScoringInput(input);

  // Evaluate the mandatory structure once
  // using the prepared resume.

  const structure =
    validateResumeStructure({
      prepared: scoringInput.prepared,
      level: scoringInput.level,
      applyingTo: scoringInput.applyingTo,
    });

  // Never calculate a final score when
  // mandatory structure is uncertain.

  if (
    structure.status === "uncertain" ||
    structure.maximumScore === null
  ) {
    throw new ParserError(
      "UNRELIABLE_EXTRACTION",
      "Mandatory resume structure could not be reliably verified."
    );
  }

  const notes: string[] = [];

  const modules: ModuleResult[] = [
    scoreReadability(scoringInput),
    scoreContact(scoringInput),
    scoreSections(scoringInput),
    scoreAchievements(scoringInput),
    scoreStructure(
      scoringInput,
      structure
    ),
  ];

  const keywords =
    scoreKeywords(scoringInput);

  if (keywords) {
    modules.push(keywords);
  } else {
    notes.push(
      "Keyword check skipped. Add a job description to include keyword matching in your score."
    );
  }

  notes.push(
    "This score is based on the Posting Global Resume Structure Standard and scoring rules. It is not a universal ATS score or a guarantee of employer selection."
  );

  if (structure.status === "fail") {
    notes.push(
      "The resume does not meet the mandatory structure standard and is not eligible for a score above 79."
    );
  }

  // RAW SCORE CALCULATION

  const earned = modules.reduce(
    (sum, module) => sum + module.points,
    0
  );

  const possible = modules.reduce(
    (sum, module) => sum + module.max,
    0
  );

  const rawTotal =
    possible === 0
      ? 0
      : Math.round((earned / possible) * 100);

  // COLLECT SCORE CAPS
  //
  // The structure module already includes
  // the verified layout cap when applicable.
  // Do not add the same layout cap twice.

  const allCaps = modules
    .flatMap(
      (module) => module.caps ?? []
    )
    .sort((a, b) => a.max - b.max);

  // Independently enforce the structure
  // engine's maximum as a final safeguard.

  const total = Math.min(
    applyScoreCaps(
      rawTotal,
      allCaps
    ),
    structure.maximumScore
  );

  // Preserve the existing response contract:
  // report caps that actually restrict
  // the raw score.

  const caps = allCaps.filter(
    (cap) => cap.max < rawTotal
  );

  // PRIORITY ISSUES

  const topIssues = modules
    .flatMap((module) =>
      module.issues.map((issue) => ({
        ...issue,
        module: module.label,
      }))
    )
    .filter((issue) => issue.lost > 0)
    .sort((a, b) => b.lost - a.lost);

  return {
    total,
    rawTotal,
    band: bandFor(total),
    modules,
    topIssues,
    caps,
    notes,
    structure,
  };
}