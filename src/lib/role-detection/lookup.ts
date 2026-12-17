import { knowledgeDb } from "@/lib/db";

import {
  ROLE_DETECTION_CONFIG,
} from "@/config/role-detection";

import {
  prepareLookupTerms,
  resolveLookupLimit,
} from "@/lib/knowledge";

import type {
  OccupationMatch,
  LookupOptions,
} from "@/lib/knowledge";

import type {
  BatchOccupationMatch,
} from "./types";

type BatchRow = OccupationMatch & {
  normalized_term: string;
};

export async function findOccupationsBatch(
  values: string[],
  options: LookupOptions = {}
): Promise<BatchOccupationMatch[]> {
  const terms = prepareLookupTerms(values);

  if (terms.length === 0) {
    return [];
  }

  const limit = resolveLookupLimit(
    options.limit ??
      ROLE_DETECTION_CONFIG.limits
        .maximumMatchesPerTerm
  );

  const sourceId =
    options.sourceId ?? null;

  const sql = knowledgeDb();

  const rows = await sql<BatchRow[]>`
    WITH candidates AS (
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

        a.normalized_alias
          AS normalized_term,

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

      WHERE a.normalized_alias =
        ANY(
          ${terms}::text[]
        )

        AND o.status IN (
          'active',
          'released'
        )

        AND (
          ${sourceId}::text IS NULL
          OR o.source_id = ${sourceId}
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
            normalized_title,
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
      title,
      normalized_title,
      description,
      classification_code,
      isco_group,
      status,
      metadata,
      normalized_term,
      matched_alias,
      match_type,
      match_priority

    FROM ranked

    WHERE result_rank <= ${limit + 1}

    ORDER BY
      normalized_term,
      result_rank
  `;

  const grouped =
    new Map<string, OccupationMatch[]>();

  for (const row of rows) {
    const {
      normalized_term,
      ...occupation
    } = row;

    const matches =
      grouped.get(normalized_term) ?? [];

    matches.push(occupation);

    grouped.set(
      normalized_term,
      matches
    );
  }

  return terms.map((normalizedTerm) => {
    const matches =
      grouped.get(normalizedTerm) ?? [];

    return {
      normalizedTerm,
      matches: matches.slice(0, limit),
      truncated: matches.length > limit,
    };
  });
}