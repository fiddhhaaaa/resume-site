import assert from "node:assert/strict";

import {
  performance,
} from "node:perf_hooks";

import { knowledgeDb } from "@/lib/db";

import {
  analyzeResumeDocument,
} from "@/lib/nlp";

import {
  getSkillHierarchyBatch,
  classifySkillWithHierarchy,
  classifyDocumentSkillsWithHierarchy,
  SKILL_CLASSIFICATION_CONFIG,
} from "@/lib/skill-classification";

import type {
  SkillRecord,
} from "@/lib/knowledge";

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

function assertDevelopmentDatabase() {
  const url =
    process.env.DATABASE_URL;

  assert.ok(
    url,
    "DATABASE_URL is missing."
  );

  const hostname =
    new URL(url).hostname;

  assert.equal(
    hostname,
    "ep-odd-dew-bdalitxu-pooler.c-8.us-east-2.aws.neon.tech",
    "Live tests must use the development database."
  );
}

async function main() {
  console.log(
    "\nPOSTING GLOBAL - LIVE SKILL HIERARCHY TESTS\n"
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
    const records =
      await sql<SkillRecord[]>`
        SELECT DISTINCT
          s.id,
          s.source_id,
          s.external_id,
          s.label,
          s.normalized_label,
          s.skill_type,
          s.reuse_level,
          s.description,
          s.status,
          s.metadata

        FROM knowledge.skills s

        JOIN knowledge.hierarchy h
          ON h.child_id = s.id
          AND h.child_type = 'skill'
          AND h.source_id = s.source_id

        JOIN knowledge.groups g
          ON g.id = h.parent_id
          AND g.source_id = s.source_id

        WHERE s.source_id = 'esco-1.2.1'

          AND s.skill_type =
            'skill/competence'

          AND h.parent_type = 'group'

          AND h.relation_type = 'broader'

          AND g.group_type = 'skill'

          AND g.code IN (
            'S1',
            'S2.7',
            'S4',
            'S5',
            'S5.1',
            'S7',
            'S8',
            'T4'
          )

        ORDER BY
          s.normalized_label,
          s.id

        LIMIT 20
      `;

    await test(
      "Real ESCO hierarchy fixtures exist",
      () => {
        assert.ok(records.length > 0);
      }
    );

    const ids =
      records.map(
        (item) => item.id
      );

    const results =
      await getSkillHierarchyBatch(ids);

    await test(
      "All requested skill identifiers are returned",
      () => {
        assert.deepEqual(
          results.map(
            (item) => item.skillId
          ),
          ids
        );
      }
    );

    await test(
      "Real hierarchy groups are discovered",
      () => {
        assert.ok(
          results.every(
            (item) =>
              item.groups.length > 0
          )
        );
      }
    );

    await test(
      "Hierarchy source consistency",
      () => {
        assert.ok(
          results.every(
            (item) =>
              item.groups.every(
                (group) =>
                  group.sourceId ===
                  "esco-1.2.1"
              )
          )
        );
      }
    );

    await test(
      "Hierarchy depth limits respected",
      () => {
        assert.ok(
          results.every(
            (item) =>
              item.groups.every(
                (group) =>
                  group.depth >= 1 &&

                  group.depth <=
                    SKILL_CLASSIFICATION_CONFIG
                      .limits.maximumHierarchyDepth
              )
          )
        );
      }
    );

    await test(
      "Hierarchy group limits respected",
      () => {
        assert.ok(
          results.every(
            (item) =>
              item.groups.length <=
                SKILL_CLASSIFICATION_CONFIG
                  .limits.maximumGroupsPerSkill
          )
        );
      }
    );

    await test(
      "Hierarchy group identifiers are unique",
      () => {
        for (const item of results) {
          assert.equal(
            new Set(
              item.groups.map(
                (group) => group.id
              )
            ).size,

            item.groups.length
          );
        }
      }
    );

    await test(
      "Unknown skill returns no groups",
      async () => {
        const rows =
          await getSkillHierarchyBatch([
            "unknown-skill-id",
          ]);

        assert.equal(
          rows.length,
          1
        );

        assert.deepEqual(
          rows[0].groups,
          []
        );
      }
    );

    await test(
      "Empty lookup returns no results",
      async () => {
        assert.deepEqual(
          await getSkillHierarchyBatch([]),
          []
        );
      }
    );

    await test(
      "Duplicate skill IDs are removed",
      async () => {
        const rows =
          await getSkillHierarchyBatch([
            ids[0],
            ids[0],
          ]);

        assert.equal(
          rows.length,
          1
        );
      }
    );

    await test(
      "Oversized lookup batch is rejected",
      async () => {
        const size =
          SKILL_CLASSIFICATION_CONFIG
            .limits.maximumLookupBatch;

        await assert.rejects(
          () =>
            getSkillHierarchyBatch(
              Array.from(
                { length: size + 1 },
                (_, index) =>
                  "skill-" + index
              )
            ),

          /Maximum hierarchy lookup batch/
        );
      }
    );

    await test(
      "Injection-like identifiers remain literal",
      async () => {
        const rows =
          await getSkillHierarchyBatch([
            "' OR 1=1 --",
          ]);

        assert.equal(
          rows[0].groups.length,
          0
        );
      }
    );

    const classifications =
      records.map(
        (record, index) =>
          classifySkillWithHierarchy(
            record,
            results[index].groups,
            results[index].truncated
          )
      );

    await test(
      "Real taxonomy produces detailed classifications",
      () => {
        assert.ok(
          classifications.some(
            (item) =>
              item.method ===
              "source-hierarchy"
          )
        );
      }
    );

    console.log(
      "\nREAL TAXONOMY CLASSIFICATIONS"
    );

    for (const item of classifications) {
      console.log(
        item.label +
          " | " +
          item.categoryLabel +
          " | " +
          item.method
      );
    }

    const document =
      await analyzeResumeDocument([
        {
          id: "skills",
          heading: "Skills",
          sourceSection: "skills",
          lineIndices: [1],
          section: "skills",

          text:
            "Python, SQL, Microsoft Excel, Power BI, data analysis, communication, project management",
        },

        {
          id: "experience",
          heading: "Experience",
          sourceSection: "experience",
          lineIndices: [2],
          section: "experience",

          text:
            "Developed reports using SQL and improved reporting efficiency by 25%.",
        },
      ]);

    const enriched =
      await classifyDocumentSkillsWithHierarchy(
        document,
        "experienced"
      );

    await test(
      "Real NLP produces classified skills",
      () => {
        assert.ok(
          enriched.skills.length > 0
        );

        assert.ok(
          enriched.coverage
            .classifiedSkillCount > 0
        );
      }
    );

    await test(
      "Classification coverage counts are consistent",
      () => {
        assert.equal(
          enriched.coverage
            .classifiedSkillCount +

          enriched.coverage
            .unclassifiedSkillCount,

          enriched.coverage
            .processedSkillCount
        );
      }
    );

    await test(
      "Live hierarchy lookup is deterministic",
      async () => {
        assert.deepEqual(
          await getSkillHierarchyBatch(ids),
          results
        );
      }
    );

    await test(
      "Live document enrichment is deterministic",
      async () => {
        assert.deepEqual(
          await classifyDocumentSkillsWithHierarchy(
            document,
            "experienced"
          ),

          enriched
        );
      }
    );

    console.log(
      "\nLIVE DOCUMENT CLASSIFICATION"
    );

    console.log(
      "Recognized skill records: " +
        enriched.skills.length
    );

    console.log(
      "Classified records: " +
        enriched.coverage
          .classifiedSkillCount
    );

    console.log(
      "Unclassified records: " +
        enriched.coverage
          .unclassifiedSkillCount
    );

    console.log(
      "Hierarchy classified: " +
        enriched.hierarchy
          .hierarchyClassifiedSkills
    );

    console.log(
      "Hierarchy batches: " +
        enriched.hierarchy.lookupBatches
    );

    console.log(
      "Coverage: " +
        enriched.coverage.status
    );

    for (const category of enriched.categories) {
      console.log(
        category.label +
          ": " +
          category.skillCount
      );
    }

    console.log(
      "\nHIERARCHY PERFORMANCE"
    );

    const durations: number[] = [];

    for (
      let index = 0;
      index < 5;
      index++
    ) {
      const start =
        performance.now();

      await getSkillHierarchyBatch(ids);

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
      "\nLIVE SKILL HIERARCHY TEST SUMMARY"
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