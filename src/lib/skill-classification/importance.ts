import type {
  OccupationalSkill,
  OccupationalRating,
  SkillRelationType,
} from "@/lib/knowledge";

export type ImportanceLevel =
  | "essential"
  | "high"
  | "medium"
  | "low"
  | "supplementary"
  | "relevant"
  | "unverified";

export interface SkillImportance {
  skillId: string;
  sourceId: string;
  relationType: SkillRelationType;

  level: ImportanceLevel;

  normalizedImportance: number | null;

  method:
    | "esco-relationship"
    | "onet-rating"
    | "onet-software"
    | "unverified";

  reasons: string[];
}

export function normalizeImportanceRating(
  value: number | null,
  minimum: number | null,
  maximum: number | null
): number | null {
  if (
    value === null ||
    minimum === null ||
    maximum === null
  ) {
    return null;
  }

  if (
    !Number.isFinite(value) ||
    !Number.isFinite(minimum) ||
    !Number.isFinite(maximum) ||
    maximum <= minimum ||
    value < minimum ||
    value > maximum
  ) {
    return null;
  }

  return Math.round(
    ((value - minimum) /
      (maximum - minimum)) * 100
  );
}

export function getImportanceLevel(
  importance: number
): ImportanceLevel {
  if (
    !Number.isFinite(importance) ||
    importance < 0 ||
    importance > 100
  ) {
    return "unverified";
  }

  if (importance >= 75) {
    return "high";
  }

  if (importance >= 50) {
    return "medium";
  }

  return "low";
}

export function calculateSkillImportance(
  skill: OccupationalSkill,
  ratings: OccupationalRating[],
  occupationId: string
): SkillImportance {
  const result: SkillImportance = {
    skillId: skill.id,

    sourceId: skill.source_id,

    relationType:
      skill.relation_type,

    level: "unverified",

    normalizedImportance: null,

    method: "unverified",

    reasons: [],
  };

  if (
    skill.source_id !==
    skill.relation_source_id
  ) {
    result.reasons.push(
      "Cross-source relationship is not verified."
    );

    return result;
  }

  if (
    skill.source_id ===
    "esco-1.2.1"
  ) {
    if (
      skill.relation_type ===
      "essential"
    ) {
      return {
        ...result,

        level: "essential",

        method:
          "esco-relationship",

        reasons: [
          "ESCO essential occupational skill.",
        ],
      };
    }

    if (
      skill.relation_type ===
      "optional"
    ) {
      return {
        ...result,

        level: "supplementary",

        method:
          "esco-relationship",

        reasons: [
          "ESCO optional occupational skill.",
        ],
      };
    }
  }

  if (
    skill.source_id ===
    "onet-31.0"
  ) {
    if (
      skill.relation_type ===
      "software"
    ) {
      return {
        ...result,

        level: "relevant",

        method: "onet-software",

        reasons: [
          "O*NET occupational software relationship.",
        ],
      };
    }

    if (
      skill.relation_type ===
        "competency" ||
      skill.relation_type ===
        "knowledge"
    ) {
      const values: number[] = [];

      for (const rating of ratings) {
        if (
          rating.skill_id !== skill.id ||
          rating.source_id !== skill.source_id ||
          rating.occupation_id !== occupationId ||
          rating.scale_id !== "IM" ||
          rating.suppressed ||
          rating.not_relevant
        ) {
          continue;
        }

        const expectedDomain =
          skill.skill_type;

        if (
          rating.domain !==
          expectedDomain
        ) {
          continue;
        }

        const normalized =
          normalizeImportanceRating(
            rating.data_value,
            rating.scale_min,
            rating.scale_max
          );

        if (normalized !== null) {
          values.push(normalized);
        }
      }

      const uniqueValues =
        Array.from(new Set(values));

      if (uniqueValues.length === 1) {
        const importance =
          uniqueValues[0];

        return {
          ...result,

          level:
            getImportanceLevel(
              importance
            ),

          normalizedImportance:
            importance,

          method: "onet-rating",

          reasons: [
            "Normalized O*NET importance rating.",
          ],
        };
      }

      if (uniqueValues.length > 1) {
        result.reasons.push(
          "Conflicting occupational importance ratings."
        );

        return result;
      }
    }
  }

  result.reasons.push(
    "No verified importance value is available."
  );

  return result;
}