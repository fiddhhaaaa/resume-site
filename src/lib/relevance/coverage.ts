import {
  RELEVANCE_CONFIG,
} from "@/config/relevance";

import type {
  ResumeSkillAnalysisResult,
  OccupationalSkillAssessment,
} from "@/lib/skill-classification";

import type {
  RelevanceCareerLevel,
  RelevanceCoverageResult,
  RelevanceCoverageIssue,
  RelevanceCoverageReason,
  RelevanceEvidenceRecord,
} from "./types";

function compareText(
  a: string,
  b: string
): number {
  return a === b
    ? 0
    : a < b
      ? -1
      : 1;
}

export function validateRelevanceCareerLevel(
  level: RelevanceCareerLevel
): void {
  if (
    level !== "experienced" &&
    level !== "fresher"
  ) {
    throw new Error(
      "Unsupported relevance career level."
    );
  }
}

export function getRelevanceWeights(
  level: RelevanceCareerLevel
) {
  validateRelevanceCareerLevel(level);

  return {
    ...RELEVANCE_CONFIG.weights[level],
  };
}

export function isPositiveOccupationalEvidence(
  item: OccupationalSkillAssessment
): boolean {
  return (
    item.recognizedInResume &&

    Number.isFinite(
      item.evidenceWeight
    ) &&

    item.evidenceWeight > 0 &&

    item.evidenceWeight <= 1 &&

    (
      item.evidenceStatus ===
        "demonstrated" ||

      item.evidenceStatus ===
        "listed" ||

      item.evidenceStatus ===
        "studied"
    )
  );
}

export function hasVerifiedOccupationalImportance(
  item: OccupationalSkillAssessment
): boolean {
  const importance =
    item.importance;

  if (
    importance.skillId !==
      item.skillId ||

    importance.sourceId !==
      item.sourceId
  ) {
    return false;
  }

  if (
    importance.method ===
    "esco-relationship"
  ) {
    return (
      item.sourceId ===
        "esco-1.2.1" &&

      importance.normalizedImportance ===
        null &&

      (
        (
          importance.relationType ===
            "essential" &&

          importance.level ===
            "essential"
        ) ||

        (
          importance.relationType ===
            "optional" &&

          importance.level ===
            "supplementary"
        )
      )
    );
  }

  if (
    importance.method ===
    "onet-software"
  ) {
    return (
      item.sourceId ===
        "onet-31.0" &&

      importance.relationType ===
        "software" &&

      importance.level ===
        "relevant" &&

      importance.normalizedImportance ===
        null
    );
  }

  if (
    importance.method ===
    "onet-rating"
  ) {
    const value =
      importance.normalizedImportance;

    if (
      item.sourceId !==
        "onet-31.0" ||

      (
        importance.relationType !==
          "competency" &&

        importance.relationType !==
          "knowledge"
      ) ||

      value === null ||

      !Number.isFinite(value) ||

      value < 0 ||

      value > 100
    ) {
      return false;
    }

    const expectedLevel =
      value >= 75
        ? "high"
        : value >= 50
          ? "medium"
          : "low";

    return (
      importance.level ===
      expectedLevel
    );
  }

  return false;
}

function createIssue(
  code: RelevanceCoverageReason,

  message: string
): RelevanceCoverageIssue {
  return {
    code,
    message,
  };
}

