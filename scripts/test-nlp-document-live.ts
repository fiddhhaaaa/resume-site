import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

import { knowledgeDb } from "@/lib/db";

import {
  analyzeResumeDocument,
  analyzeResumeSection,
} from "@/lib/nlp";

import type {
  DocumentSectionInput,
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

    if (error instanceof Error) {
      console.error(error.message);
    }
  }
}

function sampleDocument():
  DocumentSectionInput[] {
  return [
    {
      id: "summary-1",
      heading: "Professional Summary",
      sourceSection: "summary",
      section: "summary",
      text: "Proficient in SQL and Python.",
      lineIndices: [],
    },

    {
      id: "skills-1",
      heading: "Technical Skills",
      sourceSection: "skills",
      section: "skills",
      text: "SQL, Python, Power BI",
      lineIndices: [],
    },

    {
      id: "experience-1",
      heading: "Professional Experience",
      sourceSection: "experience",
      section: "experience",
      text:
        "Developed reports using SQL and improved reporting speed by 25%.",
      lineIndices: [],
    },

    {
      id: "projects-1",
      heading: "Projects",
      sourceSection: "projects",
      section: "projects",
      text: "Built dashboards using SQL.",
      lineIndices: [],
    },

    {
      id: "training-1",
      heading: "Training",
      sourceSection: "training",
      section: "training",
      text: "Completed training in SQL.",
      lineIndices: [],
    },
  ];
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
    "\nPOSTING GLOBAL - LIVE DOCUMENT NLP TESTS\n"
  );

  console.log(
    "PASS - Development database safety check"
  );

  try {
    const input = sampleDocument();

    const result =
      await analyzeResumeDocument(input);

    await test(
      "Live document vocabulary recognized",
      () => {
        assert.ok(
          result.skills.length > 0
        );
      }
    );

    await test(
      "Document-wide lookup uses one batch",
      () => {
        assert.equal(
          result.coverage.lookupBatches,
          1
        );
      }
    );

    await test(
      "Document coverage is complete",
      () => {
        assert.equal(
          result.coverage.status,
          "complete"
        );
      }
    );

    await test(
      "SQL evidence aggregated across sections",
      () => {
        const matches =
          result.skills.filter(
            (item) =>
              item.skill.normalized_label ===
              "sql" ||
              item.skill.matched_alias
                .toLowerCase() === "sql"
          );

        assert.ok(matches.length > 0);

        assert.ok(
          matches.some(
            (item) =>
              item.occurrenceCount >= 5
          )
        );
      }
    );

    await test(
      "Demonstrated SQL evidence retained",
      () => {
        assert.ok(
          result.skills.some(
            (item) =>
              item.hasDemonstratedEvidence &&
              item.occurrences.some(
                (occurrence) =>
                  occurrence.evidence
                    .phrase.normalized ===
                  "sql"
              )
          )
        );
      }
    );

    await test(
      "Live source identifiers preserved",
      () => {
        const allowed = new Set([
          "esco-1.2.1",
          "onet-31.0",
        ]);

        for (const item of result.skills) {
          assert.ok(
            allowed.has(
              item.skill.source_id
            )
          );
        }
      }
    );

    await test(
      "Document and section analysis agree",
      async () => {
        for (
          const item of result.sections
        ) {
          const direct =
            await analyzeResumeSection(
              item.input
            );

          assert.deepEqual(
            item.context.evidence,
            direct.context.evidence
          );
        }
      }
    );

    await test(
      "Live document analysis deterministic",
      async () => {
        assert.deepEqual(
          result,
          await analyzeResumeDocument(
            input
          )
        );
      }
    );

    console.log(
      "\nDOCUMENT LOOKUP PERFORMANCE"
    );

    console.log(
      "Sections: " +
        result.coverage.sectionCount
    );

    console.log(
      "Phrase candidates: " +
        result.coverage.candidateCount
    );

    console.log(
      "Unique lookup terms: " +
        result.coverage.uniqueTermCount
    );

    console.log(
      "Matched terms: " +
        result.coverage.matchedTermCount
    );

    console.log(
      "Aggregated skill records: " +
        result.skills.length
    );

    console.log(
      "Database lookup batches: " +
        result.coverage.lookupBatches
    );

    let separateBatches = 0;

    const separateStart =
      performance.now();

    for (const item of input) {
      const section =
        await analyzeResumeSection(
          item
        );

      separateBatches +=
        section.vocabulary.lookupBatches;
    }

    const separateDuration =
      performance.now() -
      separateStart;

    const durations: number[] = [];

    for (
      let index = 0;
      index < 5;
      index++
    ) {
      const start = performance.now();

      await analyzeResumeDocument(input);

      durations.push(
        performance.now() - start
      );
    }

    const average =
      durations.reduce(
        (sum, value) => sum + value,
        0
      ) / durations.length;

    console.log(
      "Separate section batches: " +
        separateBatches
    );

    console.log(
      "Separate section duration: " +
        separateDuration.toFixed(2) +
        " ms"
    );

    console.log(
      "Document average: " +
        average.toFixed(2) +
        " ms"
    );

    console.log(
      "Observed speed ratio: " +
        (
          separateDuration / average
        ).toFixed(2) +
        "x"
    );

    console.log(
      "\n========================================"
    );

    console.log(
      "LIVE DOCUMENT NLP TEST SUMMARY"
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