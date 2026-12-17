import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { knowledgeDb } from "@/lib/db";

import {
  KNOWLEDGE_CONFIG,
  findOccupations,
  findSkills,
  findSkillsBatch,
  getOccupationProfile,
} from "@/lib/knowledge";

const KNOWLEDGE_HOSTS = [
  "ep-old-cherry-awbuaujs.c-12.us-east-1.aws.neon.tech",
  "ep-old-cherry-awbuaujs-pooler.c-12.us-east-1.aws.neon.tech",
];

const EXPECTED_COUNTS = {
  sources: 2,
  occupations: 4055,
  occupation_aliases: 101282,
  skills: 22915,
  skill_aliases: 110430,
  groups: 1259,
  occupation_skills: 219686,
  tasks: 18838,
  ratings: 236769,
  hierarchy: 24467,
  market_overrides: 0,
  occupation_mappings: 0,
} as const;

const DATABASE_EXPECTED_COUNTS = {
  ...EXPECTED_COUNTS,
  occupation_aliases: 101285,
  skill_aliases: 110434,
} as const;

const EXPECTED_TOTAL = 739710;

const ITERATIONS = 10;

type Manifest = {
  schemaVersion: number;
  sources: string[];
  inputHashes: Record<string, string>;
  tables: Record<
    string,
    {
      records: number;
      sha256: string;
    }
  >;
};

let passed = 0;
let failed = 0;

function verifyKnowledgeDatabase(): void {
  const value = process.env.KNOWLEDGE_DATABASE_URL;

  if (!value) {
    throw new Error(
      "KNOWLEDGE_DATABASE_URL is missing."
    );
  }

  const url = new URL(value);

  if (
    !KNOWLEDGE_HOSTS.includes(url.hostname) ||
    url.username !== "knowledge_app" ||
    url.pathname !== "/neondb"
  ) {
    throw new Error(
      "Unexpected knowledge database connection."
    );
  }
}

async function check(
  name: string,
  run: () => void | Promise<void>
): Promise<void> {
  try {
    await run();

    passed++;

    console.log(`PASS - ${name}`);
  } catch (error) {
    failed++;

    console.error(`FAIL - ${name}`);

    if (error instanceof Error) {
      console.error(error.message);
    }
  }
}

function percentile(
  values: number[],
  fraction: number
): number {
  const sorted = [...values].sort(
    (a, b) => a - b
  );

  const index = Math.max(
    0,
    Math.ceil(sorted.length * fraction) - 1
  );

  return sorted[index] ?? 0;
}

async function benchmark(
  name: string,
  run: () => Promise<unknown>
): Promise<void> {
  await run();

  const durations: number[] = [];

  for (
    let index = 0;
    index < ITERATIONS;
    index++
  ) {
    const start = performance.now();

    await run();

    durations.push(
      performance.now() - start
    );
  }

  const average =
    durations.reduce(
      (total, value) => total + value,
      0
    ) / durations.length;

  const p50 = percentile(
    durations,
    0.5
  );

  const p95 = percentile(
    durations,
    0.95
  );

  console.log(`\n${name}`);
  console.log(`  Runs: ${ITERATIONS}`);
  console.log(
    `  Average: ${average.toFixed(2)} ms`
  );
  console.log(
    `  P50: ${p50.toFixed(2)} ms`
  );
  console.log(
    `  P95: ${p95.toFixed(2)} ms`
  );
  console.log(
    `  Maximum: ${Math.max(
      ...durations
    ).toFixed(2)} ms`
  );
}

