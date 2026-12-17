import { knowledgeDb } from "@/lib/db";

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

interface CompactRelationRow {
  occupation_id: string;
  skill_id: string;
  relation_type: SkillRelationType;
  occupation_frequency: number;
  source_occupation_count: number;
}

interface LookupRow {
  occupations: OccupationRecord[];
  relations: CompactRelationRow[];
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

  const sql = knowledgeDb();

  const rows = await sql<LookupRow[]>`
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

    matching_relations AS MATERIALIZED (
      SELECT
        r.occupation_id,
        r.skill_id,
        r.source_id,
        r.relation_type

      FROM knowledge.occupation_skills r

      JOIN knowledge.occupations o
        ON o.id = r.occupation_id

      WHERE r.skill_id =
        ANY(${ids}::text[])

        AND o.status IN (
          'active',
          'released'
        )

        AND r.source_id = o.source_id
    ),

    skill_counts AS (
      SELECT
        skill_id,

        COUNT(
          DISTINCT occupation_id
        )::int AS occupation_frequency

      FROM matching_relations

      GROUP BY skill_id
    ),

    limited_relations AS MATERIALIZED (
      SELECT
        r.occupation_id,
        r.skill_id,
        r.relation_type,

        sc.occupation_frequency,

        oc.source_occupation_count

      FROM matching_relations r

      JOIN knowledge.skills s
        ON s.id = r.skill_id

      JOIN skill_counts sc
        ON sc.skill_id = r.skill_id

      JOIN source_counts oc
        ON oc.source_id = r.source_id

      WHERE s.status IN (
        'active',
        'released'
      )

        AND s.source_id = r.source_id

      ORDER BY
        sc.occupation_frequency,
        r.occupation_id,
        r.skill_id,
        r.relation_type

      LIMIT ${MAXIMUM_RELATIONS + 1}
    ),

    selected_occupations AS (
      SELECT DISTINCT
        occupation_id

      FROM limited_relations
    )

    SELECT
      COALESCE(
        (
          SELECT json_agg(
            json_build_object(
              'id', o.id,
              'source_id', o.source_id,
              'external_id', o.external_id,
              'title', o.title,
              'normalized_title',
                o.normalized_title,
              'description', o.description,
              'classification_code',
                o.classification_code,
              'isco_group', o.isco_group,
              'status', o.status,
              'metadata', o.metadata
            )

            ORDER BY o.id
          )

          FROM selected_occupations selected

          JOIN knowledge.occupations o
            ON o.id = selected.occupation_id
        ),
        '[]'::json
      ) AS occupations,

      COALESCE(
        (
          SELECT json_agg(
            r

            ORDER BY
              r.occupation_frequency,
              r.occupation_id,
              r.skill_id,
              r.relation_type
          )

          FROM limited_relations r
        ),
        '[]'::json
      ) AS relations
  `;

  const result = rows[0];

  if (
    !result ||
    !Array.isArray(result.occupations) ||
    !Array.isArray(result.relations)
  ) {
    throw new Error(
      "Invalid occupation skill lookup response."
    );
  }

  const occupations = new Map<
    string,
    OccupationRecord
  >();

  for (const occupation of result.occupations) {
    occupations.set(
      occupation.id,
      occupation
    );
  }

  const relations =
    result.relations.slice(
      0,
      MAXIMUM_RELATIONS
    ).map((row): RoleSkillRelation => {
      const occupation =
        occupations.get(
          row.occupation_id
        );

      if (!occupation) {
        throw new Error(
          "Missing occupation in skill lookup response."
        );
      }

      return {
        occupation: {
          id: occupation.id,

          source_id:
            occupation.source_id,

          external_id:
            occupation.external_id,

          title:
            occupation.title,

          normalized_title:
            occupation.normalized_title,

          description:
            occupation.description,

          classification_code:
            occupation.classification_code,

          isco_group:
            occupation.isco_group,

          status:
            occupation.status,

          metadata:
            occupation.metadata,
        },

        skillId:
          row.skill_id,

        relationType:
          row.relation_type,

        occupationFrequency:
          row.occupation_frequency,

        sourceOccupationCount:
          row.source_occupation_count,
      };
    });

  return {
    relations,

    truncated:
      result.relations.length >
      MAXIMUM_RELATIONS,
  };
}