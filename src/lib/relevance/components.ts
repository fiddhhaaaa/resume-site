import {
  RELEVANCE_CONFIG,
} from "@/config/relevance";

import type {
  ResumeSkillAnalysisResult,
} from "@/lib/skill-classification";

import {
  getRelevanceWeights,
} from "./coverage";

import type {
  RelevanceComponentId,
  RelevanceComponentResult,
  RelevanceCoverageResult,
  RelevanceEvidenceRecord,
} from "./types";

const MINIMUM_COMPONENT_RECORDS = 3;

export function roundRelevancePoints(
  value: number
): number {
  if (!Number.isFinite(value)) {
    throw new Error(
      "Invalid relevance points."
    );
  }

  return Math.round(value * 100) / 100;
}

export function isCoreOccupationalSkill(
  item: RelevanceEvidenceRecord
): boolean {
  return (
    item.importance === "essential" ||
    item.importance === "high"
  );
}

export function isSupplementaryOccupationalSkill(
  item: RelevanceEvidenceRecord
): boolean {
  return (
    item.importance === "supplementary" ||
    item.importance === "medium" ||
    item.importance === "low" ||
    item.importance === "relevant"
  );
}

export function calculateEvidenceStrength(
  evidence: readonly RelevanceEvidenceRecord[]
): number | null {
  if (evidence.length === 0) {
    return null;
  }

  const seen = new Set<string>();

  let total = 0;

  for (const item of evidence) {
    const key = JSON.stringify([
      item.sourceId,
      item.skillId,
    ]);

    if (seen.has(key)) {
      throw new Error(
        "Duplicate relevance evidence."
      );
    }

    seen.add(key);

    if (
      !Number.isFinite(item.evidenceWeight) ||
      item.evidenceWeight <= 0 ||
      item.evidenceWeight > 1
    ) {
      throw new Error(
        "Invalid relevance evidence weight."
      );
    }

    total += item.evidenceWeight;
  }

  return total / evidence.length;
}

function createUnassessedComponent(
  id: RelevanceComponentId,

  max: number,

  notes: string[],

  evidenceCount = 0
): RelevanceComponentResult {
  return {
    id,

    label:
      RELEVANCE_CONFIG.components[id],

    status: "unassessed",

    points: null,

    max,

    assessedMax: 0,

    unassessedMax: max,

    evidenceCount,

    notes,
  };
}

function createEvidenceComponent(
  id: RelevanceComponentId,

  max: number,

  strength: number | null,

  evidenceCount: number,

  notes: string[]
): RelevanceComponentResult {
  if (
    strength === null ||
    evidenceCount === 0
  ) {
    return createUnassessedComponent(
      id,
      max,
      [
        ...notes,
        "No verified evidence is available for this component.",
        "Missing evidence does not establish missing competency.",
      ]
    );
  }

  if (
    !Number.isFinite(strength) ||
    strength < 0 ||
    strength > 1
  ) {
    throw new Error(
      "Invalid relevance component strength."
    );
  }

  if (
    evidenceCount <
    MINIMUM_COMPONENT_RECORDS
  ) {
    return {
      id,

      label:
        RELEVANCE_CONFIG.components[id],

      status: "partial",

      points: null,

      max,

      assessedMax: 0,

      unassessedMax: max,

      evidenceCount,

      notes: [
        ...notes,
        "Too few verified records are available for a component estimate.",
      ],
    };
  }

  return {
    id,

    label:
      RELEVANCE_CONFIG.components[id],

    status: "assessed",

    points:
      roundRelevancePoints(
        strength * max
      ),

    max,

    assessedMax: max,

    unassessedMax: 0,

    evidenceCount,

    notes,
  };
}

