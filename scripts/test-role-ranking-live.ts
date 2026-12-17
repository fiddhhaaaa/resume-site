import assert from "node:assert/strict";

import {
  performance,
} from "node:perf_hooks";

import { knowledgeDb } from "@/lib/db";

import {
  analyzeResumeDocument,
} from "@/lib/nlp";

import {
  findOccupationsBySkills,
  extractRoleSkillEvidence,
  rankRoleCandidates,
} from "@/lib/role-detection";

import type {
  RoleCandidateResult,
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
    "\nPOSTING GLOBAL - LIVE ROLE RANKING TESTS\n"
  );

  console.log(
    "PASS - Development database safety check"
  );

  try {
    const document =
      await analyzeResumeDocument([
        {
          id: "skills",
          heading: "Technical Skills",
          sourceSection: "skills",
          section: "skills",

          text:
            "Python, SQL, Power BI, Excel",

          lineIndices: [1],
        },

        {
          id: "projects",
          heading: "Projects",
          sourceSection: "projects",
          section: "projects",

          text:
            "Developed dashboards using Power BI and SQL. Analyzed data using Python.",

          lineIndices: [2],
        },
      ]);

    const evidence =
      extractRoleSkillEvidence(
        document,
        "fresher"
      );

    const ids = evidence.skills.map(
      (item) => item.skillId
    );

    const relationships =
      await findOccupationsBySkills(ids);

    await test(
      "Real NLP produces positive skill evidence",
      () => {
        assert.ok(
          evidence.skills.length > 0
        );
      }
    );

    await test(
      "Real occupational relationships discovered",
      () => {
        assert.ok(
          relationships.relations.length > 0
        );
      }
    );

    await test(
      "Only requested skill identifiers returned",
      () => {
        const allowed = new Set(ids);

        assert.ok(
          relationships.relations.every(
            (item) =>
              allowed.has(item.skillId)
          )
        );
      }
    );

    await test(
      "Relationship source consistency",
      () => {
        const sources = new Map(
          evidence.skills.map(
            (item) => [
              item.skillId,
              item.sourceId,
            ]
          )
        );

        assert.ok(
          relationships.relations.every(
            (item) =>
              sources.get(item.skillId) ===
              item.occupation.source_id
          )
        );
      }
    );

    await test(
      "Skill frequency values are valid",
      () => {
        assert.ok(
          relationships.relations.every(
            (item) =>
              item.occupationFrequency >= 1 &&

              item.sourceOccupationCount >=
                item.occupationFrequency
          )
        );
      }
    );

    await test(
      "Unknown skill produces no relationships",
      async () => {
        const result =
          await findOccupationsBySkills([
            "unknown-test-skill-12345",
          ]);

        assert.equal(
          result.relations.length,
          0
        );
      }
    );

    await test(
      "Empty skill lookup is supported",
      async () => {
        const result =
          await findOccupationsBySkills([]);

        assert.deepEqual(
          result,
          {
            relations: [],
            truncated: false,
          }
        );
      }
    );

    const ranking =
      await rankRoleCandidates(
        emptyTitles,
        document,
        "fresher"
      );

    await test(
      "Real skills discover occupation candidates",
      () => {
        assert.ok(
          ranking.roles.length > 0
        );
      }
    );

    await test(
      "Ranked occupation identifiers are unique",
      () => {
        const roleIds =
          ranking.roles.map(
            (item) =>
              item.occupation.id
          );

        assert.equal(
          roleIds.length,
          new Set(roleIds).size
        );
      }
    );

    await test(
      "Role ranking score limits respected",
      () => {
        for (const role of ranking.roles) {
          assert.ok(role.score > 0);
          assert.ok(role.score <= 100);

          assert.ok(
            role.skillScore <= 25
          );

          assert.equal(
            role.titleScore,
            0
          );
        }
      }
    );

    await test(
      "Role ranking is sorted by evidence score",
      () => {
        for (
          let index = 1;
          index < ranking.roles.length;
          index++
        ) {
          assert.ok(
            ranking.roles[index - 1].score >=
            ranking.roles[index].score
          );
        }
      }
    );

    await test(
      "Real role ranking is deterministic",
      async () => {
        const repeated =
          await rankRoleCandidates(
            emptyTitles,
            document,
            "fresher"
          );

        assert.deepEqual(
          repeated,
          ranking
        );
      }
    );

    console.log(
      "\nLIVE ROLE DISCOVERY RESULTS"
    );

    console.log(
      "Positive skills: " +
        ranking.coverage.positiveSkillCount
    );

    console.log(
      "Relationships: " +
        ranking.coverage.relationshipCount
    );

    console.log(
      "Discovered occupations: " +
        ranking.coverage.discoveredOccupationCount
    );

    console.log(
      "Returned occupations: " +
        ranking.roles.length
    );

    console.log(
      "Coverage: " +
        ranking.coverage.status
    );

    console.log(
      "\nTOP 10 OCCUPATION CANDIDATES"
    );

    ranking.roles.slice(
      0,
      10
    ).forEach((role, index) => {
      console.log(
        (index + 1) +
          ". " +
          role.occupation.title +

          " | Source: " +
          role.occupation.source_id +

          " | Evidence score: " +
          role.score +

          " | Matched skills: " +
          role.matchedSkillCount
      );
    });

    console.log(
      "\nROLE RANKING PERFORMANCE"
    );

    const durations: number[] = [];

    for (
      let index = 0;
      index < 5;
      index++
    ) {
      const start =
        performance.now();

      await rankRoleCandidates(
        emptyTitles,
        document,
        "fresher"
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
      "\nLIVE ROLE RANKING TEST SUMMARY"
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

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});