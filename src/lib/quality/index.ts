import {
  QUALITY_CONFIG,
  QUALITY_MODULE_IDS,
} from "@/config/quality";

import { scoreQualityStructure } from "./structure";
import { scoreQualityReadability } from "./readability";
import { scoreQualityContact } from "./contact";
import { scoreQualitySections } from "./sections";
import { scoreQualitySummary } from "./summary";
import { scoreQualitySkills } from "./skills";
import { scoreQualityAchievements } from "./achievements";

import {
  percentage,
  qualityBand,
  roundPoints,
  uniqueText,
} from "./utils";

import type {
  QualityInput,
  QualityResult,
  QualityCap,
  QualityModuleResult,
} from "./types";

export function runQualityScoring(
  input: QualityInput
): QualityResult {
  const { structure, prepared } = input;

  const configuredMax =
    QUALITY_CONFIG.maximumScore;

  const notes = [
    "This is the Posting Global Resume Quality Score. It is not a universal ATS score or a guarantee of employer selection.",
    "Resume quality is evaluated independently of target job roles and job descriptions.",
  ];

  const warnings = prepared.warnings.map(
    (warning) => warning.message
  );

  // Prevent scoring when mandatory
  // document properties are uncertain.

  if (
    prepared.original.reliability.status !==
      "reliable" ||
    !prepared.original.reliability
      .readingOrderReliable ||
    !prepared.original.reliability
      .physicalLinesVerified ||
    structure.status === "uncertain" ||
    structure.maximumScore === null
  ) {
    return {
      name: QUALITY_CONFIG.name,
      version: QUALITY_CONFIG.version,

      status: "unscorable",

      rawScore: null,
      finalScore: null,
      band: null,

      earnedPoints: 0,
      assessedMax: 0,
      configuredMax,
      unassessedMax: configuredMax,
      coverage: 0,

      structure,
      modules: [],
      caps: [],
      topIssues: [],

      warnings: uniqueText([
        ...warnings,
        "Mandatory resume properties could not be reliably verified.",
      ]),

      notes,
    };
  }

  // Evaluate all seven quality modules.

  const modules: QualityModuleResult[] = [
    scoreQualityStructure(input),
    scoreQualityReadability(input),
    scoreQualityContact(input),
    scoreQualitySections(input),
    scoreQualitySummary(input),
    scoreQualitySkills(input),
    scoreQualityAchievements(input),
  ];

  // Validate module configuration.

  const identifiers = new Set(
    modules.map((module) => module.id)
  );

  if (
    modules.length !==
      QUALITY_MODULE_IDS.length ||
    identifiers.size !==
      QUALITY_MODULE_IDS.length ||
    QUALITY_MODULE_IDS.some(
      (id) => !identifiers.has(id)
    )
  ) {
    throw new Error(
      "Invalid quality module configuration."
    );
  }

  const totalConfigured = roundPoints(
    modules.reduce(
      (sum, module) => sum + module.max,
      0
    )
  );

  if (totalConfigured !== configuredMax) {
    throw new Error(
      "Quality module weights must total 100."
    );
  }

  // Aggregate assessed and unassessed points.

  const earnedPoints = roundPoints(
    modules.reduce(
      (sum, module) => sum + module.points,
      0
    )
  );

  const assessedMax = roundPoints(
    modules.reduce(
      (sum, module) =>
        sum + module.assessedMax,
      0
    )
  );

  const unassessedMax = roundPoints(
    modules.reduce(
      (sum, module) =>
        sum + module.unassessedMax,
      0
    )
  );

  if (
    earnedPoints < 0 ||
    earnedPoints > assessedMax ||
    roundPoints(
      assessedMax + unassessedMax
    ) !== configuredMax
  ) {
    throw new Error(
      "Invalid quality score aggregation."
    );
  }

  const coverage = percentage(
    assessedMax,
    configuredMax
  );

  // Collect mandatory structure caps.

  const caps: QualityCap[] = [];

  if (structure.status === "fail") {
    const layoutViolation =
      structure.violations.find(
        (violation) =>
          violation.code ===
          "L06_SINGLE_COLUMN"
      );

    caps.push({
      code: layoutViolation
        ? "NON_SINGLE_COLUMN"
        : "MANDATORY_STRUCTURE",

      max: structure.maximumScore,

      reason: layoutViolation
        ? layoutViolation.message
        : "The resume does not meet the mandatory Posting Global Resume Structure Standard.",
    });

    notes.push(
      `The resume is not eligible for a score above ${structure.maximumScore} because mandatory structure requirements were not satisfied.`
    );
  }

  // Collect priority issues.

  const topIssues = modules
    .flatMap((module) =>
      module.issues.map((issue) => ({
        ...issue,
        module: module.label,
      }))
    )
    .filter((issue) => issue.lost > 0)
    .sort((a, b) => b.lost - a.lost);

  // Avoid scoring when too little evidence
  // is available for a meaningful estimate.

  if (assessedMax < 70) {
    return {
      name: QUALITY_CONFIG.name,
      version: QUALITY_CONFIG.version,

      status: "unscorable",

      rawScore: null,
      finalScore: null,
      band: null,

      earnedPoints,
      assessedMax,
      configuredMax,
      unassessedMax,
      coverage,

      structure,
      modules,
      caps,
      topIssues,

      warnings: uniqueText([
        ...warnings,
        "Insufficient assessment coverage for a meaningful quality score.",
      ]),

      notes,
    };
  }

  // Normalize only assessed criteria.

  const rawScore = Math.round(
    percentage(
      earnedPoints,
      assessedMax
    )
  );

  // Enforce mandatory structure independently
  // of the individual quality modules.

  const finalScore = Math.min(
    rawScore,
    structure.maximumScore,
    ...caps.map((cap) => cap.max)
  );

  const status =
    unassessedMax > 0
      ? "provisional"
      : "scored";

  if (status === "provisional") {
    warnings.push(
      `${unassessedMax} of 100 configured points could not be assessed.`
    );

    notes.push(
      `This provisional score is based on ${coverage}% assessment coverage. Unassessed criteria are excluded from the score denominator.`
    );
  }

  return {
    name: QUALITY_CONFIG.name,
    version: QUALITY_CONFIG.version,

    status,

    rawScore,
    finalScore,
    band: qualityBand(finalScore),

    earnedPoints,
    assessedMax,
    configuredMax,
    unassessedMax,
    coverage,

    structure,
    modules,
    caps,
    topIssues,

    warnings: uniqueText(warnings),
    notes: uniqueText(notes),
  };
}

export type {
  QualityInput,
  QualityResult,
  QualityModuleResult,
  QualityCriterion,
  QualityCriterionStatus,
  QualityIssue,
  QualityCap,
  QualityEvidence,
} from "./types";