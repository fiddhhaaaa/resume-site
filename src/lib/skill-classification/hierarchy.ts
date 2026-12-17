import { knowledgeDb } from "@/lib/db";

import {
  SKILL_CLASSIFICATION_CONFIG,
} from "@/config/skill-classification";

import type { SkillGroup } from "./types";

const CONFIG = SKILL_CLASSIFICATION_CONFIG;

export interface SkillHierarchyResult {
  skillId: string;
  groups: SkillGroup[];
  truncated: boolean;
}

export type SkillHierarchyLookup = (
  skillIds: string[]
) => Promise<SkillHierarchyResult[]>;

interface HierarchyRow {
  skill_id: string;
  group_id: string | null;
  source_id: string | null;
  external_id: string | null;
  label: string | null;
  code: string | null;
  depth: number | null;
  depth_limited: boolean;
}

export function createHierarchyBatches(
  skillIds: string[]
): string[][] {
  const ids = Array.from(
    new Set(
      skillIds.filter(
        (id) => id.trim().length > 0
      )
    )
  ).sort();

  const batches: string[][] = [];

  const size =
    CONFIG.limits.maximumLookupBatch;

  for (
    let index = 0;
    index < ids.length;
    index += size
  ) {
    batches.push(
      ids.slice(index, index + size)
    );
  }

  return batches;
}

export async function getSkillHierarchyBatch(
  skillIds: string[]
): Promise<SkillHierarchyResult[]> {
  if (
    skillIds.length >
    CONFIG.limits.maximumLookupBatch
  ) {
    throw new Error(
      "Maximum hierarchy lookup batch exceeded."
    );
  }

  const ids = Array.from(
    new Set(
      skillIds.filter(
        (id) => id.trim().length > 0
      )
    )
  );

  if (ids.length === 0) {
    return [];
  }

  const sql = knowledgeDb();

  const maxDepth =
    CONFIG.limits.maximumHierarchyDepth;

  const maxGroups =
    CONFIG.limits.maximumGroupsPerSkill;

  const rows = await sql<HierarchyRow[]>`
    WITH RECURSIVE

    roots AS (
      SELECT id, source_id

      FROM knowledge.skills

      WHERE id = ANY(${ids}::text[])

        AND source_id = ${CONFIG.sources.esco}
    ),

    walk (
      skill_id,
      source_id,
      node_id,
      node_type,
      depth
    ) AS (
      SELECT
        id,
        source_id,
        id,
        'skill'::text,
        0

      FROM roots

      UNION

      SELECT
        w.skill_id,
        w.source_id,
        h.parent_id,
        h.parent_type,
        w.depth + 1

      FROM walk w

      JOIN knowledge.hierarchy h
        ON h.child_id = w.node_id
        AND h.child_type = w.node_type
        AND h.source_id = w.source_id

      WHERE w.depth < ${maxDepth}

        AND h.relation_type = 'broader'

        AND h.parent_type IN (
          'skill',
          'group'
        )
    ),

    depth_limits AS (
      SELECT DISTINCT
        w.skill_id

      FROM walk w

      JOIN knowledge.hierarchy h
        ON h.child_id = w.node_id
        AND h.child_type = w.node_type
        AND h.source_id = w.source_id

      WHERE w.depth = ${maxDepth}

        AND h.relation_type = 'broader'

        AND h.parent_type IN (
          'skill',
          'group'
        )
    ),

    grouped AS (
      SELECT
        w.skill_id,
        g.id AS group_id,
        g.source_id,
        g.external_id,
        g.label,
        g.code,
        MIN(w.depth)::integer AS depth

      FROM walk w

      JOIN knowledge.groups g
        ON g.id = w.node_id
        AND g.source_id = w.source_id

      WHERE w.node_type = 'group'

        AND g.group_type = 'skill'

      GROUP BY
        w.skill_id,
        g.id,
        g.source_id,
        g.external_id,
        g.label,
        g.code
    ),

    ranked AS (
      SELECT
        grouped.*,

        ROW_NUMBER() OVER (
          PARTITION BY skill_id

          ORDER BY
            depth,
            code NULLS LAST,
            group_id
        ) AS group_rank

      FROM grouped
    )

    SELECT
      r.id AS skill_id,
      g.group_id,
      g.source_id,
      g.external_id,
      g.label,
      g.code,
      g.depth,

      (
        d.skill_id IS NOT NULL
      ) AS depth_limited

    FROM roots r

    LEFT JOIN ranked g
      ON g.skill_id = r.id
      AND g.group_rank <= ${maxGroups + 1}

    LEFT JOIN depth_limits d
      ON d.skill_id = r.id

    ORDER BY
      r.id,
      g.depth NULLS LAST,
      g.code NULLS LAST,
      g.group_id
  `;

  const results = new Map<
    string,
    SkillHierarchyResult
  >();

  for (const id of ids) {
    results.set(id, {
      skillId: id,
      groups: [],
      truncated: false,
    });
  }

  for (const row of rows) {
    const result =
      results.get(row.skill_id);

    if (!result) {
      continue;
    }

    if (row.depth_limited) {
      result.truncated = true;
    }

    if (
      row.group_id === null ||
      row.source_id === null ||
      row.external_id === null ||
      row.label === null ||
      row.depth === null
    ) {
      continue;
    }

    if (
      result.groups.length >=
      maxGroups
    ) {
      result.truncated = true;

      continue;
    }

    result.groups.push({
      id: row.group_id,

      sourceId: row.source_id,

      externalId: row.external_id,

      label: row.label,

      code: row.code,

      depth: row.depth,
    });
  }

  return ids.map(
    (id) => results.get(id)!
  );
}