async function main(): Promise<void> {
  verifyKnowledgeDatabase();

  console.log(
    "\nPOSTING GLOBAL - FINAL KNOWLEDGE VALIDATION\n"
  );

  console.log(
    "PASS - Dedicated knowledge database safety check"
  );

  console.log(
    `Knowledge version: ${KNOWLEDGE_CONFIG.version}`
  );

  const sql = knowledgeDb();

  try {
    let total = 0;

    for (const [table, expected] of
      Object.entries(DATABASE_EXPECTED_COUNTS)) {
      await check(
        `knowledge.${table}: expected ${expected.toLocaleString()} records`,
        async () => {
          const rows = await sql<{
            count: number;
          }[]>`
            SELECT COUNT(*)::int AS count

            FROM
              ${sql("knowledge")}.${sql(table)}
          `;

          const count = rows[0].count;

          total += count;

          assert.equal(count, expected);
        }
      );
    }

    await check(
      "Total imported record count",
      () => {
        assert.equal(
          total,
          EXPECTED_TOTAL
        );
      }
    );

    await check(
      "All twelve tables have RLS enabled",
      async () => {
        const rows = await sql<{
          table_name: string;
          rls_enabled: boolean;
        }[]>`
          SELECT
            c.relname AS table_name,
            c.relrowsecurity AS rls_enabled

          FROM pg_catalog.pg_class c

          JOIN pg_catalog.pg_namespace n
            ON n.oid = c.relnamespace

          WHERE n.nspname = 'knowledge'
            AND c.relkind = 'r'
        `;

        assert.equal(rows.length, 12);

        const actual = rows
          .map((row) => row.table_name)
          .sort();

        const expected = Object.keys(
          EXPECTED_COUNTS
        ).sort();

        assert.deepEqual(
          Array.from(actual),
          expected
        );

        assert.ok(
          rows.every(
            (row) => row.rls_enabled
          )
        );
      }
    );

    await check(
      "No PUBLIC table privileges",
      async () => {
        const rows = await sql<{
          count: number;
        }[]>`
          SELECT COUNT(*)::int AS count

          FROM pg_catalog.pg_class c

          JOIN pg_catalog.pg_namespace n
            ON n.oid = c.relnamespace

          CROSS JOIN LATERAL
            aclexplode(
              COALESCE(
                c.relacl,
                acldefault(
                  'r',
                  c.relowner
                )
              )
            ) AS permissions

          WHERE n.nspname = 'knowledge'
            AND c.relkind = 'r'
            AND permissions.grantee = 0
        `;

        assert.equal(
          rows[0].count,
          0
        );
      }
    );

    await check(
      "No PUBLIC schema privileges",
      async () => {
        const rows = await sql<{
          count: number;
        }[]>`
          SELECT COUNT(*)::int AS count

          FROM pg_catalog.pg_namespace n

          CROSS JOIN LATERAL
            aclexplode(
              COALESCE(
                n.nspacl,
                acldefault(
                  'n',
                  n.nspowner
                )
              )
            ) AS permissions

          WHERE n.nspname = 'knowledge'
            AND permissions.grantee = 0
        `;

        assert.equal(
          rows[0].count,
          0
        );
      }
    );

    await check(
      "Occupation-skill source consistency",
      async () => {
        const rows = await sql<{
          count: number;
        }[]>`
          SELECT COUNT(*)::int AS count

          FROM knowledge.occupation_skills r

          JOIN knowledge.occupations o
            ON o.id = r.occupation_id

          JOIN knowledge.skills s
            ON s.id = r.skill_id

          WHERE r.source_id <> o.source_id
             OR r.source_id <> s.source_id
        `;

        assert.equal(
          rows[0].count,
          0
        );
      }
    );

    await check(
      "Occupational task source consistency",
      async () => {
        const rows = await sql<{
          count: number;
        }[]>`
          SELECT COUNT(*)::int AS count

          FROM knowledge.tasks t

          JOIN knowledge.occupations o
            ON o.id = t.occupation_id

          WHERE t.source_id <> o.source_id
        `;

        assert.equal(
          rows[0].count,
          0
        );
      }
    );

    await check(
      "Occupational rating source consistency",
      async () => {
        const rows = await sql<{
          count: number;
        }[]>`
          SELECT COUNT(*)::int AS count

          FROM knowledge.ratings r

          JOIN knowledge.occupations o
            ON o.id = r.occupation_id

          LEFT JOIN knowledge.skills s
            ON s.id = r.skill_id

          WHERE r.source_id <> o.source_id

             OR (
               r.skill_id IS NOT NULL

               AND r.source_id <>
                 s.source_id
             )
        `;

        assert.equal(
          rows[0].count,
          0
        );
      }
    );

    await check(
      "Hierarchy references and sources",
      async () => {
        const rows = await sql<{
          count: number;
        }[]>`
          WITH entities AS (
            SELECT
              id,
              source_id,
              'occupation' AS entity_type

            FROM knowledge.occupations

            UNION ALL

            SELECT
              id,
              source_id,
              'skill' AS entity_type

            FROM knowledge.skills

            UNION ALL

            SELECT
              id,
              source_id,
              'group' AS entity_type

            FROM knowledge.groups
          )

          SELECT COUNT(*)::int AS count

          FROM knowledge.hierarchy h

          LEFT JOIN entities child
            ON child.id = h.child_id

            AND child.entity_type =
              h.child_type

          LEFT JOIN entities parent
            ON parent.id = h.parent_id

            AND parent.entity_type =
              h.parent_type

          WHERE child.id IS NULL
             OR parent.id IS NULL
             OR child.source_id <> h.source_id
             OR parent.source_id <> h.source_id
        `;

        assert.equal(
          rows[0].count,
          0
        );
      }
    );

    await check(
      "Every occupation has a preferred alias",
      async () => {
        const rows = await sql<{
          count: number;
        }[]>`
          SELECT COUNT(*)::int AS count

          FROM knowledge.occupations o

          WHERE NOT EXISTS (
            SELECT 1

            FROM knowledge.occupation_aliases a

            WHERE a.occupation_id = o.id

              AND a.alias_type = 'preferred'

              AND a.normalized_alias =
                o.normalized_title
          )
        `;

        assert.equal(
          rows[0].count,
          0
        );
      }
    );

    await check(
      "Every skill has a preferred alias",
      async () => {
        const rows = await sql<{
          count: number;
        }[]>`
          SELECT COUNT(*)::int AS count

          FROM knowledge.skills s

          WHERE NOT EXISTS (
            SELECT 1

            FROM knowledge.skill_aliases a

            WHERE a.skill_id = s.id

              AND a.alias_type = 'preferred'

              AND a.normalized_alias =
                s.normalized_label
          )
        `;

        assert.equal(
          rows[0].count,
          0
        );
      }
    );

    await check(
      "Dataset manifest and source versions",
      async () => {
        const manifestPath = path.join(
          process.cwd(),
          "data",
          "processed",
          "knowledge",
          "manifest.json"
        );

        const manifest = JSON.parse(
          await readFile(
            manifestPath,
            "utf8"
          )
        ) as Manifest;

        assert.equal(
          manifest.schemaVersion,
          1
        );

        assert.deepEqual(
          [...manifest.sources].sort(),
          [
            KNOWLEDGE_CONFIG.sources.esco,
            KNOWLEDGE_CONFIG.sources.onet,
          ].sort()
        );

        assert.ok(
          Object.keys(
            manifest.inputHashes
          ).length > 0
        );

        for (const hash of Object.values(
          manifest.inputHashes
        )) {
          assert.match(
            hash,
            /^[a-f0-9]{64}$/
          );
        }

        for (const [table, entry] of
          Object.entries(manifest.tables)) {
          assert.ok(
            Object.hasOwn(
              EXPECTED_COUNTS,
              table
            )
          );

          const expected =
            EXPECTED_COUNTS[
              table as keyof
                typeof EXPECTED_COUNTS
            ];

          assert.equal(
            entry.records,
            expected
          );

          assert.match(
            entry.sha256,
            /^[a-f0-9]{64}$/
          );
        }

        assert.equal(
          Object.keys(
            manifest.tables
          ).length,
          10
        );
      }
    );

    await check(
      "Source attribution metadata exists",
      async () => {
        const rows = await sql<{
          count: number;
        }[]>`
          SELECT COUNT(*)::int AS count

          FROM knowledge.sources

          WHERE LENGTH(TRIM(attribution)) > 0
            AND LENGTH(TRIM(source_version)) > 0
            AND LENGTH(TRIM(license_name)) > 0
            AND LENGTH(TRIM(source_url)) > 0
        `;

        assert.equal(
          rows[0].count,
          2
        );
      }
    );

    await check(
      "Third-party attribution documentation",
      async () => {
        const documentation = await readFile(
          path.join(
            process.cwd(),
            "THIRD_PARTY_DATA.md"
          ),
          "utf8"
        );

        assert.ok(
          documentation.includes(
            KNOWLEDGE_CONFIG.attribution.esco
          )
        );

        assert.ok(
          documentation.includes(
            "O*NET 31.0 Database"
          )
        );

        assert.ok(
          documentation.includes(
            "https://creativecommons.org/licenses/by/4.0/"
          )
        );
      }
    );

    await check(
      "Restricted knowledge database permissions",
      async () => {
        const roles = await sql`
          SELECT
            current_user AS username,
            current_setting(
              'transaction_read_only'
            ) AS read_only,
            rolsuper,
            rolcreatedb,
            rolcreaterole,
            rolbypassrls,
            rolreplication
          FROM pg_roles
          WHERE rolname = current_user
        `;

        assert.equal(roles.length, 1);

        const role = roles[0];

        assert.equal(role.username, "knowledge_app");
        assert.equal(role.read_only, "on");
        assert.equal(role.rolsuper, false);
        assert.equal(role.rolcreatedb, false);
        assert.equal(role.rolcreaterole, false);
        assert.equal(role.rolbypassrls, false);
        assert.equal(role.rolreplication, false);

        const permissions = await sql`
          SELECT
            c.relname AS table_name,
            has_table_privilege(
              current_user, c.oid, 'SELECT'
            ) AS can_read,
            (
              has_table_privilege(
                current_user, c.oid, 'INSERT'
              )
              OR has_table_privilege(
                current_user, c.oid, 'UPDATE'
              )
              OR has_table_privilege(
                current_user, c.oid, 'DELETE'
              )
              OR has_table_privilege(
                current_user, c.oid, 'TRUNCATE'
              )
              OR has_table_privilege(
                current_user, c.oid, 'TRIGGER'
              )
            ) AS can_write
          FROM pg_class c
          JOIN pg_namespace n
            ON n.oid = c.relnamespace
          WHERE n.nspname = 'knowledge'
            AND c.relkind = 'r'
        `;

        assert.equal(permissions.length, 12);

        assert.ok(
          permissions.every(
            (row) => row.can_read && !row.can_write
          )
        );
      }
    );

    const indexRows = await sql<{
      count: number;
    }[]>`
      SELECT COUNT(*)::int AS count

      FROM pg_catalog.pg_indexes

      WHERE schemaname = 'knowledge'
    `;

    console.log(
      `\nDatabase indexes: ${indexRows[0].count}`
    );

    console.log(
      "\nLOOKUP PERFORMANCE BASELINE"
    );

    const occupations =
      await findOccupations(
        "Software Developers",
        {
          sourceId:
            KNOWLEDGE_CONFIG.sources.onet,
        }
      );

    assert.ok(
      occupations.length > 0,
      "Benchmark occupation not found."
    );

    const occupationId =
      occupations[0].id;

    await benchmark(
      "Exact occupation lookup",
      () =>
        findOccupations(
          "Software Developers"
        )
    );

    await benchmark(
      "Exact skill lookup",
      () => findSkills("SQL")
    );

    await benchmark(
      "Batch skill lookup - 20 terms",
      () =>
        findSkillsBatch([
          "SQL",
          "Python",
          "JavaScript",
          "Java",
          "C++",
          "C#",
          ".NET",
          "Microsoft Excel",
          "Power BI",
          "Tableau",
          "PostgreSQL",
          "MongoDB",
          "Project Management",
          "Communication",
          "Accounting",
          "Data Analysis",
          "Machine Learning",
          "HTML",
          "CSS",
          "Git",
        ])
    );

    await benchmark(
      "Complete occupational profile",
      () =>
        getOccupationProfile(
          occupationId
        )
    );

    console.log(
      "\n========================================"
    );

    console.log(
      "FINAL KNOWLEDGE VALIDATION SUMMARY"
    );

    console.log(
      `Total records: ${total.toLocaleString()}`
    );

    console.log(
      `Total checks: ${passed + failed}`
    );

    console.log(`Passed: ${passed}`);
    console.log(`Failed: ${failed}`);

    console.log(
      `Status: ${
        failed === 0
          ? "SUCCESS"
          : "FAILED"
      }`
    );

    console.log(
      "========================================"
    );

    if (failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await sql.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    "Final knowledge validation failed."
  );

  if (error instanceof Error) {
    console.error(error.message);
  }

  process.exitCode = 1;
});
