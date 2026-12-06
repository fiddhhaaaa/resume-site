import assert from "node:assert/strict";

import {
  assessRoleConfidence,
  hasStrongDeclaredTitle,
  countDemonstratedSkills,
} from "@/lib/role-detection";

import type {
  RankedRole,
  RankedSkillMatch,
  RoleRankingResult,
} from "@/lib/role-detection";

let passed = 0;
let failed = 0;

function test(
  name: string,
  run: () => void
): void {
  try {
    run();

    passed++;

    console.log("PASS - " + name);
  } catch (error) {
    failed++;

    console.error("FAIL - " + name);
    console.error(error);
  }
}

function role(
  id: string,
  title: string,
  score: number,
  declared = false,
  skillCount = 0
): RankedRole {
  const matchedSkills:
    RankedSkillMatch[] = Array.from(
      { length: skillCount },

      (_, index) => ({
        skill: {
          skillId: "skill-" + index,

          sourceId: "esco-1.2.1",

          label: "Skill " + index,

          normalizedLabel:
            "skill " + index,

          context: "demonstrated",

          weight: 1,

          conflicting: false,
        },

        relationType: "essential",

        specificity: 0.9,

        contribution: 0.9,
      })
    );

  return {
    occupation: {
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
    },

    score,

    titleScore: declared
      ? Math.min(score, 40)
      : 0,

    skillScore: declared
      ? Math.max(0, score - 40)
      : score,

    titleEvidence: declared
      ? [
          {
            phrase: {
              text: title,

              normalizedTerm:
                title.toLowerCase(),

              source: "header",

              intent: "declared",

              lineIndex: 1,

              start: 0,

              end: title.length,

              strength: 100,

              wholeLine: true,
            },

            matchedAlias: title,

            matchType: "preferred",

            matchPriority: 100,

            strength: 100,
          },
        ]
      : [],

    matchedSkills,

    matchedSkillCount: skillCount,

    discovery: declared
      ? skillCount > 0
        ? "combined"
        : "title"
      : "skills",
  };
}

function ranking(
  roles: RankedRole[],
  partial = false
): RoleRankingResult {
  return {
    version: "1.0.0",

    careerLevel: "experienced",

    roles,

    coverage: {
      status: partial
        ? "partial"
        : "complete",

      positiveSkillCount: 5,

      excludedSkillCount: 0,

      relationshipCount: 10,

      discoveredOccupationCount:
        roles.length,

      returnedOccupationCount:
        roles.length,

      truncated: partial,
    },

    warnings: [],
  };
}

const analyst = role(
  "analyst",
  "Data Analyst",
  50,
  true,
  3
);

const developer = role(
  "developer",
  "Software Developer",
  10,
  false,
  3
);

console.log(
  "\nPOSTING GLOBAL - ROLE CONFIDENCE TESTS\n"
);

test(
  "Empty ranking produces insufficient evidence",
  () => {
    const result =
      assessRoleConfidence(ranking([]));

    assert.equal(
      result.status,
      "insufficient"
    );

    assert.equal(
      result.primaryRole,
      null
    );
  }
);

test(
  "Partial coverage blocks role identification",
  () => {
    const result =
      assessRoleConfidence(
        ranking([analyst], true)
      );

    assert.equal(
      result.status,
      "incomplete"
    );

    assert.equal(
      result.primaryRole,
      null
    );
  }
);

test(
  "Strong declared title is recognized",
  () => {
    assert.equal(
      hasStrongDeclaredTitle(analyst),
      true
    );
  }
);

test(
  "Skills-only candidate has no declared title",
  () => {
    assert.equal(
      hasStrongDeclaredTitle(developer),
      false
    );
  }
);

test(
  "Demonstrated skills are counted",
  () => {
    assert.equal(
      countDemonstratedSkills(analyst),
      3
    );
  }
);

test(
  "Corroborated declared role receives high confidence",
  () => {
    const result =
      assessRoleConfidence(
        ranking([analyst, developer])
      );

    assert.equal(
      result.status,
      "high"
    );

    assert.equal(
      result.primaryRole?.occupation.id,
      "analyst"
    );
  }
);

test(
  "High confidence permits role recommendations",
  () => {
    const result =
      assessRoleConfidence(
        ranking([analyst])
      );

    assert.equal(
      result.allowRoleRecommendations,
      true
    );
  }
);

test(
  "Title alone receives moderate confidence",
  () => {
    const result =
      assessRoleConfidence(
        ranking([
          role(
            "analyst",
            "Data Analyst",
            40,
            true
          ),
        ])
      );

    assert.equal(
      result.status,
      "moderate"
    );
  }
);

test(
  "Moderate confidence blocks automatic recommendations",
  () => {
    const result =
      assessRoleConfidence(
        ranking([
          role(
            "analyst",
            "Data Analyst",
            40,
            true
          ),
        ])
      );

    assert.equal(
      result.allowRoleRecommendations,
      false
    );
  }
);

test(
  "Single skill is insufficient",
  () => {
    const result =
      assessRoleConfidence(
        ranking([
          role(
            "analyst",
            "Data Analyst",
            5,
            false,
            1
          ),
        ])
      );

    assert.equal(
      result.status,
      "insufficient"
    );
  }
);

