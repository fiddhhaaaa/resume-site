import assert from "node:assert/strict";

import { knowledgeDb } from "@/lib/db";

import {
  KNOWLEDGE_CONFIG,
  normalizeKnowledgeTerm,
  prepareLookupTerm,
  prepareLookupTerms,
  resolveLookupLimit,
  findOccupations,
  getOccupation,
  getOccupationProfile,
  getOccupationRatings,
  findSkills,
  findSkillsBatch,
  getSkill,
  getOccupationSkills,
  getMarketKnowledge,
} from "@/lib/knowledge";

const DEVELOPMENT_HOST =
  "ep-odd-dew-bdalitxu-pooler.c-8.us-east-2.aws.neon.tech";

let passed = 0;
let failed = 0;

async function test(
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

function verifyDevelopmentDatabase(): void {
  const url = process.env.DATABASE_URL;

  if (!url) {
    throw new Error(
      "DATABASE_URL is missing."
    );
  }

  if (
    new URL(url).hostname !==
    DEVELOPMENT_HOST
  ) {
    throw new Error(
      "Tests require the development database."
    );
  }
}

async function main(): Promise<void> {
  verifyDevelopmentDatabase();

  console.log(
    "\nPOSTING GLOBAL - KNOWLEDGE ENGINE TESTS\n"
  );

  console.log(
    "PASS - Development database safety check"
  );


  const knowledgeUrl = process.env.KNOWLEDGE_DATABASE_URL;

  if (!knowledgeUrl) {
    throw new Error("KNOWLEDGE_DATABASE_URL is missing.");
  }

  const knowledgeConnection = new URL(knowledgeUrl);

  if (
    ![
      "ep-old-cherry-awbuaujs.c-12.us-east-1.aws.neon.tech",
      "ep-old-cherry-awbuaujs-pooler.c-12.us-east-1.aws.neon.tech",
    ].includes(knowledgeConnection.hostname) ||
    knowledgeConnection.username !== "knowledge_app" ||
    knowledgeConnection.pathname !== "/neondb"
  ) {
    throw new Error(
      "Refusing to use an unexpected knowledge database."
    );
  }

  const sql = knowledgeDb();

  try {
    await test(
      "Normalize whitespace and case",
      () => {
        assert.equal(
          normalizeKnowledgeTerm(
            "  DATA   Analyst  "
          ),
          "data analyst"
        );
      }
    );

    await test(
      "Preserve C++ punctuation",
      () => {
        assert.equal(
          normalizeKnowledgeTerm("C++"),
          "c++"
        );
      }
    );

    await test(
      "Preserve C# punctuation",
      () => {
        assert.equal(
          normalizeKnowledgeTerm("C#"),
          "c#"
        );
      }
    );

    await test(
      "Preserve .NET punctuation",
      () => {
        assert.equal(
          normalizeKnowledgeTerm(".NET"),
          ".net"
        );
      }
    );

    await test(
      "Preserve Node.js punctuation",
      () => {
        assert.equal(
          normalizeKnowledgeTerm("Node.js"),
          "node.js"
        );
      }
    );

    await test(
      "Normalize Unicode full-width text",
      () => {
        assert.equal(
          normalizeKnowledgeTerm("ＳＱＬ"),
          "sql"
        );
      }
    );

    await test(
      "Normalize typographic punctuation",
      () => {
        assert.equal(
          normalizeKnowledgeTerm(
            "Manager’s Role – Senior"
          ),
          "manager's role - senior"
        );
      }
    );

    await test(
      "Reject oversized lookup terms",
      () => {
        assert.throws(() =>
          prepareLookupTerm(
            "x".repeat(201)
          )
        );
      }
    );

    await test(
      "Deduplicate normalized batch terms",
      () => {
        assert.deepEqual(
          prepareLookupTerms([
            "SQL",
            " sql ",
            "",
            "Python",
          ]),
          ["sql", "python"]
        );
      }
    );

    await test(
      "Reject oversized term batches",
      () => {
        assert.throws(() =>
          prepareLookupTerms(
            Array.from(
              { length: 101 },
              (_, i) => `skill-${i}`
            )
          )
        );
      }
    );

    await test(
      "Enforce maximum lookup limit",
      () => {
        assert.equal(
          resolveLookupLimit(500),
          100
        );
      }
    );

    await test(
      "Reject invalid lookup limits",
      () => {
        for (const value of [
          0,
          -1,
          1.5,
          NaN,
          Infinity,
        ]) {
          assert.throws(() =>
            resolveLookupLimit(value)
          );
        }
      }
    );

    await test(
      "Verify two knowledge sources",
      async () => {
        const rows = await sql<{
          id: string;
        }[]>`
          SELECT id
          FROM knowledge.sources
          ORDER BY id
        `;

        assert.deepEqual(
          rows.map((row) => row.id),
          [
            KNOWLEDGE_CONFIG.sources.esco,
            KNOWLEDGE_CONFIG.sources.onet,
          ]
        );
      }
    );

    await test(
      "Verify imported occupation counts",
      async () => {
        const rows = await sql<{
          source_id: string;
          count: number;
        }[]>`
          SELECT
            source_id,
            COUNT(*)::int AS count

          FROM knowledge.occupations

          GROUP BY source_id

          ORDER BY source_id
        `;

        assert.deepEqual(Array.from(rows), [
          {
            source_id:
              KNOWLEDGE_CONFIG.sources.esco,
            count: 3039,
          },
          {
            source_id:
              KNOWLEDGE_CONFIG.sources.onet,
            count: 1016,
          },
        ]);
      }
    );

    await test(
      "Verify imported skill counts",
      async () => {
        const rows = await sql<{
          count: number;
        }[]>`
          SELECT COUNT(*)::int AS count
          FROM knowledge.skills
        `;

        assert.equal(
          rows[0].count,
          22915
        );
      }
    );

    await test(
      "Verify imported relationship counts",
      async () => {
        const rows = await sql<{
          count: number;
        }[]>`
          SELECT COUNT(*)::int AS count
          FROM knowledge.occupation_skills
        `;

        assert.equal(
          rows[0].count,
          219686
        );
      }
    );

    await test(
      "Verify imported rating counts",
      async () => {
        const rows = await sql<{
          count: number;
        }[]>`
          SELECT COUNT(*)::int AS count
          FROM knowledge.ratings
        `;

        assert.equal(
          rows[0].count,
          236769
        );
      }
    );

    const escoRows = await sql<{
      id: string;
      title: string;
    }[]>`
      SELECT id, title

      FROM knowledge.occupations

      WHERE source_id =
        ${KNOWLEDGE_CONFIG.sources.esco}

        AND status = 'released'

      ORDER BY id

      LIMIT 1
    `;

    const onetRows = await sql<{
      id: string;
      title: string;
    }[]>`
      SELECT id, title

      FROM knowledge.occupations

      WHERE source_id =
        ${KNOWLEDGE_CONFIG.sources.onet}

        AND external_id = '15-1252.00'

      LIMIT 1
    `;

    const esco = escoRows[0];
    const onet = onetRows[0];

    assert.ok(esco);
    assert.ok(onet);

    await test(
      "Find exact ESCO occupation",
      async () => {
        const rows = await findOccupations(
          esco.title,
          {
            sourceId:
              KNOWLEDGE_CONFIG.sources.esco,
            limit: 100,
          }
        );

        assert.ok(
          rows.some(
            (row) => row.id === esco.id
          )
        );
      }
    );

    await test(
      "Find exact O*NET occupation",
      async () => {
        const rows = await findOccupations(
          onet.title,
          {
            sourceId:
              KNOWLEDGE_CONFIG.sources.onet,
            limit: 100,
          }
        );

        assert.ok(
          rows.some(
            (row) => row.id === onet.id
          )
        );
      }
    );

    await test(
      "Find alternative occupation title",
      async () => {
        const aliases = await sql<{
          alias: string;
        }[]>`
          SELECT alias

          FROM knowledge.occupation_aliases

          WHERE occupation_id = ${onet.id}

            AND alias_type = 'alternative'

          ORDER BY normalized_alias

          LIMIT 1
        `;

        assert.ok(aliases[0]);

        const rows = await findOccupations(
          aliases[0].alias,
          {
            sourceId:
              KNOWLEDGE_CONFIG.sources.onet,
            limit: 100,
          }
        );

        assert.ok(
          rows.some(
            (row) => row.id === onet.id
          )
        );
      }
    );

    await test(
      "Occupation source filtering",
      async () => {
        const rows = await findOccupations(
          onet.title,
          {
            sourceId:
              KNOWLEDGE_CONFIG.sources.onet,
          }
        );

        assert.ok(rows.length > 0);

        assert.ok(
          rows.every(
            (row) =>
              row.source_id ===
              KNOWLEDGE_CONFIG.sources.onet
          )
        );
      }
    );

    await test(
      "Unknown occupation returns no match",
      async () => {
        const rows = await findOccupations(
          "zz_unknown_occupation_984521"
        );

        assert.equal(rows.length, 0);
      }
    );

    await test(
      "Empty occupation returns no match",
      async () => {
        assert.deepEqual(
          await findOccupations("   "),
          []
        );
      }
    );

    await test(
      "Occupation lookup is deterministic",
      async () => {
        const first =
          await findOccupations(onet.title);

        const second =
          await findOccupations(onet.title);

        assert.deepEqual(first, second);
      }
    );

    await test(
      "Occupation results contain unique IDs",
      async () => {
        const rows = await findOccupations(
          onet.title,
          { limit: 100 }
        );

        assert.equal(
          new Set(
            rows.map((row) => row.id)
          ).size,
          rows.length
        );
      }
    );

    await test(
      "Retrieve occupation by identifier",
      async () => {
        const row = await getOccupation(
          onet.id
        );

        assert.equal(row?.id, onet.id);
      }
    );

    await test(
      "Unknown occupation ID returns null",
      async () => {
        assert.equal(
          await getOccupation(
            "unknown-occupation-id"
          ),
          null
        );
      }
    );

    await test(
      "Find SQL skill",
      async () => {
        const rows = await findSkills(
          "SQL"
        );

        assert.ok(rows.length > 0);

        assert.ok(
          rows.some(
            (row) =>
              row.normalized_label === "sql"
          )
        );
      }
    );

    await test(
      "Skill lookup is case insensitive",
      async () => {
        assert.deepEqual(
          await findSkills("SQL"),
          await findSkills("  sql  ")
        );
      }
    );

    await test(
      "Unknown skill returns no match",
      async () => {
        assert.deepEqual(
          await findSkills(
            "zz_unknown_skill_984521"
          ),
          []
        );
      }
    );

    await test(
      "Empty skill returns no match",
      async () => {
        assert.deepEqual(
          await findSkills(""),
          []
        );
      }
    );

    await test(
      "Retrieve skill by identifier",
      async () => {
        const rows = await findSkills(
          "SQL"
        );

        assert.ok(rows[0]);

        const skill = await getSkill(
          rows[0].id
        );

        assert.equal(
          skill?.id,
          rows[0].id
        );
      }
    );

    await test(
      "Batch skill lookup preserves unknowns",
      async () => {
        const rows =
          await findSkillsBatch([
            "SQL",
            " sql ",
            "zz_unknown_skill_984521",
          ]);

        assert.equal(rows.length, 2);

        assert.equal(
          rows[0].normalizedTerm,
          "sql"
        );

        assert.ok(
          rows[0].matches.length > 0
        );

        assert.equal(
          rows[1].matches.length,
          0
        );
      }
    );

    await test(
      "Batch and individual lookups agree",
      async () => {
        const batch =
          await findSkillsBatch([
            "SQL",
            "Python",
          ]);

        for (const result of batch) {
          const individual =
            await findSkills(
              result.normalizedTerm
            );

          assert.deepEqual(
            result.matches,
            individual
          );
        }
      }
    );

    await test(
      "Skill lookup limit is respected",
      async () => {
        const rows = await findSkills(
          "SQL",
          { limit: 1 }
        );

        assert.equal(rows.length, 1);
      }
    );

    await test(
      "ESCO occupational skill relationships",
      async () => {
        const rows =
          await getOccupationSkills(
            esco.id
          );

        assert.ok(rows.length > 0);

        assert.ok(
          rows.every(
            (row) =>
              row.relation_type ===
                "essential" ||
              row.relation_type ===
                "optional"
          )
        );
      }
    );

    await test(
      "O*NET software and competency relationships",
      async () => {
        const rows =
          await getOccupationSkills(
            onet.id
          );

        assert.ok(
          rows.some(
            (row) =>
              row.relation_type ===
              "software"
          )
        );

        assert.ok(
          rows.some(
            (row) =>
              row.relation_type ===
              "competency"
          )
        );
      }
    );

    await test(
      "Retrieve O*NET occupational profile",
      async () => {
        const profile =
          await getOccupationProfile(
            onet.id
          );

        assert.ok(profile);

        assert.ok(
          profile.skills.length > 0
        );

        assert.ok(
          profile.tasks.length > 0
        );

        assert.ok(
          profile.ratings.length > 0
        );
      }
    );

    await test(
      "Suppressed and irrelevant ratings excluded",
      async () => {
        const rows =
          await getOccupationRatings(
            onet.id
          );

        assert.ok(rows.length > 0);

        assert.ok(
          rows.every(
            (row) =>
              !row.suppressed &&
              !row.not_relevant &&
              row.data_value !== null
          )
        );
      }
    );

    await test(
      "Ratings are returned as numeric values",
      async () => {
        const rows =
          await getOccupationRatings(
            onet.id
          );

        assert.ok(
          rows.every(
            (row) =>
              typeof row.data_value ===
                "number" &&
              Number.isFinite(
                row.data_value
              )
          )
        );
      }
    );

    await test(
      "Unknown occupation profile returns null",
      async () => {
        assert.equal(
          await getOccupationProfile(
            "unknown-occupation-id"
          ),
          null
        );
      }
    );

    await test(
      "India market fallback is transparent",
      async () => {
        const result =
          await getMarketKnowledge(
            onet.id,
            "IN",
            "fresher"
          );

        assert.equal(
          result.market,
          "IN"
        );

        assert.equal(
          result.status,
          "source-only"
        );

        assert.equal(
          result.overrides.length,
          0
        );
      }
    );

    await test(
      "UAE market fallback is transparent",
      async () => {
        const result =
          await getMarketKnowledge(
            onet.id,
            "AE",
            "experienced"
          );

        assert.equal(
          result.market,
          "AE"
        );

        assert.equal(
          result.status,
          "source-only"
        );

        assert.equal(
          result.overrides.length,
          0
        );
      }
    );

    await test(
      "No automatic cross-source mappings",
      async () => {
        const rows = await sql<{
          count: number;
        }[]>`
          SELECT COUNT(*)::int AS count
          FROM knowledge.occupation_mappings
        `;

        assert.equal(rows[0].count, 0);
      }
    );

    await test(
      "SQL injection-like input remains literal",
      async () => {
        const input =
          "' OR 1=1; DROP TABLE knowledge.skills; --";

        assert.deepEqual(
          await findSkills(input),
          []
        );

        assert.deepEqual(
          Array.from(
            await findOccupations(input)
          ),
          []
        );
      }
    );

    console.log(
      "\n========================================"
    );

    console.log(
      "KNOWLEDGE ENGINE TEST SUMMARY"
    );

    console.log(
      `Total tests: ${passed + failed}`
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
    "Knowledge engine test execution failed."
  );

  if (error instanceof Error) {
    console.error(error.message);
  }

  process.exitCode = 1;
});
