import assert from "node:assert/strict";

import {
  generateRoleCandidates,
  createRoleLookupBatches,
} from "@/lib/role-detection/candidates";

import type {
  OccupationMatch,
} from "@/lib/knowledge";

import type {
  RoleEvidenceResult,
  RoleTitlePhrase,
  OccupationBatchLookup,
} from "@/lib/role-detection/types";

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

function createMatch(
  id: string,
  title: string,
  preferred = false,
  sourceId = "esco-1.2.1"
): OccupationMatch {
  return {
    id,

    source_id: sourceId,

    external_id: id,

    title,

    normalized_title:
      title.toLowerCase(),

    description: null,

    classification_code: null,

    isco_group: null,

    status: "active",

    metadata: {},

    matched_alias: "Data Analyst",

    match_type: preferred
      ? "preferred"
      : "alternative",

    match_priority: preferred
      ? 100
      : 90,
  };
}

function createEvidence(
  changes: Partial<RoleTitlePhrase> = {}
): RoleEvidenceResult {
  const phrase: RoleTitlePhrase = {
    text: "Data Analyst",

    normalizedTerm: "data analyst",

    source: "header",

    intent: "declared",

    lineIndex: 1,

    start: 0,

    end: 12,

    strength: 100,

    wholeLine: true,

    ...changes,
  };

  return {
    lines: [
      {
        source: phrase.source,

        intent: phrase.intent,

        text: phrase.text,

        lineIndex: phrase.lineIndex,

        strength: phrase.strength,
      },
    ],

    phrases: [phrase],

    lookupTerms: [
      phrase.normalizedTerm,
    ],

    truncated: false,

    warnings: [],
  };
}