export function calculateRelevanceComponents(
  analysis: ResumeSkillAnalysisResult,

  coverage: RelevanceCoverageResult
): RelevanceComponentResult[] {
  if (
    analysis.careerLevel !==
    coverage.careerLevel
  ) {
    throw new Error(
      "Relevance component career level mismatch."
    );
  }

  const weights =
    getRelevanceWeights(
      coverage.careerLevel
    );

  const ids = Object.keys(
    RELEVANCE_CONFIG.components
  ) as RelevanceComponentId[];

  if (
    coverage.status !== "eligible" ||
    !coverage.allowEvidenceAssessment
  ) {
    return ids.map(
      (id) =>
        createUnassessedComponent(
          id,
          weights[id],
          [
            "Occupational evidence assessment is not eligible.",
          ]
        )
    );
  }

  const evidence =
    coverage.evidence;

  // Validate the complete evidence collection
  // before dividing it into components.

  calculateEvidenceStrength(evidence);

  const core =
    evidence.filter(
      isCoreOccupationalSkill
    );

  const supplementary =
    evidence.filter(
      isSupplementaryOccupationalSkill
    );

  const demonstrated =
    evidence.filter(
      (item) =>
        item.evidenceStatus ===
        "demonstrated"
    );

  const originalEvidence =
    new Map(
      analysis.classification.skills.map(
        (item) => [
          JSON.stringify([
            item.skill.source_id,
            item.skill.id,
          ]),
          item,
        ]
      )
    );

  const educationalKeys =
    new Set<string>();

  for (
    const section of
      analysis.detection.document.sections
  ) {
    const sectionType =
      section.input.section;

    if (
      sectionType !== "education" &&
      sectionType !== "training" &&
      sectionType !== "certifications"
    ) {
      continue;
    }

    for (
      const item of
        analysis.detection.document.skills
    ) {
      const supported =
        item.occurrences.some(
          (occurrence) =>
            occurrence.sectionId ===
              section.input.id &&

            occurrence.context ===
              "studied"
        );

      if (supported) {
        educationalKeys.add(
          JSON.stringify([
            item.skill.source_id,
            item.skill.id,
          ])
        );
      }
    }
  }

  const educational =
    evidence.filter(
      (item) => {
        const key =
          JSON.stringify([
            item.sourceId,
            item.skillId,
          ]);

        const original =
          originalEvidence.get(key);

        return (
          educationalKeys.has(key) &&

          Boolean(original) &&

          !original?.conflictingEvidence &&

          !original?.hasNegatedEvidence &&

          (original?.contexts.studied ?? 0) > 0
        );
      }
    );

  const educationalWeight =
    coverage.careerLevel === "fresher"
      ? 0.8
      : 0.5;

  // Practical and educational estimates describe
  // the distribution of recognized evidence.
  // They do not measure candidate competence.

  const practicalStrength =
    demonstrated.length > 0 &&
    evidence.length > 0

      ? demonstrated.length /
        evidence.length

      : null;

  const educationalStrength =
    educational.length > 0 &&
    evidence.length > 0

      ? (
          educational.length /
          evidence.length
        ) * educationalWeight

      : null;

  return [
    createEvidenceComponent(
      "coreAlignment",

      weights.coreAlignment,

      calculateEvidenceStrength(core),

      core.length,

      [
        "Measures evidence strength among recognized core occupational skills.",
        "Does not measure coverage of all essential occupational requirements.",
        "ESCO and O*NET importance categories are interpreted using provisional Posting Global rules.",
      ]
    ),

    createEvidenceComponent(
      "supplementaryAlignment",

      weights.supplementaryAlignment,

      calculateEvidenceStrength(
        supplementary
      ),

      supplementary.length,

      [
        "Measures evidence strength among recognized supplementary occupational skills.",
        "Unmatched occupational records are not treated as confirmed deficiencies.",
      ]
    ),

    createEvidenceComponent(
      "practicalEvidence",

      weights.practicalEvidence,

      practicalStrength,

      demonstrated.length,

      [
        "Measures the proportion of verified occupational evidence supported by demonstrated activity.",
        "Repeated mentions do not increase the contribution.",
        "This is a resume evidence indicator, not a professional proficiency assessment.",
      ]
    ),

    createEvidenceComponent(
      "educationalEvidence",

      weights.educationalEvidence,

      educationalStrength,

      educational.length,

      [
        "Measures studied occupational evidence within education, training or certification sections.",
        "Career-level educational evidence weighting is applied.",
        "Does not independently verify qualifications or certifications.",
      ]
    ),
  ];
}