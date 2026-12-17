import assert from "node:assert/strict";

import {
  readFile,
} from "node:fs/promises";

import path from "node:path";

import {
  performance,
} from "node:perf_hooks";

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
  detectPreparedResumeRole,
  assessRoleConfidence,
  rankRoleCandidates,
} from "@/lib/role-detection";

import type {
  RoleCandidateResult,
  RoleDetectionResult,
  RoleSkillRelation,
  RoleCareerLevel,
} from "@/lib/role-detection";

import type {
  DocumentAnalysisResult,
  AggregatedSkillEvidence,
} from "@/lib/nlp";

import {
  runScoring,
} from "@/lib/scoring";

import type {
  ScoreInput,
} from "@/lib/scoring/types";

const DEVELOPMENT_HOST =
  "ep-odd-dew-bdalitxu-pooler.c-8.us-east-2.aws.neon.tech";

const FIXTURE_ROOT = path.join(
  process.cwd(),
  "tests",
  "fixtures",
  "resumes"
);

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

async function loadInput(
  relativePath: string,
  level: RoleCareerLevel =
    "experienced"
): Promise<ScoreInput> {
  const filePath = path.join(
    FIXTURE_ROOT,
    relativePath
  );

  const buffer = await readFile(
    filePath
  );

  const parsed = await extractResumeText(
    buffer,
    path.basename(filePath)
  );

  return {
    parsed,
    level,
    applyingTo: "IN",
    role: null,
    jobAd: "",
  };
}

const emptyTitles: RoleCandidateResult = {
  version: "1.0.0",

  candidates: [],

  coverage: {
    status: "complete",
    evidenceLines: 0,
    phraseCount: 0,
    uniqueTerms: 0,
    matchedTerms: 0,
    unmatchedTerms: 0,
    lookupBatches: 0,
    candidateCount: 0,
    truncated: false,
  },

  warnings: [],
};

function createSyntheticDocument():
  DocumentAnalysisResult {
  const skills: AggregatedSkillEvidence[] =
    ["SQL", "Python", "Power BI"].map(
      (label, index) => ({
        skill: {
          id: "test-skill-" + index,

          source_id: "esco-1.2.1",

          external_id:
            "test-skill-" + index,

          label,

          normalized_label:
            label.toLowerCase(),

          skill_type: "skill",

          reuse_level: null,

          description: null,

          status: "active",

          metadata: {},

          matched_alias: label,

          match_type: "preferred",

          match_priority: 100,
        },

        occurrenceCount: 1,

        contexts: {
          demonstrated: 1,
          listed: 0,
          studied: 0,
          aspirational: 0,
          negated: 0,
          incidental: 0,
          unknown: 0,
        },

        sections: ["projects"],

        strongestContext:
          "demonstrated",

        hasPositiveEvidence: true,

        hasDemonstratedEvidence: true,

        hasNegatedEvidence: false,

        conflictingEvidence: false,

        occurrences: [],
      })
    );

  return {
    version: "1.0.0",

    preprocessingVersion: "1.0.0",

    sections: [],

    skills,

    coverage: {
      status: "complete",
      sectionCount: 1,
      tokenCount: 10,
      candidateCount: 3,
      uniqueTermCount: 3,
      matchedTermCount: 3,
      unmatchedTermCount: 0,
      lookupBatches: 1,
      truncated: false,
    },

    warnings: [],
  };
}

function createSyntheticRelations(
  document: DocumentAnalysisResult
): RoleSkillRelation[] {
  const relations: RoleSkillRelation[] = [];

  for (
    let index = 0;
    index < 40;
    index++
  ) {
    const id =
      "test-occupation-" + index;

    for (const item of document.skills) {
      relations.push({
        occupation: {
          id,

          source_id: "esco-1.2.1",

          external_id: id,

          title:
            "Test Occupation " + index,

          normalized_title:
            "test occupation " + index,

          description: null,

          classification_code: null,

          isco_group: null,

          status: "active",

          metadata: {},
        },

        skillId: item.skill.id,

        relationType: "essential",

        occupationFrequency: 40,

        sourceOccupationCount: 1000,
      });
    }
  }

  return relations;
}

