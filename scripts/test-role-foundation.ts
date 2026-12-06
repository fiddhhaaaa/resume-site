import assert from "node:assert/strict";

import {
  ROLE_DETECTION_CONFIG,
  extractRoleTitlePhrases,
  extractRoleEvidence,
  createRoleLookupBatches,
  generateRoleCandidates,
} from "@/lib/role-detection";

import type {
  RoleEvidenceLine,
  RoleEvidenceResult,
  RoleEvidenceSource,
  OccupationBatchLookup,
} from "@/lib/role-detection";

import type {
  OccupationMatch,
} from "@/lib/knowledge";

import type {
  PreparedResume,
} from "@/lib/preprocessing";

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

function line(
  text: string,
  source: RoleEvidenceSource = "header"
): RoleEvidenceLine {
  return {
    text,
    source,
    intent: "declared",
    lineIndex: 0,
    strength:
      ROLE_DETECTION_CONFIG
        .evidenceStrength[source],
  };
}

function evidence(
  lines: RoleEvidenceLine[]
): RoleEvidenceResult {
  const phrases = lines.flatMap(
    extractRoleTitlePhrases
  );

  return {
    lines,
    phrases,

    lookupTerms: Array.from(
      new Set(
        phrases.map(
          (item) =>
            item.normalizedTerm
        )
      )
    ),

    truncated: false,
    warnings: [],
  };
}

function occupation(
  id: string,
  title: string,
  source = "esco-1.2.1"
): OccupationMatch {
  return {
    id,
    source_id: source,
    external_id: id,
    title,
    normalized_title:
      title.toLowerCase(),
    description: null,
    classification_code: null,
    isco_group: null,
    status: "active",
    metadata: {},
    matched_alias: title,
    match_type: "preferred",
    match_priority: 100,
  };
}

const developer = occupation(
  "test-developer",
  "Software Developer"
);

const analyst = occupation(
  "test-analyst",
  "Data Analyst"
);

