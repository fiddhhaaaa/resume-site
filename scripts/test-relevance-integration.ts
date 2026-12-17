import assert from "node:assert/strict";

import {
  readFile,
} from "node:fs/promises";

import path from "node:path";

import {
  performance,
} from "node:perf_hooks";

import {
  extractResumeText,
} from "@/lib/parsers";

import { knowledgeDb } from "@/lib/db";

import {
  runScoring,
} from "@/lib/scoring";

import {
  analyzePreparedResumeSkills,
} from "@/lib/skill-classification";

import {
  OCCUPATIONAL_INTEGRATION_VERSION,
  createAutomaticScoringInput,
  createUnavailableOccupationalReport,
  createAutomaticRelevanceCompatibility,
  runIntegratedScoring,
} from "@/lib/scoring/occupational";

import type {
  IntegratedCheckResult,
} from "@/lib/scoring/occupational";

import type {
  ScoreInput,
} from "@/lib/scoring/types";

import type {
  ResumeSkillAnalysisResult,
} from "@/lib/skill-classification";

let passed = 0;
let failed = 0;

async function test(
  name: string,

  run: () => void | Promise<void>
): Promise<void> {
  try {
    await run();

    passed++;

    console.log(
      "PASS - " + name
    );
  } catch (error) {
    failed++;

    console.error(
      "FAIL - " + name
    );

    console.error(error);
  }
}

// --------------------------------------------------
// DEVELOPMENT DATABASE SAFETY
// --------------------------------------------------

function assertDevelopmentDatabase(): void {
  const databaseUrl =
    process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL is missing."
    );
  }

  const hostname =
    new URL(databaseUrl).hostname;

  const expected =
    "ep-odd-dew-bdalitxu-pooler.c-8.us-east-2.aws.neon.tech";

  if (hostname !== expected) {
    throw new Error(
      "Integration tests require the development database."
    );
  }
}

// --------------------------------------------------
// RESUME FIXTURE
// --------------------------------------------------

async function loadInput(
  relativePath: string,

  level: ScoreInput["level"] =
    "experienced"
): Promise<ScoreInput> {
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

  return {
    parsed,

    level,

    applyingTo: "IN",

    role: null,

    jobAd: "",
  };
}

// --------------------------------------------------
// QUALITY INDEPENDENCE
// --------------------------------------------------

function assertQualityUnchanged(
  input: ScoreInput,

  integrated: IntegratedCheckResult
): void {
  const original =
    runScoring(
      createAutomaticScoringInput(
        input
      )
    );

  assert.equal(
    integrated.total,

    original.total
  );

  assert.equal(
    integrated.rawTotal,

    original.rawTotal
  );

  assert.equal(
    integrated.band,

    original.band
  );

  assert.deepEqual(
    integrated.modules,

    original.modules
  );

  assert.deepEqual(
    integrated.topIssues,

    original.topIssues
  );

  assert.deepEqual(
    integrated.caps,

    original.caps
  );

  assert.deepEqual(
    integrated.structure,

    original.structure
  );

  assert.deepEqual(
    integrated.quality,

    original.quality
  );

  assert.deepEqual(
    integrated.qualityPreview,

    original.qualityPreview
  );
}

