import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

import { knowledgeDb } from "@/lib/db";

import {
  analyzeResumeSection,
} from "@/lib/nlp";

import type {
  NLPSection,
  EvidenceContext,
} from "@/lib/nlp";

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

async function verifySQLContext(
  text: string,
  section: NLPSection,
  expected: EvidenceContext
): Promise<void> {
  const result =
    await analyzeResumeSection({
      text,
      section,
    });

  const item =
    result.context.evidence.find(
      (evidence) =>
        evidence.phrase.normalized ===
        "sql"
    );

  assert.ok(
    item,
    "SQL vocabulary evidence not found."
  );

  assert.equal(
    item.evidence.context,
    expected
  );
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
    "\nPOSTING GLOBAL - LIVE NLP CONTEXT TESTS\n"
  );

  console.log(
    "PASS - Development database safety check"
  );

  try {
    await test(
      "Live listed skill evidence",
      async () => {
        await verifySQLContext(
          "SQL",
          "skills",
          "listed"
        );
      }
    );

    await test(
      "Live demonstrated skill evidence",
      async () => {
        await verifySQLContext(
          "Developed reports using SQL.",
          "experience",
          "demonstrated"
        );
      }
    );

    await test(
      "Live studied skill evidence",
      async () => {
        await verifySQLContext(
          "Completed training in SQL.",
          "training",
          "studied"
        );
      }
    );

    await test(
      "Live negated skill evidence",
      async () => {
        await verifySQLContext(
          "No experience with SQL.",
          "experience",
          "negated"
        );
      }
    );

    await test(
      "Live aspirational skill evidence",
      async () => {
        await verifySQLContext(
          "Interested in learning SQL.",
          "summary",
          "aspirational"
        );
      }
    );

    await test(
      "Live incidental skill evidence",
      async () => {
        await verifySQLContext(
          "Collaborated with the SQL development team.",
          "experience",
          "incidental"
        );
      }
    );

    await test(
      "Live achievement evidence",
      async () => {
        const result =
          await analyzeResumeSection({
            section: "experience",

            text:
              "Used SQL and reduced query time by 30%.",
          });

        const item =
          result.context.evidence.find(
            (evidence) =>
              evidence.phrase.normalized ===
              "sql"
          );

        assert.ok(item);

        assert.equal(
          item.evidence.context,
          "demonstrated"
        );

        assert.ok(
          item.numericEvidence.some(
            (number) =>
              number.text === "30%" &&
              number.achievementCandidate
          )
        );
      }
    );

    await test(
      "Live context analysis is deterministic",
      async () => {
        const input = {
          section: "experience" as const,

          text:
            "Developed reports using SQL and improved reporting speed by 25%.",
        };

        assert.deepEqual(
          await analyzeResumeSection(
            input
          ),
          await analyzeResumeSection(
            input
          )
        );
      }
    );

    console.log(
      "\nLIVE CONTEXT PERFORMANCE"
    );

    const input = {
      section: "experience" as const,

      text: [
        "Developed reports using SQL.",
        "Created dashboards using Power BI.",
        "Used Python and reduced processing time by 30%.",
        "Completed training in JavaScript.",
      ].join("\n"),
    };

    await analyzeResumeSection(input);

    const durations: number[] = [];

    for (
      let index = 0;
      index < 5;
      index++
    ) {
      const start = performance.now();

      const result =
        await analyzeResumeSection(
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
            result.phrases.length
        );

        console.log(
          "Lookup batches: " +
            result.vocabulary.lookupBatches
        );

        console.log(
          "Evidence records: " +
            result.context.evidenceCount
        );

        console.log(
          "Context distribution:"
        );

        console.log(
          result.context.counts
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
      "LIVE NLP CONTEXT TEST SUMMARY"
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