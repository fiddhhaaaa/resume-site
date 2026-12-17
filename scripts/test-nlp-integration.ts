import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import path from "node:path";

import { knowledgeDb } from "@/lib/db";

import {
  extractResumeText,
} from "@/lib/parsers";

import {
  preprocessResume,
} from "@/lib/preprocessing";

import {
  analyzePreparedResume,
  createDocumentSections,
} from "@/lib/nlp";

import {
  prepareScoringInput,
  runScoring,
} from "@/lib/scoring";

import type {
  ScoreInput,
} from "@/lib/scoring/types";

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

async function loadInput(
  relativePath: string
): Promise<ScoreInput> {
  const filePath = path.join(
    process.cwd(),
    "tests",
    "fixtures",
    "resumes",
    relativePath
  );

  const buffer = await readFile(filePath);

  const parsed = await extractResumeText(
    buffer,
    path.basename(filePath)
  );

  return {
    parsed,
    level: "experienced",
    applyingTo: "IN",
    role: null,
    jobAd: "",
  };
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
    "\nPOSTING GLOBAL - FINAL NLP INTEGRATION TESTS\n"
  );

  console.log(
    "PASS - Development database safety check"
  );

  try {
    const standard = await loadInput(
      "single-column/T01_standard.pdf"
    );

    const prepared =
      prepareScoringInput(standard).prepared;

    const qualityBefore =
      runScoring(standard);

    const preparedSnapshot =
      JSON.stringify(prepared);

    const start = performance.now();

    const analysis =
      await analyzePreparedResume(prepared);

    const initialDuration =
      performance.now() - start;

    await test(
      "Actual PDF parser output available",
      () => {
        assert.ok(
          standard.parsed.text.trim().length > 0
        );

        assert.equal(
          prepared.header.name?.value,
          "ASHA TEST"
        );
      }
    );

    await test(
      "Actual PDF preprocessing sections available",
      () => {
        assert.ok(
          prepared.sections.length > 0
        );
      }
    );

    await test(
      "Prepared resume converted into NLP sections",
      () => {
        const sections =
          createDocumentSections(prepared);

        assert.ok(sections.length > 0);

        assert.ok(
          sections.some(
            (item) =>
              item.section === "skills"
          )
        );
      }
    );

    await test(
      "Preprocessing version preserved",
      () => {
        assert.equal(
          analysis.preprocessingVersion,
          prepared.preprocessingVersion
        );
      }
    );

    await test(
      "Actual PDF produces vocabulary candidates",
      () => {
        assert.ok(
          analysis.coverage.candidateCount > 0
        );

        assert.ok(
          analysis.coverage.uniqueTermCount > 0
        );
      }
    );

    await test(
      "Actual PDF matches occupational vocabulary",
      () => {
        assert.ok(
          analysis.coverage.matchedTermCount > 0
        );

        assert.ok(
          analysis.skills.length > 0
        );
      }
    );

    await test(
      "Actual PDF coverage is complete",
      () => {
        assert.equal(
          analysis.coverage.status,
          "complete"
        );

        assert.equal(
          analysis.coverage.truncated,
          false
        );
      }
    );

    await test(
      "Document coverage counts are consistent",
      () => {
        assert.equal(
          analysis.coverage.uniqueTermCount,
          analysis.coverage.matchedTermCount +
            analysis.coverage.unmatchedTermCount
        );

        assert.ok(
          analysis.coverage.uniqueTermCount <=
            analysis.coverage.candidateCount
        );
      }
    );

    await test(
      "Document batching count is consistent",
      () => {
        assert.equal(
          analysis.coverage.lookupBatches,
          Math.ceil(
            analysis.coverage.uniqueTermCount / 100
          )
        );
      }
    );

    await test(
      "Skill evidence offsets match section text",
      () => {
        for (const skill of analysis.skills) {
          for (
            const occurrence of skill.occurrences
          ) {
            const section =
              analysis.sections.find(
                (item) =>
                  item.input.id ===
                  occurrence.sectionId
              );

            assert.ok(section);

            assert.ok(
              occurrence.start >= 0
            );

            assert.ok(
              occurrence.end >
                occurrence.start
            );

            assert.ok(
              occurrence.end <=
                section.input.text.length
            );

            assert.equal(
              section.input.text.slice(
                occurrence.start,
                occurrence.end
              ),
              occurrence.evidence.phrase.text
            );
          }
        }
      }
    );

    await test(
      "Aggregated skill identifiers are unique",
      () => {
        const ids = analysis.skills.map(
          (item) => item.skill.id
        );

        assert.equal(
          ids.length,
          new Set(ids).size
        );
      }
    );

    await test(
      "Aggregated evidence counts are consistent",
      () => {
        for (const skill of analysis.skills) {
          assert.equal(
            skill.occurrenceCount,
            skill.occurrences.length
          );

          const contextCount =
            Object.values(
              skill.contexts
            ).reduce(
              (sum, count) => sum + count,
              0
            );

          assert.equal(
            contextCount,
            skill.occurrenceCount
          );
        }
      }
    );

    await test(
      "Occupational knowledge sources preserved",
      () => {
        const allowed = new Set([
          "esco-1.2.1",
          "onet-31.0",
        ]);

        for (const skill of analysis.skills) {
          assert.ok(
            allowed.has(
              skill.skill.source_id
            )
          );
        }
      }
    );

    await test(
      "Header excludes private contact information",
      () => {
        const headers =
          analysis.sections.filter(
            (item) =>
              item.input.section === "header"
          );

        for (const item of headers) {
          assert.equal(
            item.input.text,
            prepared.header.jobTitle?.value
          );

          assert.equal(
            item.context.evidence.length,
            0
          );
        }
      }
    );

    await test(
      "NLP does not mutate prepared resume",
      () => {
        assert.equal(
          JSON.stringify(prepared),
          preparedSnapshot
        );
      }
    );

    await test(
      "Existing quality score remains unchanged",
      () => {
        const qualityAfter =
          runScoring(standard);

        assert.deepEqual(
          qualityAfter,
          qualityBefore
        );

        assert.equal(
          qualityAfter.total,
          96
        );

        assert.equal(
          qualityAfter.quality?.coverage,
          94
        );

        assert.equal(
          qualityAfter.structure?.status,
          "pass"
        );
      }
    );

    await test(
      "Actual PDF NLP analysis is deterministic",
      async () => {
        const repeated =
          await analyzePreparedResume(
            prepared
          );

        assert.deepEqual(
          repeated,
          analysis
        );
      }
    );

    await test(
      "Separate contact lines preserve quality score",
      async () => {
        const separate = await loadInput(
          "single-column/T10_wrong_contact.pdf"
        );

        const result =
          runScoring(separate);

        assert.equal(
          result.total,
          qualityBefore.total
        );

        assert.equal(
          result.quality?.coverage,
          qualityBefore.quality?.coverage
        );
      }
    );

    await test(
      "Mixed-layout quality safeguard preserved",
      async () => {
        const mixed = await loadInput(
          "mixed-layout/T11_mixed_pages.pdf"
        );

        const result =
          runScoring(mixed);

        assert.equal(
          result.rawTotal,
          91
        );

        assert.equal(
          result.total,
          79
        );

        assert.equal(
          result.structure?.status,
          "fail"
        );
      }
    );

    await test(
      "Overlapping PDF remains blocked",
      async () => {
        const overlapping = await loadInput(
          "invalid/T12_overlapping_text.pdf"
        );

        assert.throws(
          () =>
            prepareScoringInput(overlapping),
          {
            code: "UNRELIABLE_EXTRACTION",
          }
        );
      }
    );

    await test(
      "Image-only PDF remains blocked",
      async () => {
        const unreadable = await loadInput(
          "invalid/T13_image_only.pdf"
        );

        assert.throws(
          () =>
            prepareScoringInput(unreadable),
          {
            code: "UNREADABLE_DOCUMENT",
          }
        );
      }
    );

    const docx = await loadInput(
      "docx/T14_standard.docx"
    );

    await test(
      "Actual DOCX extraction is available",
      () => {
        assert.ok(
          docx.parsed.text.trim().length > 0
        );
      }
    );

    await test(
      "DOCX quality scoring restriction preserved",
      () => {
        assert.throws(
          () =>
            prepareScoringInput(docx),
          {
            code: "UNRELIABLE_EXTRACTION",
          }
        );
      }
    );

    await test(
      "DOCX NLP coverage remains partial",
      async () => {
        const docxPrepared =
          preprocessResume(docx.parsed);

        const docxAnalysis =
          await analyzePreparedResume(
            docxPrepared
          );

        assert.equal(
          docxAnalysis.coverage.status,
          "partial"
        );

        assert.ok(
          docxAnalysis.warnings.some(
            (warning) =>
              warning.code ===
              "NLP_SOURCE_UNRELIABLE"
          )
        );
      }
    );

    console.log(
      "\nACTUAL PDF NLP ANALYSIS"
    );

    console.log(
      "Sections: " +
        analysis.coverage.sectionCount
    );

    console.log(
      "Tokens: " +
        analysis.coverage.tokenCount
    );

    console.log(
      "Phrase candidates: " +
        analysis.coverage.candidateCount
    );

    console.log(
      "Unique lookup terms: " +
        analysis.coverage.uniqueTermCount
    );

    console.log(
      "Matched terms: " +
        analysis.coverage.matchedTermCount
    );

    console.log(
      "Unmatched terms: " +
        analysis.coverage.unmatchedTermCount
    );

    console.log(
      "Aggregated skill records: " +
        analysis.skills.length
    );

    console.log(
      "Database lookup batches: " +
        analysis.coverage.lookupBatches
    );

    console.log(
      "Coverage: " +
        analysis.coverage.status
    );

    console.log(
      "Initial duration: " +
        initialDuration.toFixed(2) +
        " ms"
    );

    console.log(
      "\nACTUAL PDF PERFORMANCE BENCHMARK"
    );

    const durations: number[] = [];

    for (
      let index = 0;
      index < 5;
      index++
    ) {
      const benchmarkStart =
        performance.now();

      await analyzePreparedResume(
        prepared
      );

      const duration =
        performance.now() -
        benchmarkStart;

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
      "Minimum: " +
        Math.min(...durations).toFixed(2) +
        " ms"
    );

    console.log(
      "Maximum: " +
        Math.max(...durations).toFixed(2) +
        " ms"
    );

    console.log(
      "\n========================================"
    );

    console.log(
      "FINAL NLP INTEGRATION TEST SUMMARY"
    );

    console.log(
      "Total tests: " +
        (passed + failed)
    );

    console.log(
      "Passed: " + passed
    );

    console.log(
      "Failed: " + failed
    );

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
  console.error(
    "NLP integration test failed:",
    error
  );

  process.exitCode = 1;
});