// --------------------------------------------------
// MAIN TEST EXECUTION
// --------------------------------------------------

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - RELEVANCE INTEGRATION TESTS\n"
  );

  assertDevelopmentDatabase();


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
    const input =
      await loadInput(
        "single-column/T01_standard.pdf"
      );

    const before =
      JSON.stringify(input);

    let analysisCalls = 0;

    let capturedAnalysis:
      ResumeSkillAnalysisResult | null =
        null;

    const start =
      performance.now();

    const experienced =
      await runIntegratedScoring(
        input,

        {
          analyzer: async (
            prepared,

            level,

            options
          ) => {
            analysisCalls++;

            const result =
              await analyzePreparedResumeSkills(
                prepared,

                level,

                options
              );

            capturedAnalysis = result;

            return result;
          },
        }
      );

    const experiencedDuration =
      performance.now() - start;

    if (!capturedAnalysis) {
      throw new Error(
        "Occupational analysis was not captured."
      );
    }

    const reusableAnalysis =
      capturedAnalysis as ResumeSkillAnalysisResult;

    await test(
      "Integration version exists",

      () => {
        assert.ok(
          OCCUPATIONAL_INTEGRATION_VERSION
        );
      }
    );

    await test(
      "Automatic scoring removes legacy target role",

      () => {
        const result =
          createAutomaticScoringInput({
            ...input,

            role: "legacy-role",
          });

        assert.equal(
          result.role,

          null
        );
      }
    );

    await test(
      "Automatic scoring removes job description",

      () => {
        const result =
          createAutomaticScoringInput({
            ...input,

            jobAd:
              "Example job description",
          });

        assert.equal(
          result.jobAd,

          ""
        );
      }
    );

    await test(
      "Automatic scoring preserves career level and market",

      () => {
        const result =
          createAutomaticScoringInput(
            input
          );

        assert.equal(
          result.level,

          input.level
        );

        assert.equal(
          result.applyingTo,

          input.applyingTo
        );
      }
    );

    await test(
      "Occupational analysis runs exactly once",

      () => {
        assert.equal(
          analysisCalls,

          1
        );
      }
    );

    await test(
      "Live occupational analysis completes",

      () => {
        assert.equal(
          experienced.occupational.status,

          "completed"
        );
      }
    );

    await test(
      "Experienced quality score remains unchanged",

      () => {
        assertQualityUnchanged(
          input,

          experienced
        );
      }
    );

    await test(
      "Integrated relevance result exists",

      () => {
        assert.ok(
          experienced.occupational.relevance
        );
      }
    );

    await test(
      "Integrated recommendations exist",

      () => {
        assert.ok(
          experienced.occupational
            .recommendations
        );
      }
    );

    await test(
      "Overall occupational score remains unavailable",

      () => {
        assert.equal(
          experienced.occupational
            .relevance?.score,

          null
        );
      }
    );

    await test(
      "Legacy relevance score remains unavailable",

      () => {
        assert.equal(
          experienced.relevance?.score,

          null
        );
      }
    );

    await test(
      "Legacy relevance compatibility mode is none",

      () => {
        assert.equal(
          createAutomaticRelevanceCompatibility()
            .mode,

          "none"
        );
      }
    );

    await test(
      "Confirmed skill gaps remain disabled",

      () => {
        assert.equal(
          reusableAnalysis.assessment
            .summary.potentialGapCount,

          0
        );
      }
    );

    await test(
      "Uncertain roles do not generate occupational recommendations",

      () => {
        if (
          reusableAnalysis.detection
            .confidence.status !== "high"
        ) {
          assert.ok(
            experienced.occupational
              .recommendations
              ?.recommendations.every(
                (item) =>
                  !item.occupationSpecific
              )
          );
        }
      }
    );

    await test(
      "Original scoring input remains unchanged",

      () => {
        assert.equal(
          JSON.stringify(input),

          before
        );
      }
    );

    await test(
      "Raw NLP document is not included in occupational report",

      () => {
        assert.equal(
          "document" in
            experienced.occupational,

          false
        );

        assert.equal(
          "detection" in
            experienced.occupational,

          false
        );

        assert.equal(
          "classification" in
            experienced.occupational,

          false
        );
      }
    );

    const reused =
      await runIntegratedScoring(
        input,

        {
          analyzer: async () =>
            reusableAnalysis,
        }
      );

    await test(
      "Reused occupational analysis produces identical results",

      () => {
        assert.deepEqual(
          reused,

          experienced
        );
      }
    );

    const failedAnalysis =
      await runIntegratedScoring(
        input,

        {
          analyzer: async () => {
            throw new Error(
              "Simulated occupational database failure."
            );
          },
        }
      );

    await test(
      "Occupational failure produces unavailable status",

      () => {
        assert.equal(
          failedAnalysis.occupational
            .status,

          "unavailable"
        );
      }
    );

    await test(
      "Occupational failure preserves quality report",

      () => {
        assertQualityUnchanged(
          input,

          failedAnalysis
        );
      }
    );

    await test(
      "Occupational failure exposes no private error details",

      () => {
        assert.equal(
          JSON.stringify(
            failedAnalysis.occupational
          ).includes(
            "Simulated occupational database failure."
          ),

          false
        );
      }
    );

    await test(
      "Unavailable analysis has no fabricated relevance or recommendations",

      () => {
        const result =
          createUnavailableOccupationalReport();

        assert.equal(
          result.relevance,

          null
        );

        assert.equal(
          result.recommendations,

          null
        );
      }
    );

    const fresherInput: ScoreInput = {
      ...input,

      level: "fresher",
    };

    const fresherStart =
      performance.now();

    const fresher =
      await runIntegratedScoring(
        fresherInput,

        {
          analysisOptions: {
            document:
              reusableAnalysis.detection
                .document,
          },
        }
      );

    const fresherDuration =
      performance.now() - fresherStart;

    await test(
      "Fresher occupational analysis completes",

      () => {
        assert.equal(
          fresher.occupational.status,

          "completed"
        );
      }
    );

    await test(
      "Fresher career level is preserved",

      () => {
        assert.equal(
          fresher.occupational
            .relevance?.careerLevel,

          "fresher"
        );
      }
    );

    await test(
      "Fresher quality score remains unchanged",

      () => {
        assertQualityUnchanged(
          fresherInput,

          fresher
        );
      }
    );

    await test(
      "Fresher overall relevance score remains unavailable",

      () => {
        assert.equal(
          fresher.occupational
            .relevance?.score,

          null
        );
      }
    );

    const mismatched =
      await runIntegratedScoring(
        fresherInput,

        {
          analyzer: async () =>
            reusableAnalysis,
        }
      );

    await test(
      "Mismatched occupational career level is rejected safely",

      () => {
        assert.equal(
          mismatched.occupational
            .status,

          "unavailable"
        );

        assertQualityUnchanged(
          fresherInput,

          mismatched
        );
      }
    );

    const ambiguous =
      structuredClone(
        reusableAnalysis
      );

    ambiguous.detection.confidence
      .status = "ambiguous";

    ambiguous.detection.confidence
      .primaryRole = null;

    ambiguous.detection.confidence
      .allowRoleRecommendations = false;

    ambiguous.coverage
      .allowRoleRecommendations = false;

    const ambiguousResult =
      await runIntegratedScoring(
        input,

        {
          analyzer: async () =>
            ambiguous,
        }
      );

    await test(
      "Ambiguous occupation blocks numeric relevance",

      () => {
        assert.equal(
          ambiguousResult.occupational
            .relevance?.score,

          null
        );
      }
    );

    await test(
      "Ambiguous occupation blocks personalized skill recommendations",

      () => {
        const recommendations =
          ambiguousResult.occupational
            .recommendations;

        assert.ok(
          recommendations
        );

        assert.ok(
          recommendations.recommendations
            .every(
              (item) =>
                !item.occupationSpecific
            )
        );
      }
    );

    const invalidFixtures = [
      "invalid/T12_overlapping_text.pdf",

      "invalid/T13_image_only.pdf",

      "docx/T14_standard.docx",
    ];

    for (
      const fixture of invalidFixtures
    ) {
      await test(
        "Unreliable resume blocks analysis: " +
          fixture,

        async () => {
          const invalidInput =
            await loadInput(
              fixture
            );

          let calls = 0;

          await assert.rejects(
            () =>
              runIntegratedScoring(
                invalidInput,

                {
                  analyzer: async () => {
                    calls++;

                    return reusableAnalysis;
                  },
                }
              )
          );

          assert.equal(
            calls,

            0
          );
        }
      );
    }

    console.log(
      "\nLIVE INTEGRATION RESULTS"
    );

    for (
      const result of [
        experienced,

        fresher,
      ]
    ) {
      console.log(
        JSON.stringify(
          {
            careerLevel:
              result.occupational
                .relevance?.careerLevel,

            qualityScore:
              result.total,

            occupationalStatus:
              result.occupational.status,

            relevanceStatus:
              result.occupational
                .relevance?.status,

            relevanceScore:
              result.occupational
                .relevance?.score,

            occupation:
              result.occupational
                .relevance?.occupationTitle,

            recommendationStatus:
              result.occupational
                .recommendations?.status,

            recommendationCount:
              result.occupational
                .recommendations
                ?.recommendations.length,
          },

          null,

          2
        )
      );
    }

    console.log(
      "\nExperienced integration duration: " +
        experiencedDuration.toFixed(2) +
        " ms"
    );

    console.log(
      "Fresher integration duration: " +
        fresherDuration.toFixed(2) +
        " ms"
    );
  } finally {
    await sql.end();
  }
}

main()
  .catch((error) => {
    failed++;

    console.error(
      "Integration execution failed."
    );

    console.error(error);
  })
  .finally(() => {
    console.log(
      "\n========================================"
    );

    console.log(
      "RELEVANCE INTEGRATION TEST SUMMARY"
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
  });