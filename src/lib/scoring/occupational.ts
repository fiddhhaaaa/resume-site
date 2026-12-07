import {
  analyzePreparedResumeSkills,
} from "@/lib/skill-classification";

import type {
  ResumeSkillAnalysisOptions,
  ResumeSkillAnalysisResult,
} from "@/lib/skill-classification";

import {
  scoreOccupationalRelevance,
  generateRelevanceRecommendations,
} from "@/lib/relevance";

import type {
  OccupationalRelevanceResult,
  RelevanceRecommendationResult,
} from "@/lib/relevance";

import {
  prepareScoringInput,
  calculateQuality,
  assembleScoringResult,
} from "./index";

import type {
  ScoreInput,
  PreparedScoreInput,
  CheckResult,
  RelevanceResult,
} from "./types";

import type {
  QualityResult,
} from "@/lib/quality";

import {
  RELEVANCE_CONFIG,
} from "@/config/relevance";

export const OCCUPATIONAL_INTEGRATION_VERSION =
  "1.0.0";

export type OccupationalReport = {
  version: string;

  status:
    | "completed"
    | "unavailable";

  relevance:
    OccupationalRelevanceResult | null;

  recommendations:
    RelevanceRecommendationResult | null;

  notes: string[];
};

export type IntegratedCheckResult =
  CheckResult & {
    occupational: OccupationalReport;
  };

export type OccupationalAnalyzer = (
  prepared: PreparedScoreInput["prepared"],

  level: PreparedScoreInput["level"],

  options?: ResumeSkillAnalysisOptions
) => Promise<ResumeSkillAnalysisResult>;

export type OccupationalIntegrationOptions = {
  analyzer?: OccupationalAnalyzer;

  analysisOptions?: ResumeSkillAnalysisOptions;
};

// --------------------------------------------------
// REMOVE LEGACY TARGET INPUTS
// --------------------------------------------------

export function createAutomaticScoringInput(
  input: ScoreInput
): ScoreInput {
  return {
    ...input,

    role: null,

    jobAd: "",
  };
}

// --------------------------------------------------
// SAFE UNAVAILABLE RESULT
// --------------------------------------------------

export function createUnavailableOccupationalReport():
  OccupationalReport {
  return {
    version:
      OCCUPATIONAL_INTEGRATION_VERSION,

    status: "unavailable",

    relevance: null,

    recommendations: null,

    notes: [
      "Occupational analysis is currently unavailable.",

      "Your resume quality score is unaffected.",
    ],
  };
}

// --------------------------------------------------
// ASYNCHRONOUS OCCUPATIONAL ANALYSIS
// --------------------------------------------------

export async function calculateOccupationalReport(
  input: PreparedScoreInput,

  options: OccupationalIntegrationOptions = {}
): Promise<OccupationalReport> {
  const analyzer =
    options.analyzer ??
    analyzePreparedResumeSkills;

  try {
    const analysis =
      await analyzer(
        input.prepared,

        input.level,

        options.analysisOptions
      );

    if (
      analysis.careerLevel !==
      input.level
    ) {
      throw new Error(
        "Occupational career level mismatch."
      );
    }

    const relevance =
      scoreOccupationalRelevance(
        analysis
      );

    const recommendations =
      generateRelevanceRecommendations(
        analysis
      );

    return {
      version:
        OCCUPATIONAL_INTEGRATION_VERSION,

      status: "completed",

      relevance,

      recommendations,

      notes: [
        "Occupational analysis uses recognized resume evidence.",

        "Occupational evidence does not modify the resume quality score.",

        "An overall occupational relevance score remains unavailable until calibration.",
      ],
    };
  } catch {
    // Do not expose database errors,
    // resume text or private information.

    console.warn(
      "[occupational-analysis] Analysis unavailable."
    );

    return createUnavailableOccupationalReport();
  }
}

// --------------------------------------------------
// LEGACY RESPONSE COMPATIBILITY
// --------------------------------------------------

export function createAutomaticRelevanceCompatibility():
  RelevanceResult {
  return {
    status: "not-requested",

    mode: "none",

    score: null,

    version:
      RELEVANCE_CONFIG.version,

    notes: [
      "Manual keyword relevance is not used in automatic occupational analysis.",

      "Resume quality is assessed independently.",
    ],
  };
}

// --------------------------------------------------
// COMBINED REPORT ASSEMBLY
// --------------------------------------------------

export function assembleIntegratedScoringResult(
  quality: QualityResult,

  occupational: OccupationalReport
): IntegratedCheckResult {
  const result =
    assembleScoringResult(
      quality,

      createAutomaticRelevanceCompatibility()
    );

  return {
    ...result,

    occupational,
  };
}

// --------------------------------------------------
// ASYNCHRONOUS SCORING ENTRY POINT
// --------------------------------------------------

export async function runIntegratedScoring(
  input: ScoreInput,

  options: OccupationalIntegrationOptions = {}
): Promise<IntegratedCheckResult> {
  const automaticInput =
    createAutomaticScoringInput(
      input
    );

  const prepared =
    prepareScoringInput(
      automaticInput
    );

  // Quality scoring must succeed before
  // optional occupational analysis starts.

  const quality =
    calculateQuality(
      prepared
    );

  const occupational =
    await calculateOccupationalReport(
      prepared,

      options
    );

  return assembleIntegratedScoringResult(
    quality,

    occupational
  );
}