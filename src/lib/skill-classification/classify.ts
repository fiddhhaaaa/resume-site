import {
  SKILL_CLASSIFICATION_CONFIG,
} from "@/config/skill-classification";

import {
  normalizeKnowledgeTerm,
} from "@/lib/knowledge";

import type {
  SkillRecord,
} from "@/lib/knowledge";

import type {
  AggregatedSkillEvidence,
  DocumentAnalysisResult,
  EvidenceContext,
} from "@/lib/nlp";

import type {
  SkillCategory,
  SkillCareerLevel,
  SkillClassification,
  ClassificationMethod,
  ClassificationConfidence,
  ClassifiedSkillEvidence,
  SkillCategorySummary,
  SkillClassificationResult,
} from "./types";

const CONFIG =
  SKILL_CLASSIFICATION_CONFIG;

function compareText(
  a: string,
  b: string
): number {
  if (a === b) {
    return 0;
  }

  return a < b ? -1 : 1;
}

function readMetadataString(
  skill: SkillRecord,
  key: string
): string | null {
  const value =
    skill.metadata?.[key];

  if (typeof value !== "string") {
    return null;
  }

  return value.trim() || null;
}

function validateCareerLevel(
  level: SkillCareerLevel
): void {
  if (
    level !== "fresher" &&
    level !== "experienced"
  ) {
    throw new Error(
      "Unsupported skill classification career level."
    );
  }
}

export function getSkillCategoryLabel(
  category: SkillCategory
): string {
  return CONFIG.categories[category];
}

export function classifySkill(
  skill: SkillRecord
): SkillClassification {
  const skillType =
    normalizeKnowledgeTerm(
      skill.skill_type
    );

  const sourceCategory =
    readMetadataString(
      skill,
      "category"
    );

  let category: SkillCategory =
    "unclassified";

  let method: ClassificationMethod =
    "unclassified";

  let confidence:
    ClassificationConfidence =
      "unknown";

  const reasons: string[] = [];

  if (
    skill.source_id ===
    CONFIG.sources.onet
  ) {
    switch (skillType) {
      case "software":
        category = "digital";
        method = "source-type";
        confidence = "high";

        reasons.push(
          "O*NET software skill classification."
        );

        break;

      case "knowledge":
        category = "knowledge";
        method = "source-type";
        confidence = "high";

        reasons.push(
          "O*NET knowledge domain."
        );

        break;

      case "essential_skills":
      case "transferable_skills":
        category = "knowledge";
        method = "source-type";
        confidence = "moderate";

        reasons.push(
          "O*NET competency domain; detailed classification pending."
        );

        break;
    }
  }

  if (
    skill.source_id ===
    CONFIG.sources.esco
  ) {
    if (skillType === "knowledge") {
      category = "knowledge";
      method = "source-type";
      confidence = "high";

      reasons.push(
        "ESCO knowledge classification."
      );
    }
  }

  if (category === "unclassified") {
    reasons.push(
      "Available source information does not establish a detailed skill category."
    );
  }

  return {
    skillId: skill.id,

    sourceId: skill.source_id,

    externalId: skill.external_id,

    label: skill.label,

    normalizedLabel:
      skill.normalized_label,

    category,

    categoryLabel:
      getSkillCategoryLabel(category),

    sourceSkillType:
      skill.skill_type,

    sourceCategory,

    reuseLevel:
      skill.reuse_level,

    method,

    confidence,

    groups: [],

    reasons,
  };
}

export function calculateSkillEvidenceWeight(
  evidence: AggregatedSkillEvidence,
  level: SkillCareerLevel
): number {
  validateCareerLevel(level);

  if (!evidence.hasPositiveEvidence) {
    return 0;
  }

  const weights =
    CONFIG.evidenceWeights[level];

  const contexts = Object.keys(
    weights
  ) as EvidenceContext[];

  let strongestWeight = 0;

  for (const context of contexts) {
    if (
      evidence.contexts[context] > 0
    ) {
      strongestWeight = Math.max(
        strongestWeight,
        weights[context]
      );
    }
  }

  if (evidence.conflictingEvidence) {
    strongestWeight *=
      CONFIG.conflictingEvidenceFactor;
  }

  return Math.round(
    strongestWeight * 100
  ) / 100;
}

export function classifySkillEvidence(
  evidence: AggregatedSkillEvidence,
  level: SkillCareerLevel
): ClassifiedSkillEvidence {
  validateCareerLevel(level);

  return {
    skill: {
      ...evidence.skill,

      metadata: {
        ...evidence.skill.metadata,
      },
    },

    classification:
      classifySkill(evidence.skill),

    occurrenceCount:
      evidence.occurrenceCount,

    contexts: {
      ...evidence.contexts,
    },

    sections: [
      ...evidence.sections,
    ],

    strongestContext:
      evidence.strongestContext,

    hasPositiveEvidence:
      evidence.hasPositiveEvidence,

    hasDemonstratedEvidence:
      evidence.hasDemonstratedEvidence,

    hasNegatedEvidence:
      evidence.hasNegatedEvidence,

    conflictingEvidence:
      evidence.conflictingEvidence,

    evidenceWeight:
      calculateSkillEvidenceWeight(
        evidence,
        level
      ),
  };
}

