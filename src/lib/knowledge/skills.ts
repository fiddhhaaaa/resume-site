import { knowledgeDb } from "@/lib/db";

import {
  KNOWLEDGE_CONFIG,
} from "@/config/knowledge";

import {
  prepareLookupTerm,
  prepareLookupTerms,
  resolveLookupLimit,
} from "./normalize";

import type {
  BatchSkillMatch,
  LookupOptions,
  OccupationalSkill,
  SkillMatch,
  SkillRecord,
} from "./types";

export async function findSkills(
  label: string,
  options: LookupOptions = {}
): Promise<SkillMatch[]> {
  const term = prepareLookupTerm(label);

  if (!term) {
    return [];
  }

  const result = await findSkillsBatch(
    [term],
    options
  );

  return result[0]?.matches ?? [];
}

export async function findSkillsBatch(
  values: readonly string[],
  options: LookupOptions = {}
): Promise<BatchSkillMatch[]> {
  const terms = prepareLookupTerms(values);

  if (terms.length === 0) {
    return [];
  }

  const limit = resolveLookupLimit(
    options.limit
  );

  const sourceId = options.sourceId ?? null;

  const sql = knowledgeDb();

  type BatchRow = SkillMatch & {
    normalized_term: string;
  };

  const rows = await sql<BatchRow[]>`
    WITH candidates AS (
      SELECT
        s.*,

        a.normalized_alias
          AS normalized_term,

        a.alias AS matched_alias,
        a.alias_type AS match_type,

        CASE a.alias_type
          WHEN 'preferred' THEN 100
          WHEN 'alternative' THEN 90
          WHEN 'abbreviation' THEN 80
          WHEN 'regional' THEN 70
          WHEN 'hidden' THEN 50
          ELSE 0
        END AS match_priority

      FROM knowledge.skill_aliases a

      JOIN knowledge.skills s
        ON s.id = a.skill_id

      WHERE a.normalized_alias =
        ANY(${terms}::text[])

        AND s.status IN (
          'active',
          'released'
        )

        AND (
          ${sourceId}::text IS NULL
          OR s.source_id = ${sourceId}
        )
    ),

    deduplicated AS (
      SELECT
        candidates.*,

        ROW_NUMBER() OVER (
          PARTITION BY
            normalized_term,
            id

          ORDER BY
            match_priority DESC,
            matched_alias,
            match_type
        ) AS duplicate_rank

      FROM candidates
    ),

    ranked AS (
      SELECT
        deduplicated.*,

        ROW_NUMBER() OVER (
          PARTITION BY normalized_term

          ORDER BY
            match_priority DESC,
            normalized_label,
            source_id,
            id
        ) AS result_rank

      FROM deduplicated

      WHERE duplicate_rank = 1
    )

    SELECT
      id,
      source_id,
      external_id,
      label,
      normalized_label,
      skill_type,
      reuse_level,
      description,
      status,
      metadata,
      normalized_term,
      matched_alias,
      match_type,
      match_priority

    FROM ranked

    WHERE result_rank <= ${limit}

    ORDER BY
      normalized_term,
      result_rank
  `;

  const grouped = new Map<
    string,
    SkillMatch[]
  >();

  for (const row of rows) {
    const {
      normalized_term,
      ...match
    } = row;

    const existing =
      grouped.get(normalized_term) ?? [];

    existing.push(match);

    grouped.set(
      normalized_term,
      existing
    );
  }

  return terms.map((term) => ({
    normalizedTerm: term,
    matches: grouped.get(term) ?? [],
  }));
}

export async function getSkill(
  skillId: string
): Promise<SkillRecord | null> {
  if (!skillId.trim()) {
    return null;
  }

  const sql = knowledgeDb();

  const rows = await sql<SkillRecord[]>`
    SELECT
      id,
      source_id,
      external_id,
      label,
      normalized_label,
      skill_type,
      reuse_level,
      description,
      status,
      metadata

    FROM knowledge.skills

    WHERE id = ${skillId}

    LIMIT 1
  `;

  return rows[0] ?? null;
}

export async function getOccupationSkills(
  occupationId: string
): Promise<OccupationalSkill[]> {
  const sql = knowledgeDb();

  const limit =
    KNOWLEDGE_CONFIG.lookup
      .maximumProfileRecords + 1;

  return sql<OccupationalSkill[]>`
    SELECT
      s.id,
      s.source_id,
      s.external_id,
      s.label,
      s.normalized_label,
      s.skill_type,
      s.reuse_level,
      s.description,
      s.status,
      s.metadata,

      r.relation_type,

      r.source_id
        AS relation_source_id,

      r.metadata
        AS relation_metadata

    FROM knowledge.occupation_skills r

    JOIN knowledge.skills s
      ON s.id = r.skill_id

    WHERE r.occupation_id = ${occupationId}

      AND s.status IN (
        'active',
        'released'
      )

    ORDER BY
      CASE r.relation_type
        WHEN 'essential' THEN 0
        WHEN 'software' THEN 1
        WHEN 'competency' THEN 2
        WHEN 'knowledge' THEN 3
        WHEN 'optional' THEN 4
        WHEN 'regional' THEN 5
        ELSE 6
      END,

      s.normalized_label,
      s.id,
      r.source_id

    LIMIT ${limit}
  `;
}
