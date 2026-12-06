import { scoreKeywords } from "./keywords";

import {
  countSkills,
} from "./skills-match";

import type {
  ScoreInput,
  RelevanceResult,
} from "./types";

const RELEVANCE_VERSION =
  "legacy-keywords-1.0.0";

export function runRelevanceScoring(
  input: ScoreInput
): RelevanceResult {
  const hasJobAd =
    input.jobAd.trim().length > 0;

  const hasRole =
    Boolean(input.role);

  if (!hasJobAd && !hasRole) {
    return {
      status: "not-requested",
      mode: "none",
      score: null,
      version: RELEVANCE_VERSION,

      notes: [
        "No job description or target role was provided.",
        "Resume quality is unaffected.",
      ],
    };
  }

  // Do not silently replace an insufficient
  // job description with role-based scoring.

  if (
    hasJobAd &&
    countSkills(input.jobAd).size < 3
  ) {
    return {
      status: "insufficient-data",
      mode: "job-description",
      score: null,
      version: RELEVANCE_VERSION,

      notes: [
        "The current keyword dictionary could not identify enough skills in the job description.",
        "This does not indicate poor resume quality.",
      ],
    };
  }

  const mode = hasJobAd
    ? "job-description"
    : "target-role";

  const result = scoreKeywords(input);

  if (!result || result.max <= 0) {
    return {
      status: "insufficient-data",
      mode,
      score: null,
      version: RELEVANCE_VERSION,

      notes: [
        "There is insufficient keyword information for a relevance estimate.",
        "Resume quality is unaffected.",
      ],
    };
  }

  const score = Math.round(
    Math.min(
      100,
      Math.max(
        0,
        (result.points / result.max) * 100
      )
    )
  );

  // Legacy keyword caps must never affect
  // the independent resume quality score.

  const module = {
    id: result.id,
    label: result.label,
    points: result.points,
    max: result.max,
    issues: result.issues,
    passed: result.passed,
    tips: result.tips,
  };

  return {
    status: "available",
    mode,
    score,
    version: RELEVANCE_VERSION,
    module,

    notes: [
      "This is a preliminary keyword relevance estimate using the current skill dictionary.",
      "It is not a literal percentage of all job requirements matched.",
      "Keyword relevance does not affect the resume quality score.",
    ],
  };
}