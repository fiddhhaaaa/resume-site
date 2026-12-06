import {
  SKILL_CLASSIFICATION_CONFIG,
} from "@/config/skill-classification";

import type {
  DocumentAnalysisResult,
} from "@/lib/nlp";

import {
  classifyDocumentSkills,
  summarizeSkillCategories,
} from "./classify";

import {
  createHierarchyBatches,
  getSkillHierarchyBatch,
} from "./hierarchy";

import type {
  SkillHierarchyLookup,
  SkillHierarchyResult,
} from "./hierarchy";

import {
  classifySkillWithHierarchy,
} from "./taxonomy";

import type {
  SkillCareerLevel,
  SkillClassificationResult,
} from "./types";

const CONFIG =
  SKILL_CLASSIFICATION_CONFIG;

export interface EnrichedSkillClassificationResult
  extends SkillClassificationResult {
  hierarchy: {
    requestedSkills: number;
    returnedSkills: number;
    skillsWithGroups: number;
    hierarchyClassifiedSkills: number;
    truncatedSkills: number;
    missingSkills: number;
    lookupBatches: number;
  };
}

export async function classifyDocumentSkillsWithHierarchy(
  document: DocumentAnalysisResult,
  level: SkillCareerLevel,
  lookup: SkillHierarchyLookup =
    getSkillHierarchyBatch
): Promise<EnrichedSkillClassificationResult> {
  const base =
    classifyDocumentSkills(
      document,
      level
    );

  const warnings = [
    ...base.warnings,
  ];

  const ids = Array.from(
    new Set(
      base.skills.filter(
        (item) =>
          item.skill.source_id ===
          CONFIG.sources.esco
      ).map(
        (item) =>
          item.skill.id
      )
    )
  );

  const batches =
    createHierarchyBatches(ids);

  const hierarchy =
    new Map<
      string,
      SkillHierarchyResult
    >();

  let invalidResponse = false;

  for (const batch of batches) {
    const allowed =
      new Set(batch);

    const results =
      await lookup(batch);

    for (const result of results) {
      if (
        !allowed.has(
          result.skillId
        )
      ) {
        continue;
      }

      if (
        hierarchy.has(
          result.skillId
        )
      ) {
        invalidResponse = true;

        continue;
      }

      hierarchy.set(
        result.skillId,
        result
      );
    }
  }

  let skillsWithGroups = 0;

  let truncatedSkills = 0;

  let missingSkills = 0;

  let hierarchyClassifiedSkills = 0;

  const skills = base.skills.map(
    (item) => {
      if (
        item.skill.source_id !==
        CONFIG.sources.esco
      ) {
        return item;
      }

      const result =
        hierarchy.get(
          item.skill.id
        );

      if (!result) {
        missingSkills++;

        return item;
      }

      const truncated =
        result.truncated ||
        result.groups.length >
          CONFIG.limits.maximumGroupsPerSkill;

      if (truncated) {
        truncatedSkills++;
      }

      const classification =
        classifySkillWithHierarchy(
          item.skill,
          result.groups,
          truncated || invalidResponse
        );

      if (
        classification.groups.length > 0
      ) {
        skillsWithGroups++;
      }

      if (
        classification.method ===
        "source-hierarchy"
      ) {
        hierarchyClassifiedSkills++;
      }

      return {
        ...item,
        classification,
      };
    }
  );

  const classifiedSkillCount =
    skills.filter(
      (item) =>
        item.classification.category !==
        "unclassified"
    ).length;

  const truncated =
    base.coverage.truncated ||
    truncatedSkills > 0;

  const partial =
    base.coverage.status === "partial" ||
    truncated ||
    missingSkills > 0 ||
    invalidResponse;

  if (missingSkills > 0) {
    warnings.push(
      "Hierarchy lookup returned incomplete skill coverage."
    );
  }

  if (truncatedSkills > 0) {
    warnings.push(
      "One or more skill hierarchies exceeded processing limits."
    );
  }

  if (invalidResponse) {
    warnings.push(
      "Duplicate hierarchy responses were detected."
    );
  }

  return {
    ...base,

    skills,

    categories:
      summarizeSkillCategories(
        skills
      ),

    coverage: {
      ...base.coverage,

      status:
        partial
          ? "partial"
          : skills.length === 0
            ? "empty"
            : "complete",

      classifiedSkillCount,

      unclassifiedSkillCount:
        skills.length -
        classifiedSkillCount,

      truncated,
    },

    hierarchy: {
      requestedSkills:
        ids.length,

      returnedSkills:
        hierarchy.size,

      skillsWithGroups,

      hierarchyClassifiedSkills,

      truncatedSkills,

      missingSkills,

      lookupBatches:
        batches.length,
    },

    warnings:
      Array.from(
        new Set(warnings)
      ),
  };
}