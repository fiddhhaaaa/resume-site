import { db } from "@/lib/db";

import type {
  OccupationRecord,
  SkillRelationType,
} from "@/lib/knowledge";

export interface RoleSkillRelation {
  occupation: OccupationRecord;
  skillId: string;
  relationType: SkillRelationType;
  occupationFrequency: number;
  sourceOccupationCount: number;
}

export interface RoleSkillLookupResult {
  relations: RoleSkillRelation[];
  truncated: boolean;
}

export type RoleSkillLookup = (
  skillIds: string[]
) => Promise<RoleSkillLookupResult>;

const MAXIMUM_SKILLS = 200;

const MAXIMUM_RELATIONS = 50000;

interface RelationRow
  extends OccupationRecord {
  skill_id: string;
  relation_type: SkillRelationType;
  occupation_frequency: number;
  source_occupation_count: number;
}

export async function findOccupationsBySkills(
  skillIds: string[]
): Promise<RoleSkillLookupResult> {
  const ids = Array.from(
    new Set(
      skillIds.filter(
        (id) => id.trim().length > 0
      )
    )
  );

  if (ids.length > MAXIMUM_SKILLS) {
    throw new Error(
      "Role skill lookup limit exceeded."
    );
  }

  if (ids.length === 0) {
    return {
      relations: [],
      truncated: false,
    };
  }

  const sql = db();

  const rows = await sql<RelationRow[]>`
    WITH source_counts AS (
      SELECT
        source_id,
        COUNT(*)::int
          AS source_occupation_count

      FROM knowledge.occupations

      WHERE status IN (
        'active',
        'released'
      )

      GROUP BY source_id
    ),

    skill_counts AS (
      SELECT
        r.skill_id,

        COUNT(
          DISTINCT r.occupation_id
        )::int AS occupation_frequency

      FROM knowledge.occupation_skills r

      JOIN knowledge.occupations o
        ON o.id = r.occupation_id

      WHERE r.skill_id =
        ANY(
          ${ids}::text[]
        )

        AND o.status IN (
          'active',
          'released'
        )

        AND r.source_id = o.source_id

      GROUP BY r.skill_id
    )

    SELECT
      o.id,
      o.source_id,
      o.external_id,
      o.title,
      o.normalized_title,
      o.description,
      o.classification_code,
      o.isco_group,
      o.status,
      o.metadata,

      r.skill_id,
      r.relation_type,

      sc.occupation_frequency,

      oc.source_occupation_count

    FROM knowledge.occupation_skills r

    JOIN knowledge.occupations o
      ON o.id = r.occupation_id

    JOIN knowledge.skills s
      ON s.id = r.skill_id

    JOIN skill_counts sc
      ON sc.skill_id = r.skill_id

    JOIN source_counts oc
      ON oc.source_id = o.source_id

    WHERE r.skill_id =
      ANY(
        ${ids}::text[]
      )

      AND o.status IN (
        'active',
        'released'
      )

      AND s.status IN (
        'active',
        'released'
      )

      AND r.source_id = o.source_id

      AND s.source_id = o.source_id

    ORDER BY
      sc.occupation_frequency,
      o.id,
      r.skill_id,
      r.relation_type

    LIMIT ${MAXIMUM_RELATIONS + 1}
  `;

  const relations = rows.slice(
    0,
    MAXIMUM_RELATIONS
  ).map((row) => {
    const {
      skill_id,
      relation_type,
      occupation_frequency,
      source_occupation_count,
      ...occupation
    } = row;

    return {
      occupation,

      skillId: skill_id,

      relationType: relation_type,

      occupationFrequency:
        occupation_frequency,

      sourceOccupationCount:
        source_occupation_count,
    };
  });

  return {
    relations,

    truncated:
      rows.length > MAXIMUM_RELATIONS,
  };
}