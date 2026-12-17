import assert from "node:assert/strict";

import { performance } from "node:perf_hooks";

import { knowledgeDb } from "@/lib/db";

import {
  findOccupations,
  getOccupationProfile,
} from "@/lib/knowledge";

import {
  analyzeResumeDocument,
} from "@/lib/nlp";

import {
  calculateSkillImportance,
  classifyDocumentSkillsWithHierarchy,
  assessOccupationProfile,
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
    "Live tests must use the development database."
  );
}

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - LIVE SKILL IMPORTANCE TESTS\n"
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
    const escoMatches =
      await findOccupations(
        "data analyst",
        {
          sourceId: "esco-1.2.1",
        }
      );

    const onetMatches =
      await findOccupations(
        "data scientists",
        {
          sourceId: "onet-31.0",
        }
      );

    await test(
      "ESCO occupation fixture exists",
      () => {
        assert.ok(escoMatches.length > 0);
      }
    );

    await test(
      "O*NET occupation fixture exists",
      () => {
        assert.ok(onetMatches.length > 0);
      }
    );

    if (
      escoMatches.length === 0 ||
      onetMatches.length === 0
    ) {
      throw new Error(
        "Required occupation fixtures are unavailable."
      );
    }

    const escoProfile =
      await getOccupationProfile(
        escoMatches[0].id
      );

    const onetProfile =
      await getOccupationProfile(
        onetMatches[0].id
      );

    assert.ok(escoProfile);
    assert.ok(onetProfile);

    await test(
      "ESCO occupational skills exist",
      () => {
        assert.ok(
          escoProfile.skills.length > 0
        );
      }
    );

    await test(
      "O*NET occupational ratings exist",
      () => {
        assert.ok(
          onetProfile.ratings.length > 0
        );
      }
    );

    const escoImportance =
      escoProfile.skills.map(
        (skill) =>
          calculateSkillImportance(
            skill,
            escoProfile.ratings,
            escoProfile.occupation.id
          )
      );

    const onetImportance =
      onetProfile.skills.map(
        (skill) =>
          calculateSkillImportance(
            skill,
            onetProfile.ratings,
            onetProfile.occupation.id
          )
      );

    await test(
      "ESCO essential skills are recognized",
      () => {
        assert.ok(
          escoImportance.some(
            (item) =>
              item.level === "essential"
          )
        );
      }
    );

    await test(
      "ESCO relationships do not fabricate numeric ratings",
      () => {
        assert.ok(
          escoImportance.every(
            (item) =>
              item.normalizedImportance === null
          )
        );
      }
    );

    await test(
      "O*NET importance ratings are recognized",
      () => {
        assert.ok(
          onetImportance.some(
            (item) =>
              item.method === "onet-rating"
          )
        );
      }
    );

    await test(
      "Normalized ratings remain within bounds",
      () => {
        for (const item of onetImportance) {
          if (
            item.normalizedImportance !== null
          ) {
            assert.ok(
              item.normalizedImportance >= 0 &&
              item.normalizedImportance <= 100
            );
          }
        }
      }
    );

    await test(
      "O*NET software relationships are recognized",
      () => {
        assert.ok(
          onetImportance.some(
            (item) =>
              item.method === "onet-software"
          )
        );
      }
    );

    const document =
      await analyzeResumeDocument([
        {
          id: "skills",

          heading: "Skills",

          sourceSection: "skills",

          lineIndices: [1],

          section: "skills",

          text:
            "Python, SQL, Microsoft Excel, Power BI, data analysis, statistics, communication",
        },

        {
          id: "experience",

          heading: "Experience",

          sourceSection: "experience",

          lineIndices: [2],

          section: "experience",

          text:
            "Developed analytical reports using SQL and Python.",
        },
      ]);

    const classification =
      await classifyDocumentSkillsWithHierarchy(
        document,
        "experienced"
      );

    await test(
      "Live NLP skill classification is available",
      () => {
        assert.ok(
          classification.skills.length > 0
        );
      }
    );

    const escoAssessment =
      assessOccupationProfile(
        escoProfile,
        classification,
        true
      );

    const onetAssessment =
      assessOccupationProfile(
        onetProfile,
        classification,
        true
      );

    await test(
      "Live occupational assessment contains skills",
      () => {
        assert.ok(
          escoAssessment.skills.length > 0
        );

        assert.ok(
          onetAssessment.skills.length > 0
        );
      }
    );

    await test(
      "Assessment summary counts are consistent",
      () => {
        for (const result of [
          escoAssessment,
          onetAssessment,
        ]) {
          const summary =
            result.summary;

          assert.equal(
            summary.demonstratedCount +
            summary.listedCount +
            summary.studiedCount +
            summary.conflictingCount +
            summary.notEvidencedCount +
            summary.unverifiedCount,

            summary.occupationalSkillCount
          );
        }
      }
    );

    await test(
      "Unverified skill gaps are not generated",
      () => {
        for (const result of [
          escoAssessment,
          onetAssessment,
        ]) {
          assert.equal(
            result.summary.potentialGapCount,
            0
          );

          assert.ok(
            result.skills.every(
              (item) => !item.potentialGap
            )
          );
        }
      }
    );

    await test(
      "Uncertain role blocks recommendations",
      () => {
        const result =
          assessOccupationProfile(
            escoProfile,
            classification,
            false
          );

        assert.equal(
          result.status,
          "role-uncertain"
        );

        assert.equal(
          result.allowRecommendations,
          false
        );
      }
    );

    await test(
      "Live assessment remains deterministic",
      () => {
        assert.deepEqual(
          assessOccupationProfile(
            escoProfile,
            classification,
            true
          ),

          escoAssessment
        );
      }
    );

    for (const result of [
      escoAssessment,
      onetAssessment,
    ]) {
      console.log(
        "\nOCCUPATIONAL ASSESSMENT"
      );

      console.log(
        "Occupation: " +
          result.occupationTitle
      );

      console.log(
        "Status: " + result.status
      );

      console.log(
        JSON.stringify(
          result.summary,
          null,
          2
        )
      );

      console.log(
        "Recommendations allowed: " +
          result.allowRecommendations
      );

      console.log(
        "\nSAMPLE IMPORTANCE RECORDS"
      );

      for (const item of result.skills.slice(0, 10)) {
        console.log(
          item.label +
          " | " +
          item.importance.level +
          " | " +
          item.evidenceStatus
        );
      }

      console.log(
        "\nWARNINGS"
      );

      for (const warning of result.warnings) {
        console.log(warning);
      }
    }

    console.log(
      "\nPROFILE LOOKUP PERFORMANCE"
    );

    const durations: number[] = [];

    for (
      let index = 0;
      index < 3;
      index++
    ) {
      const start =
        performance.now();

      const profile =
        await getOccupationProfile(
          escoProfile.occupation.id
        );

      assert.ok(profile);

      assessOccupationProfile(
        profile,
        classification,
        true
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
      "\nLIVE SKILL IMPORTANCE TEST SUMMARY"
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