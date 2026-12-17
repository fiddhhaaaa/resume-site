import assert from "node:assert/strict";

import { readFile } from "node:fs/promises";

import path from "node:path";

import { performance } from "node:perf_hooks";

import { knowledgeDb } from "@/lib/db";

import {
  extractResumeText,
} from "@/lib/parsers";

import {
  preprocessResume,
} from "@/lib/preprocessing";

import {
  analyzePreparedResume,
} from "@/lib/nlp";

import {
  analyzePreparedResumeSkills,
  assessDetectedOccupation,
} from "@/lib/skill-classification";

import type {
  ResumeSkillAnalysisResult,
} from "@/lib/skill-classification";

import {
  runScoring,
} from "@/lib/scoring";

import type {
  ScoreInput,
} from "@/lib/scoring/types";

let passed = 0;
let failed = 0;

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

function assertDevelopmentDatabase(): void {
  const url = process.env.DATABASE_URL;

  assert.ok(
    url,
    "DATABASE_URL is missing."
  );

  assert.equal(
    new URL(url).hostname,

    "ep-odd-dew-bdalitxu-pooler.c-8.us-east-2.aws.neon.tech",

    "Integration tests must use the development database."
  );
}

async function loadFixture(
  relativePath: string
) {
  const filename =
    path.join(
      process.cwd(),
      "tests",
      "fixtures",
      "resumes",
      relativePath
    );

  const buffer =
    await readFile(filename);

  const parsed =
    await extractResumeText(
      buffer,
      path.basename(filename)
    );

  return preprocessResume(parsed);
}

