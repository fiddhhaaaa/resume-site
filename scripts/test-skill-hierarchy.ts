import assert from "node:assert/strict";

import {
  createHierarchyBatches,
  matchTaxonomyCode,
  classifySkillWithHierarchy,
  classifyDocumentSkillsWithHierarchy,
  SKILL_CLASSIFICATION_CONFIG,
} from "@/lib/skill-classification";

import type {
  SkillGroup,
  SkillHierarchyLookup,
} from "@/lib/skill-classification";

import type {
  SkillMatch,
} from "@/lib/knowledge";

import type {
  AggregatedSkillEvidence,
  DocumentAnalysisResult,
} from "@/lib/nlp";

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

function skill(
  id = "skill-1",
  source = "esco-1.2.1",
  type = "skill/competence"
): SkillMatch {
  return {
    id,
    source_id: source,
    external_id: id,
    label: "Example Skill",
    normalized_label: "example skill",
    skill_type: type,
    reuse_level: null,
    description: null,
    status: "released",
    metadata: {},
    matched_alias: "Example Skill",
    match_type: "preferred",
    match_priority: 100,
  };
}

function group(
  code: string,
  depth = 1,
  source = "esco-1.2.1"
): SkillGroup {
  return {
    id: source + ":" + code,
    sourceId: source,
    externalId: code,
    label: "Group " + code,
    code,
    depth,
  };
}

function evidence(
  record: SkillMatch
): AggregatedSkillEvidence {
  return {
    skill: record,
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

    sections: ["experience"],

    strongestContext:
      "demonstrated",

    hasPositiveEvidence: true,

    hasDemonstratedEvidence: true,

    hasNegatedEvidence: false,

    conflictingEvidence: false,

    occurrences: [],
  };
}

function document(
  records: SkillMatch[]
): DocumentAnalysisResult {
  return {
    version: "1.0.0",

    preprocessingVersion: "1.0.0",

    sections: [],

    skills:
      records.map(evidence),

    coverage: {
      status:
        records.length
          ? "complete"
          : "empty",

      sectionCount: 1,
      tokenCount: records.length,
      candidateCount: records.length,
      uniqueTermCount: records.length,
      matchedTermCount: records.length,
      unmatchedTermCount: 0,
      lookupBatches: 1,
      truncated: false,
    },

    warnings: [],
  };
}

const mockLookup:
  SkillHierarchyLookup =
    async (ids) =>
      ids.map(
        (id) => ({
          skillId: id,

          groups: [
            group("S5.1"),
            group("S5", 2),
          ],

          truncated: false,
        })
      );

