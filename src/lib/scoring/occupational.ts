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

import {
  analyzeResumeIntegrity,
  createUnavailableManipulationResult,
} from "@/lib/manipulation/analyze";

import type {
  ManipulationResult,
} from "@/lib/manipulation";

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
    integrity: ManipulationResult;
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

export function createAutomaticScoringInput(
  input: ScoreInput
): ScoreInput {
  return {
    ...input,
    role: null,
    jobAd: "",
  };
}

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

function buildOccupationalReport(
  analysis: ResumeSkillAnalysisResult
): OccupationalReport {
  const relevance =
    scoreOccupationalRelevance(analysis);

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
}

async function getOccupationalAnalysis(
  input: PreparedScoreInput,

  options: OccupationalIntegrationOptions
): Promise<ResumeSkillAnalysisResult> {
  const analyzer =
    options.analyzer ??
    analyzePreparedResumeSkills;

  const analysis = await analyzer(
    input.prepared,
    input.level,
    options.analysisOptions
  );

  if (
    analysis.careerLevel !== input.level
  ) {
    throw new Error(
      "Occupational career level mismatch."
    );
  }

  return analysis;
}

export async function calculateOccupationalReport(
  input: PreparedScoreInput,

  options: OccupationalIntegrationOptions = {}
): Promise<OccupationalReport> {
  try {
    const analysis =
      await getOccupationalAnalysis(
        input,
        options
      );

    return buildOccupationalReport(
      analysis
    );
  } catch {
    console.warn(
      "[occupational-analysis] Analysis unavailable."
    );

    return createUnavailableOccupationalReport();
  }
}

export function createAutomaticRelevanceCompatibility():
  RelevanceResult {
  return {
    status: "not-requested",

    mode: "none",

    score: null,

    version: RELEVANCE_CONFIG.version,

    notes: [
      "Manual keyword relevance is not used in automatic occupational analysis.",
      "Resume quality is assessed independently.",
    ],
  };
}

export function assembleIntegratedScoringResult(
  quality: QualityResult,

  occupational: OccupationalReport,

  integrity: ManipulationResult =
    createUnavailableManipulationResult()
): IntegratedCheckResult {
  const result = assembleScoringResult(
    quality,

    createAutomaticRelevanceCompatibility()
  );

  return {
    ...result,
    occupational,
    integrity,
  };
}

export async function runIntegratedScoring(
  input: ScoreInput,

  options: OccupationalIntegrationOptions = {}
): Promise<IntegratedCheckResult> {
  const automaticInput =
    createAutomaticScoringInput(input);

  const prepared =
    prepareScoringInput(automaticInput);

  const quality =
    calculateQuality(prepared);

  let analysis:
    ResumeSkillAnalysisResult | undefined;

  let occupational =
    createUnavailableOccupationalReport();

  try {
    analysis =
      await getOccupationalAnalysis(
        prepared,
        options
      );

    occupational =
      buildOccupationalReport(
        analysis
      );
  } catch {
    console.warn(
      "[occupational-analysis] Analysis unavailable."
    );
  }

  let integrity =
    createUnavailableManipulationResult();

  try {
    integrity = analyzeResumeIntegrity(
      prepared,
      analysis?.detection.document
    );
  } catch {
    console.warn(
      "[resume-integrity] Analysis unavailable."
    );
  }

  return assembleIntegratedScoringResult(
    quality,
    occupational,
    integrity
  );
}