export function evaluateRelevanceCoverage(
  analysis: ResumeSkillAnalysisResult
): RelevanceCoverageResult {
  const level =
    analysis.careerLevel;

  validateRelevanceCareerLevel(level);

  const detection =
    analysis.detection;

  const classification =
    analysis.classification;

  const assessment =
    analysis.assessment;

  const primary =
    detection.confidence.primaryRole;

  const issues: RelevanceCoverageIssue[] =
    [];

  const addIssue = (
    code: RelevanceCoverageReason,

    message: string
  ): void => {
    if (
      !issues.some(
        (item) =>
          item.code === code
      )
    ) {
      issues.push(
        createIssue(
          code,
          message
        )
      );
    }
  };

  const result: RelevanceCoverageResult = {
    status: "unavailable",

    careerLevel: level,

    occupationId:
      primary?.occupation.id ?? null,

    occupationTitle:
      primary?.occupation.title ?? null,

    occupationSourceId:
      primary?.occupation.source_id ?? null,

    occupationalSkillCount: 0,

    matchedSkillCount: 0,

    verifiedImportanceSkillCount: 0,

    demonstratedSkillCount: 0,

    listedSkillCount: 0,

    studiedSkillCount: 0,

    conflictingSkillCount: 0,

    notEvidencedSkillCount: 0,

    unverifiedSkillCount: 0,

    evidence: [],

    allowEvidenceAssessment: false,

    allowOverallScore: false,

    allowRecommendations: false,

    issues,
  };

  if (
    detection.careerLevel !== level ||

    classification.careerLevel !== level
  ) {
    addIssue(
      "CAREER_LEVEL_MISMATCH",

      "Analysis components use inconsistent career levels."
    );

    result.status = "incomplete";

    return result;
  }

  if (
    !primary ||

    detection.confidence.status !==
      "high" ||

    !detection.confidence
      .allowRoleRecommendations
  ) {
    addIssue(
      "ROLE_CONFIDENCE_INSUFFICIENT",

      "Automatic occupational identification is not sufficiently confident."
    );

    result.status = "role-uncertain";

    return result;
  }

  if (
    !analysis.coverage.nlpComplete ||

    detection.document.coverage.status !==
      "complete" ||

    detection.document.coverage.truncated
  ) {
    addIssue(
      "NLP_INCOMPLETE",

      "Resume language analysis is incomplete."
    );
  }

  if (
    !analysis.coverage.roleDetectionComplete ||

    detection.ranking.coverage.status !==
      "complete" ||

    detection.ranking.coverage.truncated
  ) {
    addIssue(
      "ROLE_DETECTION_INCOMPLETE",

      "Occupational role ranking is incomplete."
    );
  }

  if (
    !analysis.coverage.classificationComplete ||

    classification.coverage.status !==
      "complete" ||

    classification.coverage.truncated
  ) {
    addIssue(
      "CLASSIFICATION_INCOMPLETE",

      "Resume skill classification is incomplete."
    );
  }

  if (
    assessment.status ===
    "incomplete"
  ) {
    addIssue(
      "ASSESSMENT_INCOMPLETE",

      "Occupational evidence assessment is incomplete."
    );
  }

  if (
    assessment.status !==
      "available" &&

    assessment.status !==
      "incomplete"
  ) {
    addIssue(
      "ASSESSMENT_UNAVAILABLE",

      "A reliable occupational assessment is unavailable."
    );
  }

  if (
    assessment.status === "available" &&

    (
      assessment.occupationId !==
        primary.occupation.id ||

      assessment.occupationTitle !==
        primary.occupation.title
    )
  ) {
    addIssue(
      "OCCUPATION_MISMATCH",

      "The assessed occupation does not match the detected occupation."
    );
  }

  if (
    analysis.coverage.status !==
    "complete"
  ) {
    addIssue(
      "ASSESSMENT_INCOMPLETE",

      "Integrated resume analysis is incomplete."
    );
  }

  if (issues.length > 0) {
    result.status =
      issues.every(
        (item) =>
          item.code ===
          "ASSESSMENT_UNAVAILABLE"
      )
        ? "unavailable"
        : "incomplete";

    return result;
  }

  if (
    assessment.skills.length >
    RELEVANCE_CONFIG.limits
      .maximumEvidenceRecords
  ) {
    addIssue(
      "EVIDENCE_LIMIT_EXCEEDED",

      "Occupational evidence exceeds the supported assessment limit."
    );

    result.status = "incomplete";

    return result;
  }

  const sourceEvidence =
    new Map<
      string,
      typeof classification.skills[number]
    >();

  for (
    const item of
      classification.skills
  ) {
    const key = JSON.stringify([
      item.skill.source_id,
      item.skill.id,
    ]);

    if (sourceEvidence.has(key)) {
      addIssue(
        "DUPLICATE_EVIDENCE",

        "Duplicate resume skill records require verification."
      );
    } else {
      sourceEvidence.set(
        key,
        item
      );
    }
  }

  const seen = new Set<string>();

  const evidence: RelevanceEvidenceRecord[] =
    [];

  for (const item of assessment.skills) {
    const key = JSON.stringify([
      item.sourceId,
      item.skillId,
    ]);

    if (seen.has(key)) {
      addIssue(
        "DUPLICATE_EVIDENCE",

        "Duplicate occupational skill records require verification."
      );

      continue;
    }

    seen.add(key);

    if (
      !item.skillId.trim() ||

      !item.label.trim() ||

      item.sourceId !==
        primary.occupation.source_id ||

      item.importance.skillId !==
        item.skillId ||

      item.importance.sourceId !==
        item.sourceId ||

      !Number.isFinite(
        item.evidenceWeight
      ) ||

      item.evidenceWeight < 0 ||

      item.evidenceWeight > 1 ||

      item.potentialGap
    ) {
      addIssue(
        "INVALID_EVIDENCE",

        "An occupational evidence record could not be verified."
      );

      continue;
    }

    result.occupationalSkillCount++;

    switch (item.evidenceStatus) {
      case "demonstrated":
        result.demonstratedSkillCount++;
        break;

      case "listed":
        result.listedSkillCount++;
        break;

      case "studied":
        result.studiedSkillCount++;
        break;

      case "conflicting":
        result.conflictingSkillCount++;
        break;

      case "not-evidenced":
        result.notEvidencedSkillCount++;
        break;

      case "unverified":
        result.unverifiedSkillCount++;
        break;

      default:
        addIssue(
          "INVALID_EVIDENCE",

          "Unsupported occupational evidence status."
        );
    }

    const positiveStatus =
      item.evidenceStatus ===
        "demonstrated" ||

      item.evidenceStatus ===
        "listed" ||

      item.evidenceStatus ===
        "studied";

    if (
      positiveStatus &&

      !isPositiveOccupationalEvidence(
        item
      )
    ) {
      addIssue(
        "INVALID_EVIDENCE",

        "Positive evidence status is inconsistent with its evidence weight."
      );

      continue;
    }

    if (
      !isPositiveOccupationalEvidence(
        item
      )
    ) {
      continue;
    }

    const original =
      sourceEvidence.get(key);

    if (
      !original ||

      !original.hasPositiveEvidence ||

      original.conflictingEvidence ||

      original.hasNegatedEvidence ||

      original.evidenceWeight !==
        item.evidenceWeight ||

      original.contexts[
        item.evidenceStatus as
          "demonstrated" |
          "listed" |
          "studied"
      ] <= 0
    ) {
      addIssue(
        "INVALID_EVIDENCE",

        "Occupational evidence is inconsistent with the original resume analysis."
      );

      continue;
    }

    result.matchedSkillCount++;

    if (
      !hasVerifiedOccupationalImportance(
        item
      )
    ) {
      continue;
    }

    result.verifiedImportanceSkillCount++;

    evidence.push({
      skillId: item.skillId,

      sourceId: item.sourceId,

      label: item.label,

      importance:
        item.importance.level,

      normalizedImportance:
        item.importance.normalizedImportance,

      evidenceStatus:
        item.evidenceStatus,

      evidenceWeight:
        item.evidenceWeight,
    });
  }

  if (
    result.occupationalSkillCount !==
    assessment.summary.occupationalSkillCount
  ) {
    addIssue(
      "INVALID_EVIDENCE",

      "Occupational assessment counts are inconsistent."
    );
  }

  if (issues.length > 0) {
    result.status = "incomplete";

    return result;
  }

  evidence.sort(
    (a, b) =>
      compareText(
        a.sourceId,
        b.sourceId
      ) ||

      compareText(
        a.skillId,
        b.skillId
      )
  );

  result.evidence = evidence;

  if (
    result.matchedSkillCount <
    RELEVANCE_CONFIG.coverage
      .minimumMatchedSkills
  ) {
    addIssue(
      "INSUFFICIENT_MATCHED_SKILLS",

      "Too few occupational skill records are supported by positive resume evidence."
    );
  }

  if (
    result.verifiedImportanceSkillCount <
    RELEVANCE_CONFIG.coverage
      .minimumVerifiedImportanceSkills
  ) {
    addIssue(
      "INSUFFICIENT_IMPORTANCE_EVIDENCE",

      "Too few matched skills have verified occupational importance."
    );
  }

  const verifiedDemonstratedCount =
    evidence.filter(
      (item) =>
        item.evidenceStatus ===
        "demonstrated"
    ).length;

  if (
    verifiedDemonstratedCount <
    RELEVANCE_CONFIG.coverage
      .minimumDemonstratedSkills[level]
  ) {
    addIssue(
      "INSUFFICIENT_DEMONSTRATED_SKILLS",

      "Insufficient demonstrated occupational skill evidence for this career level."
    );
  }

  if (issues.length > 0) {
    result.status =
      "insufficient-evidence";

    return result;
  }

  result.status = "eligible";

  result.allowEvidenceAssessment =
    true;

  result.allowRecommendations =
    analysis.coverage
      .allowRoleRecommendations &&

    assessment.allowRecommendations;

  if (
    !result.allowRecommendations
  ) {
    addIssue(
      "RECOMMENDATIONS_BLOCKED",

      "Occupational recommendations are not authorized by the integrated analysis."
    );
  }

  result.allowOverallScore =
    RELEVANCE_CONFIG.safeguards
      .allowUncalibratedOverallScore;

  if (!result.allowOverallScore) {
    addIssue(
      "OVERALL_SCORE_NOT_CALIBRATED",

      "Overall occupational relevance scoring requires calibration."
    );
  }

  return result;
}