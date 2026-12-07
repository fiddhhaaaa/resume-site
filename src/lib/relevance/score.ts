import {
  RELEVANCE_CONFIG,
} from "@/config/relevance";

import type {
  ResumeSkillAnalysisResult,
} from "@/lib/skill-classification";

import {
  evaluateRelevanceCoverage,
} from "./coverage";

import {
  calculateRelevanceComponents,
} from "./components";

import type {
  OccupationalRelevanceResult,
  OccupationalRelevanceStatus,
} from "./types";

export function scoreOccupationalRelevance(
  analysis: ResumeSkillAnalysisResult
): OccupationalRelevanceResult {
  const coverage =
    evaluateRelevanceCoverage(
      analysis
    );

  const components =
    calculateRelevanceComponents(
      analysis,
      coverage
    );

  const notes: string[] = [
    "Occupational relevance is independent of resume quality.",

    "The assessment uses automatically identified occupational information and recognized resume evidence.",

    "Missing resume evidence does not establish missing competency.",

    "Source occupational classifications do not establish mandatory hiring requirements in India or the UAE.",
  ];

  let status:
    OccupationalRelevanceStatus;

  // Overall scoring remains disabled.
  // Component estimates must not be
  // normalized into a misleading score.

  const score: number | null = null;

  switch (coverage.status) {
    case "role-uncertain":
      status = "role-uncertain";

      notes.push(
        "Automatic occupational identification is not sufficiently confident."
      );

      break;

    case "incomplete":
      status = "incomplete";

      notes.push(
        "Incomplete analysis prevents a reliable occupational relevance estimate."
      );

      break;

    case "insufficient-evidence":
      status = "insufficient-evidence";

      notes.push(
        "Too little verified occupational evidence is available."
      );

      break;

    case "unavailable":
      status = "unavailable";

      notes.push(
        "Occupational assessment is currently unavailable."
      );

      break;

    case "eligible": {
      const assessed =
        components.filter(
          (item) =>
            item.status === "assessed"
        );

      status =
        assessed.length > 0

          ? "provisional"

          : "insufficient-evidence";

      notes.push(
        "Component estimates are preliminary evidence indicators."
      );

      notes.push(
        "An overall occupational relevance score is withheld until calibration."
      );

      if (
        assessed.length <
        components.length
      ) {
        notes.push(
          "One or more relevance components have insufficient verified evidence."
        );
      }

      break;
    }
  }

  return {
    name:
      RELEVANCE_CONFIG.name,

    version:
      RELEVANCE_CONFIG.version,

    careerLevel:
      analysis.careerLevel,

    status,

    score,

    maximumScore:
      RELEVANCE_CONFIG.maximumScore,

    occupationId:
      coverage.occupationId,

    occupationTitle:
      coverage.occupationTitle,

    occupationSourceId:
      coverage.occupationSourceId,

    components,

    coverage,

    notes: Array.from(
      new Set([
        ...notes,

        ...coverage.issues.map(
          (issue) => issue.message
        ),
      ])
    ),
  };
}