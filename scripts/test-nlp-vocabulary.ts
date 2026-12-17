import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

import { knowledgeDb } from "@/lib/db";

import {
  matchSectionVocabulary,
} from "@/lib/nlp";

import {
  findSkills,
} from "@/lib/knowledge";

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

  const url = new URL(value);

  if (
    url.hostname !== DEVELOPMENT_HOST
  ) {
    throw new Error(
      "Refusing to run against a non-development database."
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

    if (error instanceof Error) {
      console.error(error.message);
    }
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
    "\nPOSTING GLOBAL - LIVE NLP VOCABULARY TESTS\n"
  );

  console.log(
    "PASS - Development database safety check"
  );

  try {
    await test(
      "SQL vocabulary matches knowledge database",
      async () => {
        const result =
          await matchSectionVocabulary({
            section: "skills",
            text: "SQL",
          });

        assert.ok(
          result.matches.length > 0
        );

        assert.equal(
          result.matchedTermCount,
          1
        );
      }
    );

    await test(
      "NLP lookup agrees with direct knowledge lookup",
      async () => {
        const direct =
          await findSkills("SQL", {
            limit: 20,
          });

        const result =
          await matchSectionVocabulary({
            section: "skills",
            text: "SQL",
          });

        assert.deepEqual(
          result.matches[0].matches.map(
            (match) => match.id
          ),
          Array.from(direct).map(
            (match) => match.id
          )
        );
      }
    );

    await test(
      "Multiple technical skills use batched lookup",
      async () => {
        const result =
          await matchSectionVocabulary({
            section: "skills",
            text:
              "Python, SQL, JavaScript, Microsoft Excel, Power BI",
          });

        assert.equal(
          result.lookupBatches,
          1
        );

        assert.ok(
          result.matches.length > 0
        );

        assert.equal(
          result.truncated,
          false
        );
      }
    );

    await test(
      "Unknown term is not fabricated",
      async () => {
        const result =
          await matchSectionVocabulary({
            section: "skills",
            text:
              "zzunknownskillpostingglobalxyz",
          });

        assert.equal(
          result.matches.length,
          0
        );
      }
    );

    await test(
      "Repeated skills preserve occurrences",
      async () => {
        const result =
          await matchSectionVocabulary({
            section: "skills",
            text: "SQL, SQL, SQL",
          });

        assert.equal(
          result.uniqueTermCount,
          1
        );

        assert.equal(
          result.matches.length,
          3
        );
      }
    );

    await test(
      "Section and original evidence retained",
      async () => {
        const text =
          "Developed reports using SQL.";

        const result =
          await matchSectionVocabulary({
            section: "experience",
            text,
          });

        assert.ok(
          result.matches.some(
            (match) =>
              match.phrase.normalized ===
              "sql"
          )
        );

        for (
          const match of result.matches
        ) {
          assert.equal(
            match.phrase.section,
            "experience"
          );

          assert.equal(
            text.slice(
              match.phrase.start,
              match.phrase.end
            ),
            match.phrase.text
          );
        }
      }
    );

    await test(
      "Source identifiers preserved",
      async () => {
        const result =
          await matchSectionVocabulary({
            section: "skills",
            text: "SQL",
          });

        const allowed = new Set([
          "esco-1.2.1",
          "onet-31.0",
        ]);

        for (
          const match of result.matches
        ) {
          for (
            const skill of match.matches
          ) {
            assert.ok(
              allowed.has(
                skill.source_id
              )
            );

            assert.ok(skill.external_id);
          }
        }
      }
    );

    await test(
      "Live matching is deterministic",
      async () => {
        const input = {
          section: "skills" as const,
          text: "Python, SQL, Power BI",
        };

        assert.deepEqual(
          await matchSectionVocabulary(
            input
          ),
          await matchSectionVocabulary(
            input
          )
        );
      }
    );

    console.log(
      "\nLIVE VOCABULARY PERFORMANCE"
    );

    const sample = [
      "Developed REST APIs using Python and FastAPI.",
      "Managed PostgreSQL databases and SQL queries.",
      "Created dashboards using Microsoft Excel and Power BI.",
      "Implemented CI/CD pipelines and automated deployments.",
    ].join("\n");

    const input = {
      section: "experience" as const,
      text: sample,
    };

    await matchSectionVocabulary(input);

    const durations: number[] = [];

    for (
      let index = 0;
      index < 5;
      index++
    ) {
      const start = performance.now();

      const result =
        await matchSectionVocabulary(
          input
        );

      const elapsed =
        performance.now() - start;

      durations.push(elapsed);

      console.log(
        "Run " +
          (index + 1) +
          ": " +
          elapsed.toFixed(2) +
          " ms"
      );

      if (index === 0) {
        console.log(
          "Phrase candidates: " +
            result.candidateCount
        );

        console.log(
          "Unique terms: " +
            result.uniqueTermCount
        );

        console.log(
          "Matched terms: " +
            result.matchedTermCount
        );

        console.log(
          "Lookup batches: " +
            result.lookupBatches
        );
      }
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
      "LIVE NLP VOCABULARY TEST SUMMARY"
    );

    console.log(
      "Total tests: " +
        (passed + failed)
    );

    console.log("Passed: " + passed);
    console.log("Failed: " + failed);

    console.log(
      "Status: " +
        (failed === 0
          ? "SUCCESS"
          : "FAILED")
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