function printDetection(
  label: string,
  result: RoleDetectionResult
): void {
  console.log(
    "\n" + label
  );

  console.log(
    "Career level: " +
      result.careerLevel
  );

  console.log(
    "NLP coverage: " +
      result.document.coverage.status
  );

  console.log(
    "Title coverage: " +
      result.candidates.coverage.status
  );

  console.log(
    "Ranking coverage: " +
      result.ranking.coverage.status
  );

  console.log(
    "Title candidates: " +
      result.candidates.candidates.length
  );

  console.log(
    "Positive skills: " +
      result.ranking.coverage.positiveSkillCount
  );

  console.log(
    "Discovered occupations: " +
      result.ranking.coverage.discoveredOccupationCount
  );

  console.log(
    "Returned occupations: " +
      result.ranking.roles.length
  );

  console.log(
    "Output limited: " +
      result.ranking.coverage.outputLimited
  );

  console.log(
    "Analysis truncated: " +
      result.ranking.coverage.truncated
  );

  console.log(
    "Confidence: " +
      result.confidence.status
  );

  console.log(
    "Primary role: " +
      (
        result.confidence.primaryRole
          ?.occupation.title ??
        "Not assigned"
      )
  );

  console.log(
    "Role recommendations allowed: " +
      result.confidence.allowRoleRecommendations
  );

  console.log(
    "Absolute margin: " +
      result.confidence.absoluteMargin
  );

  console.log(
    "Reasons: " +
      result.confidence.reasons.join("; ")
  );

  console.log("\nTOP OCCUPATIONS");

  result.ranking.roles.slice(
    0,
    5
  ).forEach((role, index) => {
    console.log(
      (index + 1) +
        ". " +
        role.occupation.title +

        " | Source: " +
        role.occupation.source_id +

        " | Score: " +
        role.score +

        " | Title: " +
        role.titleScore +

        " | Skills: " +
        role.skillScore
    );
  });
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
    "\nPOSTING GLOBAL - ROLE INTEGRATION TESTS\n"
  );

  console.log(
    "PASS - Development database safety check"
  );

  try {
    const syntheticDocument =
      createSyntheticDocument();

    const syntheticRelations =
      createSyntheticRelations(
        syntheticDocument
      );

    const syntheticRanking =
      await rankRoleCandidates(
        emptyTitles,
        syntheticDocument,
        "fresher",

        async () => ({
          relations: syntheticRelations,
          truncated: false,
        })
      );

    await test(
      "All synthetic occupations are evaluated",
      () => {
        assert.equal(
          syntheticRanking.coverage
            .evaluatedOccupationCount,
          40
        );

        assert.equal(
          syntheticRanking.coverage
            .rankedOccupationCount,
          40
        );
      }
    );

    await test(
      "Ranked output is limited to 30",
      () => {
        assert.equal(
          syntheticRanking.roles.length,
          30
        );

        assert.equal(
          syntheticRanking.coverage.outputLimited,
          true
        );
      }
    );

    await test(
      "Output limit does not imply incomplete analysis",
      () => {
        assert.equal(
          syntheticRanking.coverage.status,
          "complete"
        );

        assert.equal(
          syntheticRanking.coverage.truncated,
          false
        );
      }
    );

    await test(
      "Equal synthetic occupations remain ambiguous",
      () => {
        const result =
          assessRoleConfidence(
            syntheticRanking
          );

        assert.equal(
          result.status,
          "ambiguous"
        );

        assert.equal(
          result.primaryRole,
          null
        );

        assert.equal(
          result.allowRoleRecommendations,
          false
        );
      }
    );

    await test(
      "Actual relationship truncation blocks confidence",
      async () => {
        const ranking =
          await rankRoleCandidates(
            emptyTitles,
            syntheticDocument,
            "fresher",

            async () => ({
              relations: syntheticRelations,
              truncated: true,
            })
          );

        assert.equal(
          ranking.coverage.status,
          "partial"
        );

        assert.equal(
          ranking.coverage.truncated,
          true
        );

        assert.equal(
          assessRoleConfidence(ranking).status,
          "incomplete"
        );
      }
    );

    await test(
      "Title candidate truncation remains incomplete",
      async () => {
        const titles: RoleCandidateResult = {
          ...emptyTitles,

          coverage: {
            ...emptyTitles.coverage,
            status: "partial",
            truncated: true,
          },
        };

        const ranking =
          await rankRoleCandidates(
            titles,
            syntheticDocument,
            "fresher",

            async () => ({
              relations: syntheticRelations,
              truncated: false,
            })
          );

        assert.equal(
          ranking.coverage.status,
          "partial"
        );
      }
    );

    const input = await loadInput(
      "single-column/T01_standard.pdf"
    );

    const prepared =
      preprocessResume(input.parsed);

    const before = JSON.stringify(
      prepared
    );

    const qualityBefore =
      await runScoring(input);

    const initialStart =
      performance.now();

    const experienced =
      await detectPreparedResumeRole(
        prepared,
        "experienced"
      );

    const initialDuration =
      performance.now() - initialStart;

    printDetection(
      "STANDARD PDF - EXPERIENCED",
      experienced
    );

    await test(
      "Actual PDF preprocessing succeeds",
      () => {
        assert.ok(
          prepared.sections.length > 0
        );
      }
    );

    await test(
      "Actual PDF NLP produces skill evidence",
      () => {
        assert.ok(
          experienced.document.skills.length > 0
        );
      }
    );

    await test(
      "Actual PDF title candidates are identified",
      () => {
        assert.ok(
          experienced.candidates.candidates.length > 0
        );
      }
    );

    await test(
      "Actual PDF occupations are ranked",
      () => {
        assert.ok(
          experienced.ranking.roles.length > 0
        );
      }
    );

    await test(
      "Actual PDF coverage counts are consistent",
      () => {
        const coverage =
          experienced.ranking.coverage;

        assert.equal(
          coverage.returnedOccupationCount,
          experienced.ranking.roles.length
        );

        assert.ok(
          coverage.discoveredOccupationCount >=
            coverage.returnedOccupationCount
        );

        assert.equal(
          coverage.evaluatedOccupationCount,
          coverage.discoveredOccupationCount
        );
      }
    );

    await test(
      "Occupation scores remain bounded",
      () => {
        for (
          const role of experienced.ranking.roles
        ) {
          assert.ok(role.score > 0);
          assert.ok(role.score <= 100);
          assert.ok(role.titleScore <= 85);
          assert.ok(role.skillScore <= 15);
        }
      }
    );

    await test(
      "Role recommendations require high confidence",
      () => {
        assert.equal(
          experienced.confidence
            .allowRoleRecommendations,

          experienced.confidence.status ===
            "high"
        );
      }
    );

    const fresher =
      await detectPreparedResumeRole(
        prepared,
        "fresher",
        {
          document:
            experienced.document,
        }
      );

    printDetection(
      "STANDARD PDF - FRESHER",
      fresher
    );

    await test(
      "Fresher career level is preserved",
      () => {
        assert.equal(
          fresher.careerLevel,
          "fresher"
        );

        assert.equal(
          fresher.ranking.careerLevel,
          "fresher"
        );
      }
    );

    await test(
      "Fresher score limits are respected",
      () => {
        for (const role of fresher.ranking.roles) {
          assert.ok(role.score <= 100);
          assert.ok(role.titleScore <= 75);
          assert.ok(role.skillScore <= 25);
        }
      }
    );

    await test(
      "Existing NLP result is reused",
      async () => {
        const result =
          await detectPreparedResumeRole(
            prepared,
            "experienced",
            {
              document:
                experienced.document,

              vocabularyLookup:
                async () => {
                  throw new Error(
                    "Unexpected duplicate NLP lookup."
                  );
                },
            }
          );

        assert.equal(
          result.document,
          experienced.document
        );

        assert.deepEqual(
          result.ranking,
          experienced.ranking
        );
      }
    );

    await test(
      "Complete role detection is deterministic",
      async () => {
        const repeated =
          await detectPreparedResumeRole(
            prepared,
            "experienced"
          );

        assert.deepEqual(
          repeated,
          experienced
        );
      }
    );

    await test(
      "Role detection does not mutate prepared resume",
      () => {
        assert.equal(
          JSON.stringify(prepared),
          before
        );
      }
    );

    await test(
      "Existing ATS quality score remains unchanged",
      async () => {
        const qualityAfter =
          await runScoring(input);

        assert.equal(
          qualityAfter.total,
          qualityBefore.total
        );

        assert.deepEqual(
          qualityAfter.modules,
          qualityBefore.modules
        );

        assert.deepEqual(
          qualityAfter.caps,
          qualityBefore.caps
        );
      }
    );

    await test(
      "Unreliable overlapping PDF blocks role identification",
      async () => {
        const invalidInput =
          await loadInput(
            "invalid/T12_overlapping_text.pdf"
          );

        const invalidPrepared =
          preprocessResume(
            invalidInput.parsed
          );

        const result =
          await detectPreparedResumeRole(
            invalidPrepared,
            "experienced"
          );

        assert.equal(
          result.confidence.status,
          "incomplete"
        );

        assert.equal(
          result.confidence.primaryRole,
          null
        );

        assert.equal(
          result.confidence
            .allowRoleRecommendations,
          false
        );
      }
    );

    await test(
      "Image-only PDF cannot receive a confident role",
      async () => {
        const invalidInput =
          await loadInput(
            "invalid/T13_image_only.pdf"
          );

        const invalidPrepared =
          preprocessResume(
            invalidInput.parsed
          );

        const result =
          await detectPreparedResumeRole(
            invalidPrepared,
            "experienced"
          );

        assert.equal(
          result.confidence.primaryRole,
          null
        );

        assert.equal(
          result.confidence
            .allowRoleRecommendations,
          false
        );

        assert.ok(
          result.confidence.status ===
            "incomplete" ||

          result.confidence.status ===
            "insufficient"
        );
      }
    );

    await test(
      "DOCX unverified physical layout blocks confident role",
      async () => {
        const docxInput =
          await loadInput(
            "docx/T14_standard.docx"
          );

        const docxPrepared =
          preprocessResume(
            docxInput.parsed
          );

        const result =
          await detectPreparedResumeRole(
            docxPrepared,
            "experienced"
          );

        assert.equal(
          result.confidence.status,
          "incomplete"
        );

        assert.equal(
          result.confidence.primaryRole,
          null
        );

        assert.equal(
          result.confidence
            .allowRoleRecommendations,
          false
        );
      }
    );

    await test(
      "NLP warning objects become warning strings",
      async () => {
        const document: DocumentAnalysisResult = {
          ...experienced.document,

          warnings: [
            ...experienced.document.warnings,

            {
              code: "TEST_WARNING",
              message: "Integration warning test.",
            },
          ],
        };

        const result =
          await detectPreparedResumeRole(
            prepared,
            "experienced",
            { document }
          );

        assert.ok(
          result.warnings.includes(
            "TEST_WARNING: Integration warning test."
          )
        );

        assert.ok(
          result.warnings.every(
            (warning) =>
              typeof warning === "string"
          )
        );
      }
    );

    await test(
      "Partial NLP evidence prevents confident role",
      async () => {
        const document: DocumentAnalysisResult = {
          ...experienced.document,

          coverage: {
            ...experienced.document.coverage,

            status: "partial",
          },
        };

        const result =
          await detectPreparedResumeRole(
            prepared,
            "experienced",
            { document }
          );

        assert.equal(
          result.confidence.status,
          "incomplete"
        );

        assert.equal(
          result.confidence
            .allowRoleRecommendations,
          false
        );
      }
    );

    await test(
      "Unsupported career level is rejected",
      async () => {
        await assert.rejects(
          () =>
            detectPreparedResumeRole(
              prepared,
              "invalid" as RoleCareerLevel
            ),

          /Unsupported role detection career level/
        );
      }
    );

    await test(
      "Standalone NLP analysis agrees with orchestration",
      async () => {
        const document =
          await analyzePreparedResume(
            prepared
          );

        assert.deepEqual(
          document,
          experienced.document
        );
      }
    );

    console.log(
      "\nROLE DETECTION PERFORMANCE"
    );

    console.log(
      "Initial execution: " +
        initialDuration.toFixed(2) +
        " ms"
    );

    const durations: number[] = [];

    for (
      let index = 0;
      index < 5;
      index++
    ) {
      const start =
        performance.now();

      await detectPreparedResumeRole(
        prepared,
        "experienced"
      );

      const duration =
        performance.now() - start;

      durations.push(duration);

      console.log(
        "Full run " +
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
      "Average full execution: " +
        average.toFixed(2) +
        " ms"
    );

    const reusedDurations: number[] = [];

    for (
      let index = 0;
      index < 3;
      index++
    ) {
      const start =
        performance.now();

      await detectPreparedResumeRole(
        prepared,
        "experienced",
        {
          document:
            experienced.document,
        }
      );

      const duration =
        performance.now() - start;

      reusedDurations.push(duration);

      console.log(
        "Reused NLP run " +
          (index + 1) +
          ": " +
          duration.toFixed(2) +
          " ms"
      );
    }

    const reusedAverage =
      reusedDurations.reduce(
        (sum, value) => sum + value,
        0
      ) / reusedDurations.length;

    console.log(
      "Average reused NLP execution: " +
        reusedAverage.toFixed(2) +
        " ms"
    );

    console.log(
      "\nEXISTING ATS QUALITY SCORE"
    );

    console.log(
      "Quality score: " +
        qualityBefore.total
    );

    console.log(
      "\n========================================"
    );

    console.log(
      "ROLE INTEGRATION TEST SUMMARY"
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
  console.error(error);
  process.exitCode = 1;
});