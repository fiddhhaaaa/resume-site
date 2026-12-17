import assert from "node:assert/strict";

import {
  performance,
} from "node:perf_hooks";

import { knowledgeDb } from "@/lib/db";

import {
  findOccupations,
} from "@/lib/knowledge";

import {
  findOccupationsBatch,
  extractRoleTitlePhrases,
  generateRoleCandidates,
} from "@/lib/role-detection";

import type {
  RoleEvidenceLine,
  RoleEvidenceResult,
} from "@/lib/role-detection";

const DEVELOPMENT_HOST =
  "ep-odd-dew-bdalitxu-pooler.c-8.us-east-2.aws.neon.tech";

let passed = 0;
let failed = 0;

function verifyDevelopmentDatabase(): void {
  const value = process.env.DATABASE_URL;

  if (!value) {
    throw new Error(
      "DATABASE_URL is missing."
    );
  }

  if (
    new URL(value).hostname !==
    DEVELOPMENT_HOST
  ) {
    throw new Error(
      "Refusing to use a non-development database."
    );
  }
}

async function test(
  name: string,
  run: () => void | Promise<void>
): Promise<void> {
  try {
    await run();

    passed++;

    console.log("PASS - " + name);
  } catch (error) {
    failed++;

    console.error("FAIL - " + name);
    console.error(error);
  }
}

async function main(): Promise<void> {
  verifyDevelopmentDatabase();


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

  console.log(
    "\nPOSTING GLOBAL - LIVE ROLE LOOKUP TESTS\n"
  );

  console.log(
    "PASS - Development database safety check"
  );

  try {
    const fixtures = await sql<
      {
        title: string;
        source_id: string;
      }[]
    >`
      SELECT
        title,
        source_id

      FROM knowledge.occupations

      WHERE source_id = 'onet-31.0'

        AND external_id = '15-1252.00'

      LIMIT 1
    `;

    assert.ok(fixtures[0]);

    const title = fixtures[0].title;

    const sourceId =
      fixtures[0].source_id;

    await test(
      "Known occupation lookup",
      async () => {
        const result =
          await findOccupationsBatch([
            title,
          ]);

        assert.ok(
          result[0].matches.length > 0
        );
      }
    );

    await test(
      "Batch lookup agrees with individual lookup",
      async () => {
        const individual =
          await findOccupations(
            title,
            { limit: 20 }
          );

        const batch =
          await findOccupationsBatch(
            [title],
            { limit: 20 }
          );

        assert.deepEqual(
          batch[0].matches,
          Array.from(individual)
        );
      }
    );

    await test(
      "Unknown occupation remains unmatched",
      async () => {
        const result =
          await findOccupationsBatch([
            "zzzxxyy unknown occupation 12345",
          ]);

        assert.equal(
          result[0].matches.length,
          0
        );
      }
    );

    await test(
      "Case normalization preserved",
      async () => {
        const first =
          await findOccupationsBatch([
            title.toUpperCase(),
          ]);

        const second =
          await findOccupationsBatch([
            title.toLowerCase(),
          ]);

        assert.deepEqual(
          first,
          second
        );
      }
    );

    await test(
      "Duplicate lookup terms removed",
      async () => {
        const result =
          await findOccupationsBatch([
            title,
            title.toUpperCase(),
          ]);

        assert.equal(
          result.length,
          1
        );
      }
    );

    await test(
      "Source filtering preserved",
      async () => {
        const result =
          await findOccupationsBatch(
            [title],
            { sourceId }
          );

        assert.ok(
          result[0].matches.length > 0
        );

        assert.ok(
          result[0].matches.every(
            (item) =>
              item.source_id === sourceId
          )
        );
      }
    );

    await test(
      "Lookup limit respected",
      async () => {
        const result =
          await findOccupationsBatch(
            [title],
            { limit: 1 }
          );

        assert.ok(
          result[0].matches.length <= 1
        );
      }
    );

    await test(
      "Occupation identifiers remain unique",
      async () => {
        const result =
          await findOccupationsBatch([
            title,
          ]);

        const ids =
          result[0].matches.map(
            (item) => item.id
          );

        assert.equal(
          ids.length,
          new Set(ids).size
        );
      }
    );

    await test(
      "Empty lookup returns no results",
      async () => {
        assert.deepEqual(
          await findOccupationsBatch([]),
          []
        );
      }
    );

    await test(
      "Injection-like text remains literal",
      async () => {
        const result =
          await findOccupationsBatch([
            "' OR 1=1 --",
          ]);

        assert.equal(
          result[0].matches.length,
          0
        );
      }
    );

    await test(
      "Oversized lookup batch rejected",
      async () => {
        const terms = Array.from(
          { length: 101 },
          (_, index) =>
            "occupation " + index
        );

        await assert.rejects(
          () =>
            findOccupationsBatch(terms)
        );
      }
    );

    await test(
      "Live candidate generation",
      async () => {
        const input: RoleEvidenceLine = {
          text: title,
          source: "header",
          intent: "declared",
          lineIndex: 0,
          strength: 100,
        };

        const phrases =
          extractRoleTitlePhrases(input);

        const evidence: RoleEvidenceResult = {
          lines: [input],
          phrases,

          lookupTerms: Array.from(
            new Set(
              phrases.map(
                (item) =>
                  item.normalizedTerm
              )
            )
          ),

          truncated: false,
          warnings: [],
        };

        const result =
          await generateRoleCandidates(
            evidence
          );

        assert.ok(
          result.candidates.length > 0
        );

        assert.ok(
          result.candidates.some(
            (candidate) =>
              candidate.occupation.title ===
                title &&

              candidate.occupation.source_id ===
                sourceId
          )
        );
      }
    );

    await test(
      "Live lookup is deterministic",
      async () => {
        const terms = [
          title,
          "data analyst",
          "accountant",
        ];

        assert.deepEqual(
          await findOccupationsBatch(terms),
          await findOccupationsBatch(terms)
        );
      }
    );

    const benchmarkTerms = [
      title,
      "software developer",
      "data analyst",
      "accountant",
      "project manager",
      "sales executive",
      "marketing manager",
      "civil engineer",
      "mechanical engineer",
      "teacher",
      "nurse",
      "financial analyst",
      "business analyst",
      "graphic designer",
      "web developer",
      "database administrator",
      "human resources manager",
      "logistics coordinator",
      "customer service representative",
      "digital marketing specialist",
    ];

    console.log(
      "\nLIVE OCCUPATION LOOKUP PERFORMANCE"
    );

    await findOccupationsBatch(
      benchmarkTerms
    );

    const durations: number[] = [];

    for (
      let index = 0;
      index < 5;
      index++
    ) {
      const start =
        performance.now();

      await findOccupationsBatch(
        benchmarkTerms
      );

      const duration =
        performance.now() - start;

      durations.push(duration);

      console.log(
        "Run " +
          (index + 1) +
          ": " +
          duration.toFixed(2) +
          " ms"
      );
    }

    const average =
      durations.reduce(
        (sum, value) => sum + value,
        0
      ) / durations.length;

    console.log(
      "Average: " +
        average.toFixed(2) +
        " ms"
    );

    console.log(
      "\n========================================"
    );

    console.log(
      "LIVE ROLE LOOKUP TEST SUMMARY"
    );

    console.log(
      "Total tests: " +
        (passed + failed)
    );

    console.log("Passed: " + passed);
    console.log("Failed: " + failed);

    console.log(
      "Status: " +
        (
          failed === 0
            ? "SUCCESS"
            : "FAILED"
        )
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

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});