const lookup: OccupationBatchLookup =
  async (terms) =>
    terms.map((normalizedTerm) => ({
      normalizedTerm,

      matches:
        normalizedTerm ===
          "software developer"
          ? [developer]
          : normalizedTerm ===
              "data analyst"
            ? [analyst]
            : [],

      truncated: false,
    }));

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - ROLE FOUNDATION TESTS\n"
  );

  await test(
    "Role detection version exists",
    () => {
      assert.ok(
        ROLE_DETECTION_CONFIG.version
      );
    }
  );

  await test(
    "Experienced weights total 100",
    () => {
      assert.equal(
        Object.values(
          ROLE_DETECTION_CONFIG
            .weights.experienced
        ).reduce(
          (sum, value) => sum + value,
          0
        ),
        100
      );
    }
  );

  await test(
    "Fresher weights total 100",
    () => {
      assert.equal(
        Object.values(
          ROLE_DETECTION_CONFIG
            .weights.fresher
        ).reduce(
          (sum, value) => sum + value,
          0
        ),
        100
      );
    }
  );

  await test(
    "Empty evidence produces no phrases",
    () => {
      assert.deepEqual(
        extractRoleTitlePhrases(
          line("")
        ),
        []
      );
    }
  );

  await test(
    "Professional title is extracted",
    () => {
      const result =
        extractRoleTitlePhrases(
          line("Software Developer")
        );

      assert.ok(
        result.some(
          (item) =>
            item.normalizedTerm ===
            "software developer"
        )
      );
    }
  );

  await test(
    "Whole title is identified",
    () => {
      const result =
        extractRoleTitlePhrases(
          line("Data Analyst")
        );

      assert.ok(
        result.some(
          (item) =>
            item.wholeLine &&
            item.normalizedTerm ===
              "data analyst"
        )
      );
    }
  );

  await test(
    "Generic standalone title excluded",
    () => {
      assert.deepEqual(
        extractRoleTitlePhrases(
          line("Developer")
        ),
        []
      );
    }
  );

  await test(
    "Connecting words are preserved",
    () => {
      const result =
        extractRoleTitlePhrases(
          line("Head of Operations")
        );

      assert.ok(
        result.some(
          (item) =>
            item.normalizedTerm ===
            "head of operations"
        )
      );
    }
  );

  await test(
    "Technical punctuation preserved",
    () => {
      const result =
        extractRoleTitlePhrases(
          line("C++ Developer")
        );

      assert.ok(
        result.some(
          (item) =>
            item.normalizedTerm ===
            "c++ developer"
        )
      );
    }
  );

  await test(
    "Phrases do not cross commas",
    () => {
      const result =
        extractRoleTitlePhrases(
          line(
            "Data Analyst, Software Developer"
          )
        );

      assert.ok(
        result.every(
          (item) =>
            !item.text.includes(",")
        )
      );
    }
  );

  await test(
    "Phrases do not cross lines",
    () => {
      const result =
        extractRoleTitlePhrases(
          line(
            "Data Analyst\nSoftware Developer"
          )
        );

      assert.ok(
        result.every(
          (item) =>
            !item.text.includes("\n")
        )
      );
    }
  );

  await test(
    "Email does not become title evidence",
    () => {
      assert.deepEqual(
        extractRoleTitlePhrases(
          line("candidate@example.com")
        ),
        []
      );
    }
  );

  await test(
    "Explicit negated role is excluded",
    () => {
      assert.deepEqual(
        extractRoleTitlePhrases(
          line("Not a Data Analyst")
        ),
        []
      );
    }
  );

  await test(
    "Original phrase offsets preserved",
    () => {
      const input =
        line("Senior Data Analyst");

      for (
        const phrase of
        extractRoleTitlePhrases(input)
      ) {
        assert.equal(
          input.text.slice(
            phrase.start,
            phrase.end
          ),
          phrase.text
        );
      }
    }
  );

  await test(
    "Phrase extraction is deterministic",
    () => {
      const input =
        line("Senior Software Developer");

      assert.deepEqual(
        extractRoleTitlePhrases(input),
        extractRoleTitlePhrases(input)
      );
    }
  );

  await test(
    "Lookup batch limit respected",
    () => {
      const terms = Array.from(
        { length: 250 },
        (_, index) =>
          "occupation " + index
      );

      const batches =
        createRoleLookupBatches(terms);

      assert.deepEqual(
        batches.map(
          (batch) => batch.length
        ),
        [100, 100, 50]
      );
    }
  );

  await test(
    "Lookup terms are deduplicated",
    () => {
      assert.deepEqual(
        createRoleLookupBatches([
          "data analyst",
          "data analyst",
        ]),
        [["data analyst"]]
      );
    }
  );

  await test(
    "Empty evidence performs no lookup",
    async () => {
      const result =
        await generateRoleCandidates(
          evidence([]),

          async () => {
            throw new Error(
              "Unexpected lookup"
            );
          }
        );

      assert.equal(
        result.candidates.length,
        0
      );
    }
  );

  await test(
    "Known occupation is identified",
    async () => {
      const result =
        await generateRoleCandidates(
          evidence([
            line("Software Developer"),
          ]),
          lookup
        );

      assert.equal(
        result.candidates[0]
          .occupation.id,
        developer.id
      );
    }
  );

  await test(
    "Unknown occupation is not fabricated",
    async () => {
      const result =
        await generateRoleCandidates(
          evidence([
            line(
              "Unrecognized Example Occupation"
            ),
          ]),
          lookup
        );

      assert.equal(
        result.candidates.length,
        0
      );
    }
  );

  await test(
    "Header evidence outranks project evidence",
    async () => {
      const result =
        await generateRoleCandidates(
          evidence([
            line("Software Developer"),
            line(
              "Data Analyst",
              "projects"
            ),
          ]),
          lookup
        );

      assert.equal(
        result.candidates[0]
          .occupation.id,
        developer.id
      );
    }
  );

  await test(
    "Repeated titles do not inflate strongest evidence",
    async () => {
      const first =
        await generateRoleCandidates(
          evidence([
            line("Software Developer"),
          ]),
          lookup
        );

      const repeated =
        await generateRoleCandidates(
          evidence([
            line("Software Developer"),

            {
              ...line(
                "Software Developer"
              ),
              lineIndex: 1,
            },

            {
              ...line(
                "Software Developer"
              ),
              lineIndex: 2,
            },
          ]),
          lookup
        );

      assert.equal(
        first.candidates[0]
          .strongestEvidence,

        repeated.candidates[0]
          .strongestEvidence
      );
    }
  );

  await test(
    "Aspirational evidence is distinguished",
    async () => {
      const result =
        await generateRoleCandidates(
          evidence([
            {
              ...line(
                "Data Analyst"
              ),
              intent: "aspirational",
            },
          ]),
          lookup
        );

      assert.equal(
        result.candidates[0]
          .strongestEvidence,
        60
      );
    }
  );

  await test(
    "Duplicate occupation IDs removed",
    async () => {
      const result =
        await generateRoleCandidates(
          evidence([
            line("Software Developer"),
          ]),

          async (terms) =>
            terms.map(
              (normalizedTerm) => ({
                normalizedTerm,

                matches: [
                  developer,
                  developer,
                ],

                truncated: false,
              })
            )
        );

      assert.equal(
        result.candidates.length,
        1
      );
    }
  );

  await test(
    "Cross-source occupations remain separate",
    async () => {
      const other = occupation(
        "test-onet-developer",
        "Software Developer",
        "onet-31.0"
      );

      const result =
        await generateRoleCandidates(
          evidence([
            line("Software Developer"),
          ]),

          async (terms) =>
            terms.map(
              (normalizedTerm) => ({
                normalizedTerm,

                matches: [
                  developer,
                  other,
                ],

                truncated: false,
              })
            )
        );

      assert.equal(
        result.candidates.length,
        2
      );
    }
  );

  await test(
    "Truncated lookup produces partial coverage",
    async () => {
      const result =
        await generateRoleCandidates(
          evidence([
            line("Data Analyst"),
          ]),

          async (terms) =>
            terms.map(
              (normalizedTerm) => ({
                normalizedTerm,
                matches: [analyst],
                truncated: true,
              })
            )
        );

      assert.equal(
        result.coverage.status,
        "partial"
      );
    }
  );

  await test(
    "Incomplete lookup response detected",
    async () => {
      const result =
        await generateRoleCandidates(
          evidence([
            line("Data Analyst"),
          ]),
          async () => []
        );

      assert.equal(
        result.coverage.status,
        "partial"
      );
    }
  );

  await test(
    "Coverage counts are consistent",
    async () => {
      const result =
        await generateRoleCandidates(
          evidence([
            line("Software Developer"),
          ]),
          lookup
        );

      assert.equal(
        result.coverage.uniqueTerms,

        result.coverage.matchedTerms +
          result.coverage.unmatchedTerms
      );
    }
  );

  await test(
    "Candidate generation is deterministic",
    async () => {
      const input = evidence([
        line("Software Developer"),
        line("Data Analyst"),
      ]);

      assert.deepEqual(
        await generateRoleCandidates(
          input,
          lookup
        ),

        await generateRoleCandidates(
          input,
          lookup
        )
      );
    }
  );

  await test(
    "Lookup failures propagate",
    async () => {
      await assert.rejects(
        () =>
          generateRoleCandidates(
            evidence([
              line("Data Analyst"),
            ]),

            async () => {
              throw new Error(
                "Database unavailable"
              );
            }
          ),

        /Database unavailable/
      );
    }
  );

  await test(
    "Prepared header excludes private contact data",
    () => {
      const prepared = {
        header: {
          name: {
            value: "TEST CANDIDATE",
            lineIndex: 0,
          },

          jobTitle: {
            value: "Software Developer",
            lineIndex: 1,
          },

          emails: [
            {
              value:
                "candidate@example.com",
              lineIndex: 2,
            },
          ],
        },

        sections: [],
      } as unknown as PreparedResume;

      const result =
        extractRoleEvidence(prepared);

      assert.equal(
        result.lines.length,
        1
      );

      assert.equal(
        result.lines[0].text,
        "Software Developer"
      );
    }
  );

  await test(
    "Oversized evidence line is reported",
    () => {
      const prepared = {
        header: {
          jobTitle: {
            value: "x".repeat(501),
            lineIndex: 0,
          },
        },

        sections: [],
      } as unknown as PreparedResume;

      const result =
        extractRoleEvidence(prepared);

      assert.equal(
        result.truncated,
        true
      );

      assert.equal(
        result.lines.length,
        0
      );
    }
  );

  console.log(
    "\n========================================"
  );

  console.log(
    "ROLE FOUNDATION TEST SUMMARY"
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
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});