import assert from "node:assert/strict";

import {
  getRoleSkillWeight,
  extractRoleSkillEvidence,
  calculateSkillSpecificity,
  calculateTitleScore,
  calculateSkillContribution,
  calculateOccupationSkillScore,
  rankRoleCandidates,
} from "@/lib/role-detection";

import type {
  RoleCandidateResult,
  RoleCandidate,
  RoleSkillLookup,
  RoleSkillRelation,
  RoleSkillEvidence,
  RankedSkillMatch,
} from "@/lib/role-detection";

import type {
  OccupationRecord,
  SkillMatch,
} from "@/lib/knowledge";

import type {
  AggregatedSkillEvidence,
  DocumentAnalysisResult,
  EvidenceContext,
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

function occupation(
  id: string,
  title: string
): OccupationRecord {
  return {
    id,
    source_id: "esco-1.2.1",
    external_id: id,
    title,
    normalized_title:
      title.toLowerCase(),
    description: null,
    classification_code: null,
    isco_group: null,
    status: "active",
    metadata: {},
  };
}

const analyst = occupation(
  "test-analyst",
  "Data Analyst"
);

const developer = occupation(
  "test-developer",
  "Software Developer"
);

function skill(
  id: string,
  label: string,
  context: EvidenceContext =
    "demonstrated",
  count = 1,
  conflicting = false
): AggregatedSkillEvidence {
  const record: SkillMatch = {
    id,
    source_id: "esco-1.2.1",
    external_id: id,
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
  };

  const positive =
    context === "demonstrated" ||
    context === "listed" ||
    context === "studied";

  const contexts: Record<
    EvidenceContext,
    number
  > = {
    demonstrated: 0,
    listed: 0,
    studied: 0,
    aspirational: 0,
    negated: 0,
    incidental: 0,
    unknown: 0,
  };

  contexts[context] = count;

  if (conflicting) {
    contexts.negated = 1;
  }

  return {
    skill: record,

    occurrenceCount:
      count + (conflicting ? 1 : 0),

    contexts,

    sections: ["skills"],

    strongestContext: context,

    hasPositiveEvidence: positive,

    hasDemonstratedEvidence:
      context === "demonstrated",

    hasNegatedEvidence:
      context === "negated" ||
      conflicting,

    conflictingEvidence:
      conflicting,

    occurrences: [],
  };
}

function document(
  skills: AggregatedSkillEvidence[]
): DocumentAnalysisResult {
  return {
    version: "1.0.0",

    preprocessingVersion: "1.0.0",

    sections: [],

    skills,

    coverage: {
      status: "complete",
      sectionCount: 1,
      tokenCount: 10,
      candidateCount: skills.length,
      uniqueTermCount: skills.length,
      matchedTermCount: skills.length,
      unmatchedTermCount: 0,
      lookupBatches: 1,
      truncated: false,
    },

    warnings: [],
  };
}

function candidate(
  record: OccupationRecord
): RoleCandidate {
  return {
    occupation: record,

    evidence: [
      {
        phrase: {
          text: record.title,

          normalizedTerm:
            record.normalized_title,

          source: "header",

          intent: "declared",

          lineIndex: 1,

          start: 0,

          end: record.title.length,

          strength: 100,

          wholeLine: true,
        },

        matchedAlias: record.title,

        matchType: "preferred",

        matchPriority: 100,

        strength: 100,
      },
    ],

    evidenceCount: 1,

    strongestEvidence: 100,

    evidenceSources: ["header"],
  };
}

function titles(
  candidates: RoleCandidate[] = []
): RoleCandidateResult {
  return {
    version: "1.0.0",

    candidates,

    coverage: {
      status: "complete",
      evidenceLines: 1,
      phraseCount: candidates.length,
      uniqueTerms: candidates.length,
      matchedTerms: candidates.length,
      unmatchedTerms: 0,
      lookupBatches: 1,
      candidateCount: candidates.length,
      truncated: false,
    },

    warnings: [],
  };
}

function relation(
  record: OccupationRecord,
  skillId: string,
  frequency = 10
): RoleSkillRelation {
  return {
    occupation: record,

    skillId,

    relationType: "essential",

    occupationFrequency:
      frequency,

    sourceOccupationCount: 1000,
  };
}

const sample = document([
  skill("sql", "SQL"),
  skill("python", "Python"),
  skill("power-bi", "Power BI"),
]);

const relations = [
  relation(analyst, "sql"),
  relation(analyst, "python"),
  relation(analyst, "power-bi"),
  relation(developer, "python"),
];

const lookup: RoleSkillLookup =
  async (ids) => ({
    relations: relations.filter(
      (item) =>
        ids.includes(item.skillId)
    ),

    truncated: false,
  });

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - ROLE RANKING TESTS\n"
  );

  await test(
    "Demonstrated skill receives full weight",
    () => {
      assert.equal(
        getRoleSkillWeight(
          "demonstrated",
          "experienced"
        ),
        1
      );
    }
  );

  await test(
    "Fresher studied skills receive greater weight",
    () => {
      assert.ok(
        getRoleSkillWeight(
          "studied",
          "fresher"
        ) >

        getRoleSkillWeight(
          "studied",
          "experienced"
        )
      );
    }
  );

  await test(
    "Negated skills receive zero weight",
    () => {
      assert.equal(
        getRoleSkillWeight(
          "negated",
          "experienced"
        ),
        0
      );
    }
  );

  await test(
    "Aspirational skills receive zero weight",
    () => {
      assert.equal(
        getRoleSkillWeight(
          "aspirational",
          "fresher"
        ),
        0
      );
    }
  );

  await test(
    "Conflicting evidence receives reduced weight",
    () => {
      assert.equal(
        getRoleSkillWeight(
          "demonstrated",
          "experienced",
          true
        ),
        0.5
      );
    }
  );

  await test(
    "Positive skills are extracted",
    () => {
      assert.equal(
        extractRoleSkillEvidence(
          sample,
          "experienced"
        ).skills.length,
        3
      );
    }
  );

  await test(
    "Negative and incidental evidence excluded",
    () => {
      const input = document([
        skill(
          "sql",
          "SQL",
          "negated"
        ),

        skill(
          "python",
          "Python",
          "incidental"
        ),
      ]);

      const result =
        extractRoleSkillEvidence(
          input,
          "experienced"
        );

      assert.equal(
        result.skills.length,
        0
      );

      assert.equal(
        result.excludedCount,
        2
      );
    }
  );

  await test(
    "Repeated skills do not increase weight",
    () => {
      const first =
        extractRoleSkillEvidence(
          document([
            skill("sql", "SQL"),
          ]),
          "experienced"
        );

      const repeated =
        extractRoleSkillEvidence(
          document([
            skill(
              "sql",
              "SQL",
              "demonstrated",
              100
            ),
          ]),
          "experienced"
        );

      assert.deepEqual(
        first.skills,
        repeated.skills
      );
    }
  );

  await test(
    "Duplicate skill identifiers removed",
    () => {
      const result =
        extractRoleSkillEvidence(
          document([
            skill("sql", "SQL"),
            skill("sql", "SQL"),
          ]),
          "experienced"
        );

      assert.equal(
        result.skills.length,
        1
      );
    }
  );

  await test(
    "Skill extraction limit enforced",
    () => {
      const input = document(
        Array.from(
          { length: 201 },

          (_, index) =>
            skill(
              "skill-" + index,
              "Skill " + index
            )
        )
      );

      const result =
        extractRoleSkillEvidence(
          input,
          "experienced"
        );

      assert.equal(
        result.skills.length,
        200
      );

      assert.equal(
        result.truncated,
        true
      );
    }
  );

  await test(
    "Rare skills have greater specificity",
    () => {
      assert.ok(
        calculateSkillSpecificity(
          10,
          1000
        ) >

        calculateSkillSpecificity(
          900,
          1000
        )
      );
    }
  );

  await test(
    "Universal skill has zero specificity",
    () => {
      assert.equal(
        calculateSkillSpecificity(
          1000,
          1000
        ),
        0
      );
    }
  );

  await test(
    "Invalid frequency safely rejected",
    () => {
      assert.equal(
        calculateSkillSpecificity(
          1001,
          1000
        ),
        0
      );

      assert.equal(
        calculateSkillSpecificity(
          1,
          0
        ),
        0
      );
    }
  );

  await test(
    "Experienced header weight is preserved",
    () => {
      assert.equal(
        calculateTitleScore(
          candidate(analyst),
          "experienced"
        ),
        40
      );
    }
  );

  await test(
    "Fresher header weight is preserved",
    () => {
      assert.equal(
        calculateTitleScore(
          candidate(analyst),
          "fresher"
        ),
        25
      );
    }
  );

  await test(
    "Repeated title evidence does not inflate score",
    () => {
      const input =
        candidate(analyst);

      const repeated = {
        ...input,

        evidence: [
          ...input.evidence,
          ...input.evidence,
        ],
      };

      assert.equal(
        calculateTitleScore(
          input,
          "experienced"
        ),

        calculateTitleScore(
          repeated,
          "experienced"
        )
      );
    }
  );

  await test(
    "Essential relationship outranks optional",
    () => {
      const item =
        extractRoleSkillEvidence(
          sample,
          "experienced"
        ).skills[0];

      assert.ok(
        calculateSkillContribution(
          item,
          "essential",
          1
        ) >

        calculateSkillContribution(
          item,
          "optional",
          1
        )
      );
    }
  );

  await test(
    "Single skill cannot receive full skill score",
    () => {
      const item: RoleSkillEvidence = {
        skillId: "sql",
        sourceId: "esco-1.2.1",
        label: "SQL",
        normalizedLabel: "sql",
        context: "demonstrated",
        weight: 1,
        conflicting: false,
      };

      const match: RankedSkillMatch = {
        skill: item,
        relationType: "essential",
        specificity: 1,
        contribution: 1,
      };

      assert.equal(
        calculateOccupationSkillScore(
          [match],
          [item],
          item.sourceId,
          "experienced"
        ),
        5
      );
    }
  );

  await test(
    "Skills alone discover occupations",
    async () => {
      const result =
        await rankRoleCandidates(
          titles(),
          sample,
          "fresher",
          lookup
        );

      assert.equal(
        result.roles[0].occupation.id,
        analyst.id
      );

      assert.equal(
        result.roles[0].discovery,
        "skills"
      );
    }
  );

  await test(
    "Combined title and skills are retained",
    async () => {
      const result =
        await rankRoleCandidates(
          titles([
            candidate(analyst),
          ]),

          sample,
          "experienced",
          lookup
        );

      assert.equal(
        result.roles[0].discovery,
        "combined"
      );

      assert.ok(
        result.roles[0].titleScore > 0
      );

      assert.ok(
        result.roles[0].skillScore > 0
      );
    }
  );

  await test(
    "Title-only occupation remains available",
    async () => {
      const result =
        await rankRoleCandidates(
          titles([
            candidate(analyst),
          ]),

          document([]),
          "experienced"
        );

      assert.equal(
        result.roles[0].discovery,
        "title"
      );

      assert.equal(
        result.roles[0].score,
        40
      );
    }
  );

  await test(
    "Empty evidence does not fabricate roles",
    async () => {
      const result =
        await rankRoleCandidates(
          titles(),
          document([]),
          "experienced",

          async () => {
            throw new Error(
              "Unexpected lookup"
            );
          }
        );

      assert.equal(
        result.roles.length,
        0
      );
    }
  );

  await test(
    "Duplicate relationships do not inflate score",
    async () => {
      const first =
        await rankRoleCandidates(
          titles(),
          sample,
          "experienced",
          lookup
        );

      const repeated =
        await rankRoleCandidates(
          titles(),
          sample,
          "experienced",

          async () => ({
            relations: [
              ...relations,
              ...relations,
            ],

            truncated: false,
          })
        );

      assert.deepEqual(
        first.roles,
        repeated.roles
      );
    }
  );

  await test(
    "Unrequested skill relationships ignored",
    async () => {
      const result =
        await rankRoleCandidates(
          titles(),
          sample,
          "experienced",

          async () => ({
            relations: [
              relation(
                analyst,
                "unrequested"
              ),
            ],

            truncated: false,
          })
        );

      assert.equal(
        result.roles.length,
        0
      );
    }
  );

  await test(
    "Cross-source relationships ignored",
    async () => {
      const other = {
        ...analyst,
        source_id: "onet-31.0",
      };

      const result =
        await rankRoleCandidates(
          titles(),
          sample,
          "experienced",

          async () => ({
            relations: [
              relation(other, "sql"),
            ],

            truncated: false,
          })
        );

      assert.equal(
        result.roles.length,
        0
      );
    }
  );

  await test(
    "Partial NLP coverage propagates",
    async () => {
      const input = {
        ...sample,

        coverage: {
          ...sample.coverage,

          status: "partial" as const,
        },
      };

      const result =
        await rankRoleCandidates(
          titles(),
          input,
          "experienced",
          lookup
        );

      assert.equal(
        result.coverage.status,
        "partial"
      );
    }
  );

  await test(
    "Truncated relationship lookup propagates",
    async () => {
      const result =
        await rankRoleCandidates(
          titles(),
          sample,
          "experienced",

          async () => ({
            relations,
            truncated: true,
          })
        );

      assert.equal(
        result.coverage.truncated,
        true
      );
    }
  );

  await test(
    "Role ranking remains deterministic",
    async () => {
      const first =
        await rankRoleCandidates(
          titles(),
          sample,
          "fresher",
          lookup
        );

      const second =
        await rankRoleCandidates(
          titles(),
          sample,
          "fresher",
          lookup
        );

      assert.deepEqual(
        first,
        second
      );
    }
  );

  await test(
    "Ranking does not mutate inputs",
    async () => {
      const input = titles([
        candidate(analyst),
      ]);

      const before = JSON.stringify([
        input,
        sample,
      ]);

      await rankRoleCandidates(
        input,
        sample,
        "experienced",
        lookup
      );

      assert.equal(
        JSON.stringify([
          input,
          sample,
        ]),
        before
      );
    }
  );

  await test(
    "Database lookup failure propagates",
    async () => {
      await assert.rejects(
        () =>
          rankRoleCandidates(
            titles(),
            sample,
            "experienced",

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

  console.log(
    "\nROLE RANKING TEST SUMMARY"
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
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});