function printAnalysis(
  name: string,

  result: ResumeSkillAnalysisResult
): void {
  console.log("\n" + name);

  console.log(
    "Career level: " +
      result.careerLevel
  );

  console.log(
    "Coverage: " +
      result.coverage.status
  );

  console.log(
    "Role confidence: " +
      result.detection.confidence.status
  );

  console.log(
    "Primary role: " +
      (
        result.detection.confidence
          .primaryRole?.occupation.title ??
        "Unresolved"
      )
  );

  console.log(
    "Recognized skill records: " +
      result.classification.skills.length
  );

  console.log(
    "Classified records: " +
      result.classification.coverage
        .classifiedSkillCount
  );

  console.log(
    "Unclassified records: " +
      result.classification.coverage
        .unclassifiedSkillCount
  );

  console.log(
    "Positive skill records: " +
      result.classification.coverage
        .positiveSkillCount
  );

  console.log(
    "Demonstrated skill records: " +
      result.classification.coverage
        .demonstratedSkillCount
  );

  console.log(
    "Occupational assessment: " +
      result.assessment.status
  );

  console.log(
    "Role recommendations allowed: " +
      result.coverage
        .allowRoleRecommendations
  );

  console.log(
    "Potential gaps: " +
      result.assessment.summary
        .potentialGapCount
  );

  console.log("\nSKILL CATEGORIES");

  for (
    const category of
      result.classification.categories
  ) {
    console.log(
      category.label +
        ": " +
        category.skillCount
    );
  }

  console.log("\nRECOGNIZED SKILLS");

  for (
    const item of
      result.classification.skills
  ) {
    console.log(
      item.skill.label +

      " | " +

      item.classification.categoryLabel +

      " | " +

      item.strongestContext +

      " | Weight: " +

      item.evidenceWeight
    );
  }
}

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - SKILL INTEGRATION TESTS\n"
  );

  assertDevelopmentDatabase();

  passed++;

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
    const prepared =
      await loadFixture(
        "single-column/T01_standard.pdf"
      );

    const scoreInput: ScoreInput = {
      parsed: prepared.original,

      level: "experienced",

      applyingTo: "IN",

      role: null,

      jobAd: "",
    };

    const qualityBefore =
      await runScoring(scoreInput);

    const initialStart =
      performance.now();

    const experienced =
      await analyzePreparedResumeSkills(
        prepared,
        "experienced"
      );

    const initialDuration =
      performance.now() -
      initialStart;

    await test(
      "Integrated analysis returns a version",
      () => {
        assert.ok(experienced.version);
      }
    );

    await test(
      "Experienced career level is preserved",
      () => {
        assert.equal(
          experienced.careerLevel,
          "experienced"
        );

        assert.equal(
          experienced.classification
            .careerLevel,
          "experienced"
        );
      }
    );

    await test(
      "Real PDF NLP analysis is complete",
      () => {
        assert.equal(
          experienced.detection.document
            .coverage.status,

          "complete"
        );
      }
    );

    await test(
      "Real PDF role ranking is available",
      () => {
        assert.ok(
          experienced.detection.ranking
            .roles.length > 0
        );
      }
    );

    await test(
      "Real PDF skill classification is available",
      () => {
        assert.ok(
          experienced.classification
            .skills.length > 0
        );
      }
    );

    await test(
      "Skill classification counts are consistent",
      () => {
        const coverage =
          experienced.classification.coverage;

        assert.equal(
          coverage.classifiedSkillCount +

          coverage.unclassifiedSkillCount,

          coverage.processedSkillCount
        );
      }
    );

    await test(
      "Category totals match recognized skill records",
      () => {
        const total =
          experienced.classification
            .categories.reduce(
              (sum, category) =>
                sum + category.skillCount,

              0
            );

        assert.equal(
          total,

          experienced.classification
            .skills.length
        );
      }
    );

    await test(
      "Original skill identifiers are preserved",
      () => {
        for (
          const item of
            experienced.classification.skills
        ) {
          assert.equal(
            item.skill.id,

            item.classification.skillId
          );

          assert.equal(
            item.skill.source_id,

            item.classification.sourceId
          );
        }
      }
    );

    await test(
      "Evidence weights remain bounded",
      () => {
        assert.ok(
          experienced.classification
            .skills.every(
              (item) =>
                item.evidenceWeight >= 0 &&

                item.evidenceWeight <= 1
            )
        );
      }
    );

    await test(
      "Unverified skill gaps remain disabled",
      () => {
        assert.equal(
          experienced.assessment.summary
            .potentialGapCount,

          0
        );
      }
    );

    await test(
      "Uncertain role cannot permit recommendations",
      () => {
        if (
          experienced.detection.confidence
            .status !== "high"
        ) {
          assert.equal(
            experienced.coverage
              .allowRoleRecommendations,

            false
          );

          assert.equal(
            experienced.assessment.status,

            "role-uncertain"
          );
        }
      }
    );

    await test(
      "Warnings are deduplicated",
      () => {
        assert.equal(
          new Set(
            experienced.warnings
          ).size,

          experienced.warnings.length
        );
      }
    );

    const document =
      experienced.detection.document;

    const fresher =
      await analyzePreparedResumeSkills(
        prepared,
        "fresher",
        {
          document,
        }
      );

    await test(
      "Fresher career level is preserved",
      () => {
        assert.equal(
          fresher.careerLevel,

          "fresher"
        );

        assert.equal(
          fresher.classification
            .careerLevel,

          "fresher"
        );
      }
    );

    await test(
      "Existing NLP document is reused",
      () => {
        assert.equal(
          fresher.detection.document,

          document
        );
      }
    );

    await test(
      "Career level does not change recognized skill identifiers",
      () => {
        const experiencedIds =
          experienced.classification
            .skills.map(
              (item) => item.skill.id
            ).sort();

        const fresherIds =
          fresher.classification
            .skills.map(
              (item) => item.skill.id
            ).sort();

        assert.deepEqual(
          experiencedIds,

          fresherIds
        );
      }
    );

    await test(
      "Reused NLP avoids vocabulary lookup",
      async () => {
        let vocabularyCalls = 0;

        await analyzePreparedResumeSkills(
          prepared,

          "experienced",

          {
            document,

            vocabularyLookup:
              async () => {
                vocabularyCalls++;

                throw new Error(
                  "Unexpected vocabulary lookup."
                );
              },
          }
        );

        assert.equal(
          vocabularyCalls,

          0
        );
      }
    );

    await test(
      "Ambiguous role skips profile lookup",
      async () => {
        let profileCalls = 0;

        const uncertainDetection = {
          ...experienced.detection,

          confidence: {
            ...experienced.detection
              .confidence,

            status: "ambiguous" as const,

            primaryRole: null,

            allowRoleRecommendations:
              false,
          },
        };

        const assessment =
          await assessDetectedOccupation(
            uncertainDetection,

            experienced.classification,

            async () => {
              profileCalls++;

              return null;
            }
          );

        assert.equal(profileCalls, 0);

        assert.equal(
          assessment.status,

          "role-uncertain"
        );

        assert.equal(
          assessment.allowRecommendations,

          false
        );
      }
    );

    await test(
      "Incomplete NLP blocks occupational recommendations",
      async () => {
        const partialDocument = {
          ...document,

          coverage: {
            ...document.coverage,

            status: "partial" as const,

            truncated: true,
          },
        };

        const result =
          await analyzePreparedResumeSkills(
            prepared,

            "experienced",

            {
              document: partialDocument,
            }
          );

        assert.equal(
          result.coverage.status,

          "partial"
        );

        assert.equal(
          result.coverage
            .allowRoleRecommendations,

          false
        );
      }
    );

    const unreliableFixtures = [
      "invalid/T12_overlapping_text.pdf",

      "invalid/T13_image_only.pdf",

      "docx/T14_standard.docx",
    ];

    for (
      const filename of
        unreliableFixtures
    ) {
      await test(
        "Unreliable source blocks recommendations: " +
          filename,

        async () => {
          const input =
            await loadFixture(filename);

          const result =
            await analyzePreparedResumeSkills(
              input,

              "experienced"
            );

          assert.equal(
            result.coverage
              .allowRoleRecommendations,

            false
          );

          assert.equal(
            result.coverage.status,

            "partial"
          );
        }
      );
    }

    const before =
      JSON.stringify([
        prepared,
        document,
      ]);

    const repeated =
      await analyzePreparedResumeSkills(
        prepared,

        "experienced",

        {
          document,
        }
      );

    await test(
      "Integrated analysis is deterministic",
      () => {
        assert.deepEqual(
          repeated,

          experienced
        );
      }
    );

    await test(
      "Integrated analysis does not mutate inputs",
      () => {
        assert.equal(
          JSON.stringify([
            prepared,
            document,
          ]),

          before
        );
      }
    );

    await test(
      "Independent NLP analysis remains compatible",
      async () => {
        const independent =
          await analyzePreparedResume(
            prepared
          );

        assert.deepEqual(
          independent,

          document
        );
      }
    );

    await test(
      "Unsupported career level is rejected",
      async () => {
        await assert.rejects(
          () =>
            analyzePreparedResumeSkills(
              prepared,

              "invalid" as "experienced"
            ),

          /Unsupported skill analysis career level/
        );
      }
    );

    const qualityAfter =
      await runScoring(scoreInput);

    await test(
      "Existing ATS quality score remains unchanged",
      () => {
        assert.deepEqual(
          qualityAfter,

          qualityBefore
        );
      }
    );

    printAnalysis(
      "EXPERIENCED RESUME ANALYSIS",

      experienced
    );

    printAnalysis(
      "FRESHER RESUME ANALYSIS",

      fresher
    );

    console.log(
      "\nQUALITY SCORE REGRESSION"
    );

    console.log(
      "Before: " +
        qualityBefore.total
    );

    console.log(
      "After: " +
        qualityAfter.total
    );

    console.log(
      "\nINTEGRATED PERFORMANCE"
    );

    console.log(
      "Initial full analysis: " +
        initialDuration.toFixed(2) +
        " ms"
    );

    const durations: number[] = [];

    for (
      let index = 0;
      index < 3;
      index++
    ) {
      const start =
        performance.now();

      await analyzePreparedResumeSkills(
        prepared,

        "experienced",

        {
          document,
        }
      );

      const duration =
        performance.now() - start;

      durations.push(duration);

      console.log(
        "Reused NLP run " +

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
      "Average reused NLP analysis: " +

        average.toFixed(2) +

        " ms"
    );

    console.log(
      "\nSKILL INTEGRATION TEST SUMMARY"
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

    if (failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    await sql.end();
  }
}

main().catch(
  (error) => {
    console.error(error);

    process.exitCode = 1;
  }
);