test(
  "Skills-only evidence can produce tentative role",
  () => {
    const result =
      assessRoleConfidence(
        ranking([developer])
      );

    assert.equal(
      result.status,
      "moderate"
    );
  }
);

test(
  "Low score is insufficient",
  () => {
    const result =
      assessRoleConfidence(
        ranking([
          role(
            "weak",
            "Weak Candidate",
            1,
            false,
            3
          ),
        ])
      );

    assert.equal(
      result.status,
      "insufficient"
    );
  }
);

test(
  "Live benchmark close scores are ambiguous",
  () => {
    const result =
      assessRoleConfidence(
        ranking([
          role(
            "database",
            "Database Developer",
            9.94,
            false,
            3
          ),

          role(
            "warehouse",
            "Data Warehouse Designer",
            9.93,
            false,
            3
          ),

          role(
            "analyst",
            "Data Analyst",
            9.92,
            false,
            2
          ),
        ])
      );

    assert.equal(
      result.status,
      "ambiguous"
    );

    assert.equal(
      result.primaryRole,
      null
    );
  }
);

test(
  "Equal scores remain ambiguous",
  () => {
    const result =
      assessRoleConfidence(
        ranking([
          developer,

          role(
            "other",
            "Other Developer",
            10,
            false,
            3
          ),
        ])
      );

    assert.equal(
      result.status,
      "ambiguous"
    );
  }
);

test(
  "Relative score margin detects ambiguity",
  () => {
    const result =
      assessRoleConfidence(
        ranking([
          analyst,

          role(
            "other",
            "Business Analyst",
            45,
            false,
            3
          ),
        ])
      );

    assert.equal(
      result.status,
      "ambiguous"
    );
  }
);

test(
  "Multiple declared titles remain unresolved",
  () => {
    const result =
      assessRoleConfidence(
        ranking([
          analyst,

          role(
            "other",
            "Business Analyst",
            30,
            true,
            2
          ),
        ])
      );

    assert.equal(
      result.status,
      "ambiguous"
    );
  }
);

test(
  "Absolute score margin is correct",
  () => {
    const result =
      assessRoleConfidence(
        ranking([analyst, developer])
      );

    assert.equal(
      result.absoluteMargin,
      40
    );
  }
);

test(
  "Relative score margin is correct",
  () => {
    const result =
      assessRoleConfidence(
        ranking([analyst, developer])
      );

    assert.equal(
      result.relativeMargin,
      0.8
    );
  }
);

test(
  "Single candidate does not fabricate margin",
  () => {
    const result =
      assessRoleConfidence(
        ranking([analyst])
      );

    assert.equal(
      result.absoluteMargin,
      null
    );

    assert.equal(
      result.relativeMargin,
      null
    );
  }
);

test(
  "Repeated skills do not inflate corroboration",
  () => {
    const input = {
      ...analyst,

      matchedSkills: [
        analyst.matchedSkills[0],
        analyst.matchedSkills[0],
      ],
    };

    assert.equal(
      countDemonstratedSkills(input),
      1
    );
  }
);

test(
  "Conflicting skills do not corroborate role",
  () => {
    const input = {
      ...analyst,

      matchedSkills:
        analyst.matchedSkills.map(
          (item) => ({
            ...item,

            skill: {
              ...item.skill,

              conflicting: true,
            },
          })
        ),
    };

    assert.equal(
      countDemonstratedSkills(input),
      0
    );
  }
);

test(
  "Aspirational title is not declared evidence",
  () => {
    const input: RankedRole = {
      ...analyst,

      titleEvidence:
        analyst.titleEvidence.map(
          (item) => ({
            ...item,

            phrase: {
              ...item.phrase,

              intent: "aspirational",
            },
          })
        ),
    };

    assert.equal(
      hasStrongDeclaredTitle(input),
      false
    );
  }
);

test(
  "Alternative roles are limited",
  () => {
    const roles = Array.from(
      { length: 10 },

      (_, index) =>
        role(
          "role-" + index,
          "Role " + index,
          10,
          false,
          3
        )
    );

    const result =
      assessRoleConfidence(
        ranking(roles)
      );

    assert.equal(
      result.alternatives.length,
      5
    );
  }
);

test(
  "Primary role is excluded from alternatives",
  () => {
    const result =
      assessRoleConfidence(
        ranking([analyst, developer])
      );

    assert.ok(
      result.alternatives.every(
        (item) =>
          item.occupation.id !==
          result.primaryRole?.occupation.id
      )
    );
  }
);

test(
  "Confidence assessment is deterministic",
  () => {
    const input =
      ranking([analyst, developer]);

    assert.deepEqual(
      assessRoleConfidence(input),
      assessRoleConfidence(input)
    );
  }
);

test(
  "Confidence assessment does not mutate input",
  () => {
    const input =
      ranking([developer, analyst]);

    const before =
      JSON.stringify(input);

    assessRoleConfidence(input);

    assert.equal(
      JSON.stringify(input),
      before
    );
  }
);

console.log(
  "\nROLE CONFIDENCE TEST SUMMARY"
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