export function summarizeSkillCategories(
  skills: ClassifiedSkillEvidence[]
): SkillCategorySummary[] {
  const categories = new Map<
    SkillCategory,
    SkillCategorySummary
  >();

  const seen = new Set<string>();

  for (const item of skills) {
    const key = JSON.stringify([
      item.skill.source_id,
      item.skill.id,
    ]);

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);

    const category =
      item.classification.category;

    let summary =
      categories.get(category);

    if (!summary) {
      summary = {
        category,

        label:
          getSkillCategoryLabel(
            category
          ),

        skillCount: 0,

        positiveSkillCount: 0,

        demonstratedSkillCount: 0,

        conflictingSkillCount: 0,

        skills: [],
      };

      categories.set(
        category,
        summary
      );
    }

    summary.skills.push(item);

    summary.skillCount++;

    if (item.hasPositiveEvidence) {
      summary.positiveSkillCount++;
    }

    if (
      item.hasDemonstratedEvidence
    ) {
      summary.demonstratedSkillCount++;
    }

    if (item.conflictingEvidence) {
      summary.conflictingSkillCount++;
    }
  }

  for (const summary of categories.values()) {
    summary.skills.sort(
      (a, b) =>
        b.evidenceWeight -
          a.evidenceWeight ||

        compareText(
          a.skill.normalized_label,
          b.skill.normalized_label
        ) ||

        compareText(
          a.skill.id,
          b.skill.id
        )
    );
  }

  return Array.from(
    categories.values()
  ).sort(
    (a, b) =>
      Number(
        a.category === "unclassified"
      ) -

      Number(
        b.category === "unclassified"
      ) ||

      b.skillCount - a.skillCount ||

      compareText(
        a.category,
        b.category
      )
  );
}

export function classifyDocumentSkills(
  document: DocumentAnalysisResult,
  level: SkillCareerLevel
): SkillClassificationResult {
  validateCareerLevel(level);

  const warnings =
    document.warnings.map(
      (warning) =>
        warning.code +
        ": " +
        warning.message
    );

  const unique =
    new Map<
      string,
      AggregatedSkillEvidence
    >();

  for (const evidence of document.skills) {
    const key = JSON.stringify([
      evidence.skill.source_id,
      evidence.skill.id,
    ]);

    const previous =
      unique.get(key);

    if (!previous) {
      unique.set(
        key,
        evidence
      );

      continue;
    }

    const previousWeight =
      calculateSkillEvidenceWeight(
        previous,
        level
      );

    const currentWeight =
      calculateSkillEvidenceWeight(
        evidence,
        level
      );

    if (
      currentWeight > previousWeight
    ) {
      unique.set(
        key,
        evidence
      );
    }
  }

  if (
    unique.size <
    document.skills.length
  ) {
    warnings.push(
      "Duplicate skill records were excluded."
    );
  }

  const ordered = Array.from(
    unique.values()
  ).sort(
    (a, b) =>
      calculateSkillEvidenceWeight(
        b,
        level
      ) -

      calculateSkillEvidenceWeight(
        a,
        level
      ) ||

      compareText(
        a.skill.source_id,
        b.skill.source_id
      ) ||

      compareText(
        a.skill.id,
        b.skill.id
      )
  );

  const limitReached =
    ordered.length >
    CONFIG.limits.maximumSkills;

  const truncated =
    limitReached ||
    document.coverage.truncated;

  const partial =
    truncated ||
    document.coverage.status ===
      "partial";

  const skills = ordered.slice(
    0,
    CONFIG.limits.maximumSkills
  ).map(
    (evidence) =>
      classifySkillEvidence(
        evidence,
        level
      )
  );

  const classifiedSkillCount =
    skills.filter(
      (item) =>
        item.classification.category !==
        "unclassified"
    ).length;

  if (partial) {
    warnings.push(
      "Skill classification input coverage is incomplete."
    );
  }

  if (limitReached) {
    warnings.push(
      "Maximum skill classification limit reached."
    );
  }

  if (skills.length === 0) {
    warnings.push(
      "No recognized skill records were available."
    );
  }

  return {
    version: CONFIG.version,

    careerLevel: level,

    skills,

    categories:
      summarizeSkillCategories(
        skills
      ),

    coverage: {
      status:
        partial
          ? "partial"
          : skills.length === 0
            ? "empty"
            : "complete",

      inputSkillCount:
        document.skills.length,

      processedSkillCount:
        skills.length,

      classifiedSkillCount,

      unclassifiedSkillCount:
        skills.length -
        classifiedSkillCount,

      positiveSkillCount:
        skills.filter(
          (item) =>
            item.hasPositiveEvidence
        ).length,

      demonstratedSkillCount:
        skills.filter(
          (item) =>
            item.hasDemonstratedEvidence
        ).length,

      conflictingSkillCount:
        skills.filter(
          (item) =>
            item.conflictingEvidence
        ).length,

      truncated,
    },

    warnings: Array.from(
      new Set(warnings)
    ),
  };
}