async function main() {
  console.log(
    "\nPOSTING GLOBAL - SKILL HIERARCHY TESTS\n"
  );

  await test(
    "Lookup batches remove duplicates",
    () => {
      assert.deepEqual(
        createHierarchyBatches([
          "b",
          "a",
          "a",
          "",
        ]),
        [["a", "b"]]
      );
    }
  );

  await test(
    "Lookup batch size is bounded",
    () => {
      const size =
        SKILL_CLASSIFICATION_CONFIG
          .limits.maximumLookupBatch;

      const batches =
        createHierarchyBatches(
          Array.from(
            { length: size + 1 },
            (_, index) =>
              "skill-" + index
          )
        );

      assert.equal(
        batches.length,
        2
      );

      assert.equal(
        batches[0].length,
        size
      );
    }
  );

  await test(
    "Empty hierarchy batch",
    () => {
      assert.deepEqual(
        createHierarchyBatches([]),
        []
      );
    }
  );

  const cases = [
    ["S5.1", "technical"],
    ["S5", "digital"],
    ["S2.7", "analytical"],
    ["S4", "management"],
    ["S4.4", "operational"],
    ["S3.2", "industry"],
    ["S1", "interpersonal"],
    ["T4.4", "management"],
    ["T4.3", "interpersonal"],
    ["K", "knowledge"],
  ] as const;

  for (const [code, category] of cases) {
    await test(
      code + " maps to " + category,
      () => {
        assert.equal(
          matchTaxonomyCode(code)
            ?.category,
          category
        );
      }
    );
  }

  await test(
    "Detailed descendant codes inherit taxonomy",
    () => {
      assert.equal(
        matchTaxonomyCode("S5.1.2")
          ?.category,
        "technical"
      );
    }
  );

  await test(
    "Unrelated prefix does not match",
    () => {
      assert.equal(
        matchTaxonomyCode("S50"),
        null
      );
    }
  );

  await test(
    "Unknown taxonomy remains unclassified",
    () => {
      assert.equal(
        classifySkillWithHierarchy(
          skill(),
          [group("UNKNOWN")]
        ).category,
        "unclassified"
      );
    }
  );

  await test(
    "Numeric education field is not treated as a skill category",
    () => {
      assert.equal(
        matchTaxonomyCode("0613"),
        null
      );
    }
  );

  await test(
    "Nearest matching group takes priority",
    () => {
      const result =
        classifySkillWithHierarchy(
          skill(),
          [
            group("S5", 1),
            group("S5.1", 2),
          ]
        );

      assert.equal(
        result.category,
        "digital"
      );
    }
  );

  await test(
    "Specific group wins at equal depth",
    () => {
      const result =
        classifySkillWithHierarchy(
          skill(),
          [
            group("S5"),
            group("S5.1"),
          ]
        );

      assert.equal(
        result.category,
        "technical"
      );
    }
  );

  await test(
    "Conflicting categories remain unresolved",
    () => {
      const result =
        classifySkillWithHierarchy(
          skill(),
          [
            group("S4"),
            group("S5"),
          ]
        );

      assert.equal(
        result.category,
        "unclassified"
      );
    }
  );

  await test(
    "Cross-source groups are ignored",
    () => {
      const result =
        classifySkillWithHierarchy(
          skill(),
          [
            group(
              "S5",
              1,
              "onet-31.0"
            ),
          ]
        );

      assert.equal(
        result.category,
        "unclassified"
      );
    }
  );

  await test(
    "Duplicate groups retain nearest depth",
    () => {
      const result =
        classifySkillWithHierarchy(
          skill(),
          [
            group("S5", 3),
            group("S5", 1),
          ]
        );

      assert.equal(
        result.groups.length,
        1
      );

      assert.equal(
        result.groups[0].depth,
        1
      );
    }
  );

  await test(
    "Invalid group depth is ignored",
    () => {
      assert.equal(
        classifySkillWithHierarchy(
          skill(),
          [group("S5", -1)]
        ).category,
        "unclassified"
      );
    }
  );

  await test(
    "Truncated hierarchy does not override source classification",
    () => {
      assert.equal(
        classifySkillWithHierarchy(
          skill(),
          [group("S5")],
          true
        ).category,
        "unclassified"
      );
    }
  );

  await test(
    "ESCO knowledge source classification is preserved",
    () => {
      assert.equal(
        classifySkillWithHierarchy(
          skill(
            "knowledge",
            "esco-1.2.1",
            "knowledge"
          ),
          [group("S5")]
        ).category,
        "knowledge"
      );
    }
  );

  await test(
    "O*NET software classification is preserved",
    () => {
      assert.equal(
        classifySkillWithHierarchy(
          skill(
            "software",
            "onet-31.0",
            "software"
          ),
          [group("S4")]
        ).category,
        "digital"
      );
    }
  );

  await test(
    "Hierarchy classification preserves identifiers",
    () => {
      const record = skill();

      const result =
        classifySkillWithHierarchy(
          record,
          [group("S5")]
        );

      assert.equal(
        result.skillId,
        record.id
      );

      assert.equal(
        result.externalId,
        record.external_id
      );
    }
  );

  await test(
    "Hierarchy adaptation uses moderate confidence",
    () => {
      const result =
        classifySkillWithHierarchy(
          skill(),
          [group("S5")]
        );

      assert.equal(
        result.confidence,
        "moderate"
      );

      assert.equal(
        result.method,
        "source-hierarchy"
      );
    }
  );

  await test(
    "Empty document makes no hierarchy lookup",
    async () => {
      let calls = 0;

      const result =
        await classifyDocumentSkillsWithHierarchy(
          document([]),
          "experienced",
          async () => {
            calls++;

            return [];
          }
        );

      assert.equal(calls, 0);

      assert.equal(
        result.coverage.status,
        "empty"
      );
    }
  );

  await test(
    "Document hierarchy classification",
    async () => {
      const result =
        await classifyDocumentSkillsWithHierarchy(
          document([skill()]),
          "experienced",
          mockLookup
        );

      assert.equal(
        result.skills[0]
          .classification.category,
        "technical"
      );

      assert.equal(
        result.hierarchy
          .hierarchyClassifiedSkills,
        1
      );
    }
  );

  await test(
    "O*NET records do not require hierarchy lookup",
    async () => {
      let calls = 0;

      await classifyDocumentSkillsWithHierarchy(
        document([
          skill(
            "software",
            "onet-31.0",
            "software"
          ),
        ]),
        "experienced",
        async () => {
          calls++;

          return [];
        }
      );

      assert.equal(calls, 0);
    }
  );

  await test(
    "Missing hierarchy response marks partial coverage",
    async () => {
      const result =
        await classifyDocumentSkillsWithHierarchy(
          document([skill()]),
          "experienced",
          async () => []
        );

      assert.equal(
        result.coverage.status,
        "partial"
      );

      assert.equal(
        result.hierarchy.missingSkills,
        1
      );
    }
  );

  await test(
    "Truncated hierarchy marks partial coverage",
    async () => {
      const result =
        await classifyDocumentSkillsWithHierarchy(
          document([skill()]),
          "experienced",
          async (ids) =>
            ids.map(
              (id) => ({
                skillId: id,
                groups: [group("S5")],
                truncated: true,
              })
            )
        );

      assert.equal(
        result.coverage.status,
        "partial"
      );

      assert.equal(
        result.coverage.truncated,
        true
      );
    }
  );

  await test(
    "Duplicate lookup response marks partial coverage",
    async () => {
      const result =
        await classifyDocumentSkillsWithHierarchy(
          document([skill()]),
          "experienced",
          async (ids) => {
            const rows =
              await mockLookup(ids);

            return [...rows, ...rows];
          }
        );

      assert.equal(
        result.coverage.status,
        "partial"
      );
    }
  );

  await test(
    "Unexpected lookup records are ignored",
    async () => {
      const result =
        await classifyDocumentSkillsWithHierarchy(
          document([skill()]),
          "experienced",
          async (ids) => [
            ...await mockLookup(ids),

            {
              skillId: "unexpected",
              groups: [group("S4")],
              truncated: false,
            },
          ]
        );

      assert.equal(
        result.hierarchy.returnedSkills,
        1
      );
    }
  );

  await test(
    "Partial NLP coverage propagates",
    async () => {
      const input =
        document([skill()]);

      input.coverage.status =
        "partial";

      const result =
        await classifyDocumentSkillsWithHierarchy(
          input,
          "experienced",
          mockLookup
        );

      assert.equal(
        result.coverage.status,
        "partial"
      );
    }
  );

  await test(
    "Evidence weight is preserved",
    async () => {
      const result =
        await classifyDocumentSkillsWithHierarchy(
          document([skill()]),
          "experienced",
          mockLookup
        );

      assert.equal(
        result.skills[0].evidenceWeight,
        1
      );
    }
  );

  await test(
    "Category summaries are recalculated",
    async () => {
      const result =
        await classifyDocumentSkillsWithHierarchy(
          document([skill()]),
          "experienced",
          mockLookup
        );

      assert.equal(
        result.categories[0].category,
        "technical"
      );

      assert.equal(
        result.coverage
          .classifiedSkillCount,
        1
      );
    }
  );

  await test(
    "Hierarchy classification is deterministic",
    async () => {
      const input =
        document([skill()]);

      assert.deepEqual(
        await classifyDocumentSkillsWithHierarchy(
          input,
          "experienced",
          mockLookup
        ),

        await classifyDocumentSkillsWithHierarchy(
          input,
          "experienced",
          mockLookup
        )
      );
    }
  );

  await test(
    "Hierarchy classification does not mutate input",
    async () => {
      const input =
        document([skill()]);

      const before =
        JSON.stringify(input);

      await classifyDocumentSkillsWithHierarchy(
        input,
        "experienced",
        mockLookup
      );

      assert.equal(
        JSON.stringify(input),
        before
      );
    }
  );

  await test(
    "Lookup errors propagate",
    async () => {
      await assert.rejects(
        () =>
          classifyDocumentSkillsWithHierarchy(
            document([skill()]),
            "experienced",
            async () => {
              throw new Error(
                "Lookup failed"
              );
            }
          ),

        /Lookup failed/
      );
    }
  );

  console.log(
    "\nSKILL HIERARCHY TEST SUMMARY"
  );

  console.log(
    "Total tests: " + (passed + failed)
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
}

main().catch(
  (error) => {
    console.error(error);

    process.exitCode = 1;
  }
);