function createLookup(
  matches: OccupationMatch[],
  truncated = false
): OccupationBatchLookup {
  return async (terms) =>
    terms.map(
      (term) => ({
        normalizedTerm: term,

        matches,

        truncated,
      })
    );
}

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - ROLE CANDIDATE AMBIGUITY TESTS\n"
  );

  const exact = createMatch(
    "analyst",
    "Data Analyst",
    true
  );

  const alternative = createMatch(
    "scientist",
    "Data Scientist"
  );

  await test(
    "Exact canonical title preserves full strength",
    async () => {
      const result =
        await generateRoleCandidates(
          createEvidence(),
          createLookup([exact])
        );

      assert.equal(
        result.candidates[0]
          .strongestEvidence,
        100
      );
    }
  );

  await test(
    "Unique alternative title preserves existing strength",
    async () => {
      const result =
        await generateRoleCandidates(
          createEvidence(),
          createLookup([alternative])
        );

      assert.equal(
        result.candidates[0]
          .strongestEvidence,
        90
      );
    }
  );

  await test(
    "Exact canonical title remains strong with competing aliases",
    async () => {
      const result =
        await generateRoleCandidates(
          createEvidence(),
          createLookup([
            alternative,
            exact,
          ])
        );

      assert.equal(
        result.candidates[0]
          .occupation.id,
        "analyst"
      );

      assert.equal(
        result.candidates[0]
          .strongestEvidence,
        100
      );
    }
  );

  await test(
    "Shared alternative title receives ambiguity adjustment",
    async () => {
      const result =
        await generateRoleCandidates(
          createEvidence(),
          createLookup([
            exact,
            alternative,
          ])
        );

      const candidate =
        result.candidates.find(
          (item) =>
            item.occupation.id ===
            "scientist"
        );

      assert.equal(
        candidate?.strongestEvidence,
        Math.round(
          90 / Math.sqrt(2)
        )
      );
    }
  );

  await test(
    "Increasing ambiguity reduces alternative title strength",
    async () => {
      const matches = [
        exact,
        alternative,

        createMatch(
          "architect",
          "Database Architect"
        ),

        createMatch(
          "researcher",
          "Research Analyst"
        ),
      ];

      const result =
        await generateRoleCandidates(
          createEvidence(),
          createLookup(matches)
        );

      const candidate =
        result.candidates.find(
          (item) =>
            item.occupation.id ===
            "scientist"
        );

      assert.equal(
        candidate?.strongestEvidence,
        45
      );
    }
  );

  await test(
    "Multiple exact canonical matches preserve ambiguity",
    async () => {
      const second = createMatch(
        "analyst-onet",
        "Data Analyst",
        true,
        "onet-31.0"
      );

      const result =
        await generateRoleCandidates(
          createEvidence(),
          createLookup([
            exact,
            second,
          ])
        );

      assert.equal(
        result.candidates.length,
        2
      );

      assert.ok(
        result.candidates.every(
          (item) =>
            item.strongestEvidence ===
            100
        )
      );
    }
  );

  await test(
    "Shared aliases without exact matches are treated consistently",
    async () => {
      const result =
        await generateRoleCandidates(
          createEvidence(),
          createLookup([
            alternative,

            createMatch(
              "architect",
              "Database Architect"
            ),
          ])
        );

      assert.equal(
        result.candidates.length,
        2
      );

      assert.equal(
        result.candidates[0]
          .strongestEvidence,

        result.candidates[1]
          .strongestEvidence
      );
    }
  );

  await test(
    "Duplicate occupation records do not inflate ambiguity",
    async () => {
      const result =
        await generateRoleCandidates(
          createEvidence(),
          createLookup([
            alternative,
            alternative,
            alternative,
          ])
        );

      assert.equal(
        result.candidates.length,
        1
      );

      assert.equal(
        result.candidates[0]
          .strongestEvidence,
        90
      );

      assert.equal(
        result.candidates[0]
          .evidenceCount,
        1
      );
    }
  );

  await test(
    "Duplicate matches preserve strongest alias priority",
    async () => {
      const weaker: OccupationMatch = {
        ...exact,

        match_type: "hidden",

        match_priority: 50,
      };

      const result =
        await generateRoleCandidates(
          createEvidence(),
          createLookup([
            weaker,
            exact,
          ])
        );

      assert.equal(
        result.candidates[0]
          .strongestEvidence,
        100
      );
    }
  );

  await test(
    "Aspirational evidence retains existing reduction",
    async () => {
      const result =
        await generateRoleCandidates(
          createEvidence({
            intent: "aspirational",
          }),

          createLookup([exact])
        );

      assert.equal(
        result.candidates[0]
          .strongestEvidence,
        60
      );
    }
  );

  await test(
    "Partial-line evidence retains existing reduction",
    async () => {
      const result =
        await generateRoleCandidates(
          createEvidence({
            wholeLine: false,
          }),

          createLookup([exact])
        );

      assert.equal(
        result.candidates[0]
          .strongestEvidence,
        85
      );
    }
  );

  await test(
    "Truncated occupation lookup remains partial",
    async () => {
      const result =
        await generateRoleCandidates(
          createEvidence(),
          createLookup(
            [exact],
            true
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
    "Missing lookup terms produce partial coverage",
    async () => {
      const lookup:
        OccupationBatchLookup =
          async () => [];

      const result =
        await generateRoleCandidates(
          createEvidence(),
          lookup
        );

      assert.equal(
        result.coverage.status,
        "partial"
      );
    }
  );

  await test(
    "Unknown occupation remains unmatched",
    async () => {
      const result =
        await generateRoleCandidates(
          createEvidence(),
          createLookup([])
        );

      assert.equal(
        result.candidates.length,
        0
      );

      assert.equal(
        result.coverage.unmatchedTerms,
        1
      );

      assert.equal(
        result.coverage.status,
        "complete"
      );
    }
  );

  await test(
    "Ambiguity adjustment does not remove valid candidates",
    async () => {
      const result =
        await generateRoleCandidates(
          createEvidence(),
          createLookup([
            exact,
            alternative,

            createMatch(
              "architect",
              "Database Architect"
            ),
          ])
        );

      assert.equal(
        result.candidates.length,
        3
      );
    }
  );

  await test(
    "Lookup batches remove duplicate terms",
    () => {
      const batches =
        createRoleLookupBatches([
          "data analyst",
          "data analyst",
          "software developer",
        ]);

      assert.deepEqual(
        batches.flat(),
        [
          "data analyst",
          "software developer",
        ]
      );
    }
  );

  await test(
    "Candidate generation is deterministic",
    async () => {
      const evidence =
        createEvidence();

      const lookup =
        createLookup([
          exact,
          alternative,
        ]);

      assert.deepEqual(
        await generateRoleCandidates(
          evidence,
          lookup
        ),

        await generateRoleCandidates(
          evidence,
          lookup
        )
      );
    }
  );

  await test(
    "Candidate generation is independent of match order",
    async () => {
      const evidence =
        createEvidence();

      assert.deepEqual(
        await generateRoleCandidates(
          evidence,
          createLookup([
            exact,
            alternative,
          ])
        ),

        await generateRoleCandidates(
          evidence,
          createLookup([
            alternative,
            exact,
          ])
        )
      );
    }
  );

  await test(
    "Candidate generation does not mutate input",
    async () => {
      const evidence =
        createEvidence();

      const matches = [
        exact,
        alternative,
      ];

      const beforeEvidence =
        JSON.stringify(evidence);

      const beforeMatches =
        JSON.stringify(matches);

      await generateRoleCandidates(
        evidence,
        createLookup(matches)
      );

      assert.equal(
        JSON.stringify(evidence),
        beforeEvidence
      );

      assert.equal(
        JSON.stringify(matches),
        beforeMatches
      );
    }
  );

  console.log(
    "\nROLE CANDIDATE AMBIGUITY TEST SUMMARY"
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
}

main().catch(
  (error) => {
    console.error(error);

    process.exitCode = 1;
  }
);