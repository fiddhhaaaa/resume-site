import { knowledgeDb } from "@/lib/db";

import {
  KNOWLEDGE_CONFIG,
} from "@/config/knowledge";

import {
  prepareLookupTerm,
  resolveLookupLimit,
} from "./normalize";

import type {
  LookupOptions,
  OccupationMatch,
  OccupationRecord,
  OccupationProfile,
  OccupationalTask,
  OccupationalRating,
} from "./types";

import {
  getOccupationSkills,
} from "./skills";

export async function findOccupations(
  title: string,
  options: LookupOptions = {}
): Promise<OccupationMatch[]> {
  const term = prepareLookupTerm(title);

  if (!term) {
    return [];
  }

  const limit = resolveLookupLimit(
    options.limit
  );

  const sourceId = options.sourceId ?? null;
  const sql = knowledgeDb();

  return sql<OccupationMatch[]>`
    WITH candidates AS (
      SELECT
        o.*,
        a.alias AS matched_alias,
        a.alias_type AS match_type,

        CASE a.alias_type
          WHEN 'preferred' THEN 100
          WHEN 'alternative' THEN 90
          WHEN 'short' THEN 80
          WHEN 'reported' THEN 70
          WHEN 'regional' THEN 60
          WHEN 'hidden' THEN 50
          ELSE 0
        END AS match_priority

      FROM knowledge.occupation_aliases a

      JOIN knowledge.occupations o
        ON o.id = a.occupation_id

      WHERE a.normalized_alias = ${term}

        AND o.status IN (
          'active',
          'released'
        )

        AND (
          ${sourceId}::text IS NULL
          OR o.source_id = ${sourceId}
        )
    ),

    ranked AS (
      SELECT
        candidates.*,

        ROW_NUMBER() OVER (
          PARTITION BY id

          ORDER BY
            match_priority DESC,
            matched_alias,
            match_type
        ) AS match_rank

      FROM candidates
    )

    SELECT
      id,
      source_id,
      external_id,
      title,
      normalized_title,
      description,
      classification_code,
      isco_group,
      status,
      metadata,
      matched_alias,
      match_type,
      match_priority

    FROM ranked

    WHERE match_rank = 1

    ORDER BY
      match_priority DESC,
      normalized_title,
      source_id,
      id

    LIMIT ${limit}
  `;
}

export async function getOccupation(
  occupationId: string
): Promise<OccupationRecord | null> {
  if (!occupationId.trim()) {
    return null;
  }

  const sql = knowledgeDb();

  const rows = await sql<OccupationRecord[]>`
    SELECT
      id,
      source_id,
      external_id,
      title,
      normalized_title,
      description,
      classification_code,
      isco_group,
      status,
      metadata

    FROM knowledge.occupations

    WHERE id = ${occupationId}

    LIMIT 1
  `;

  return rows[0] ?? null;
}

export async function getOccupationTasks(
  occupationId: string
): Promise<OccupationalTask[]> {
  const sql = knowledgeDb();

  const limit =
    KNOWLEDGE_CONFIG.lookup
      .maximumProfileRecords + 1;

  return sql<OccupationalTask[]>`
    SELECT
      id,
      occupation_id,
      source_id,
      external_id,
      task_text,
      task_type,
      metadata

    FROM knowledge.tasks

    WHERE occupation_id = ${occupationId}

    ORDER BY
      CASE
        WHEN LOWER(task_type) = 'core'
          THEN 0
        ELSE 1
      END,
      external_id,
      id

    LIMIT ${limit}
  `;
}

export async function getOccupationRatings(
  occupationId: string
): Promise<OccupationalRating[]> {
  const sql = knowledgeDb();

  const limit =
    KNOWLEDGE_CONFIG.lookup
      .maximumProfileRecords + 1;

  return sql<OccupationalRating[]>`
    SELECT
      id,
      occupation_id,
      source_id,
      skill_id,
      domain,
      element_id,
      element_name,
      scale_id,
      scale_name,
      category,
      data_value::double precision
        AS data_value,
      scale_min::double precision
        AS scale_min,
      scale_max::double precision
        AS scale_max,
      sample_size,
      suppressed,
      not_relevant,
      metadata

    FROM knowledge.ratings

    WHERE occupation_id = ${occupationId}

      AND suppressed = FALSE
      AND not_relevant = FALSE
      AND data_value IS NOT NULL

    ORDER BY
      domain,
      element_id,
      scale_id,
      category,
      id

    LIMIT ${limit}
  `;
}

export async function getOccupationProfile(
  occupationId: string
): Promise<OccupationProfile | null> {
  const occupation = await getOccupation(
    occupationId
  );

  if (!occupation) {
    return null;
  }

  const [skills, tasks, ratings] =
    await Promise.all([
      getOccupationSkills(occupationId),
      getOccupationTasks(occupationId),
      getOccupationRatings(occupationId),
    ]);

  const limit =
    KNOWLEDGE_CONFIG.lookup
      .maximumProfileRecords;

  return {
    occupation,

    skills: skills.slice(0, limit),
    tasks: tasks.slice(0, limit),
    ratings: ratings.slice(0, limit),

    truncated: {
      skills: skills.length > limit,
      tasks: tasks.length > limit,
      ratings: ratings.length > limit,
    },
  };
}
