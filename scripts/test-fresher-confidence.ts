import assert from "node:assert/strict";

import {
  assessRoleConfidence,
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

function createRole(
  id = "analyst",
  score = 35
): RankedRole {
  const matchedSkills:
    RankedSkillMatch[] = Array.from(
      { length: 4 },

      (_, index) => ({
        skill: {
          skillId: "skill-" + index,
          sourceId: "esco-1.2.1",
          label: "Skill " + index,
          normalizedLabel: "skill " + index,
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
      title: "Data Analyst",
      normalized_title: "data analyst",
      description: null,
      classification_code: null,
      isco_group: null,
      status: "active",
      metadata: {},
    },

    score,

    titleScore: 15,

    skillScore: score - 15,

    titleEvidence: [
      {
        phrase: {
          text: "Data Analyst",
          normalizedTerm: "data analyst",
          source: "projects",
          intent: "contextual",
          lineIndex: 10,
          start: 0,
          end: 12,
          strength: 45,
          wholeLine: true,
        },

        matchedAlias: "Data Analyst",
        matchType: "preferred",
        matchPriority: 100,
        strength: 45,
      },

      {
        phrase: {
          text: "Data Analyst",
          normalizedTerm: "data analyst",
          source: "education",
          intent: "contextual",
          lineIndex: 15,
          start: 0,
          end: 12,
          strength: 30,
          wholeLine: true,
        },

        matchedAlias: "Data Analyst",
        matchType: "preferred",
        matchPriority: 100,
        strength: 30,
      },
    ],

    matchedSkills,

    matchedSkillCount: 4,

    discovery: "combined",
  };
}

function ranking(
  roles: RankedRole[],
  careerLevel:
    | "fresher"
    | "experienced" = "fresher",
  partial = false
): RoleRankingResult {
  return {
    version: "1.0.0",

    careerLevel,

    roles,

    coverage: {
      status: partial
        ? "partial"
        : "complete",

      positiveSkillCount: 4,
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

function verifyBlocked(
  role: RankedRole
): void {
  const result =
    assessRoleConfidence(
      ranking([role])
    );

  assert.notEqual(
    result.status,
    "high"
  );

  assert.equal(
    result.allowRoleRecommendations,
    false
  );
}

console.log(
  "\nPOSTING GLOBAL - FRESHER CONFIDENCE TESTS\n"
);

test(
  "Corroborated fresher does not require a declared title",
  () => {
    const result =
      assessRoleConfidence(
        ranking([createRole()])
      );

    assert.equal(result.status, "high");

    assert.equal(
      result.allowRoleRecommendations,
      true
    );
  }
);

test(
  "Experienced title-free policy remains unchanged",
  () => {
    const result =
      assessRoleConfidence(
        ranking(
          [createRole()],
          "experienced"
        )
      );

    assert.equal(
      result.status,
      "moderate"
    );

    assert.equal(
      result.allowRoleRecommendations,
      false
    );
  }
);

test(
  "Listed skills alone cannot establish high confidence",
  () => {
    const role = createRole();

    role.matchedSkills =
      role.matchedSkills.map(
        (item) => ({
          ...item,

          skill: {
            ...item.skill,
            context: "listed",
            weight: 0.7,
          },
        })
      );

    verifyBlocked(role);
  }
);

test(
  "Studied skills alone cannot establish high confidence",
  () => {
    const role = createRole();

    role.matchedSkills =
      role.matchedSkills.map(
        (item) => ({
          ...item,

          skill: {
            ...item.skill,
            context: "studied",
            weight: 0.8,
          },
        })
      );

    verifyBlocked(role);
  }
);

test(
  "Conflicting skills cannot corroborate a fresher role",
  () => {
    const role = createRole();

    role.matchedSkills =
      role.matchedSkills.map(
        (item) => ({
          ...item,

          skill: {
            ...item.skill,
            conflicting: true,
          },
        })
      );

    verifyBlocked(role);
  }
);

test(
  "Duplicate skills cannot inflate confidence",
  () => {
    const role = createRole();

    role.matchedSkills = Array.from(
      { length: 10 },
      () => role.matchedSkills[0]
    );

    role.matchedSkillCount = 10;

    verifyBlocked(role);
  }
);

test(
  "Generic skills cannot establish high confidence",
  () => {
    const role = createRole();

    role.matchedSkills =
      role.matchedSkills.map(
        (item) => ({
          ...item,
          specificity: 0.1,
        })
      );

    verifyBlocked(role);
  }
);

test(
  "Single supporting source is insufficient",
  () => {
    const role = createRole();

    role.titleEvidence = [
      role.titleEvidence[0],
    ];

    verifyBlocked(role);
  }
);

test(
  "Aspirational evidence is excluded",
  () => {
    const role = createRole();

    role.titleEvidence =
      role.titleEvidence.map(
        (item) => ({
          ...item,

          phrase: {
            ...item.phrase,
            intent: "aspirational",
          },
        })
      );

    verifyBlocked(role);
  }
);

test(
  "Skills without practical or academic title evidence remain tentative",
  () => {
    const role = createRole();

    role.titleEvidence = [];

    verifyBlocked(role);
  }
);

test(
  "Incomplete ranking blocks fresher recommendations",
  () => {
    const result =
      assessRoleConfidence(
        ranking(
          [createRole()],
          "fresher",
          true
        )
      );

    assert.equal(
      result.status,
      "incomplete"
    );

    assert.equal(
      result.allowRoleRecommendations,
      false
    );
  }
);

test(
  "Close competitors remain ambiguous",
  () => {
    const result =
      assessRoleConfidence(
        ranking([
          createRole("first", 35),
          createRole("second", 34),
        ])
      );

    assert.equal(
      result.status,
      "ambiguous"
    );

    assert.equal(
      result.allowRoleRecommendations,
      false
    );
  }
);

test(
  "Insufficient fresher confidence margin blocks recommendations",
  () => {
    const result =
      assessRoleConfidence(
        ranking([
          createRole("first", 50),
          createRole("second", 41),
        ])
      );

    assert.equal(
      result.status,
      "moderate"
    );

    assert.equal(
      result.allowRoleRecommendations,
      false
    );
  }
);

test(
  "Clearly separated corroborated fresher role is eligible",
  () => {
    const result =
      assessRoleConfidence(
        ranking([
          createRole("first", 35),
          createRole("second", 15),
        ])
      );

    assert.equal(
      result.status,
      "high"
    );

    assert.equal(
      result.primaryRole?.occupation.id,
      "first"
    );
  }
);

test(
  "Low overall score remains insufficient",
  () => {
    const result =
      assessRoleConfidence(
        ranking([
          createRole("weak", 1),
        ])
      );

    assert.equal(
      result.status,
      "insufficient"
    );
  }
);

test(
  "Fresher confidence remains deterministic",
  () => {
    const input = ranking([
      createRole(),
    ]);

    assert.deepEqual(
      assessRoleConfidence(input),
      assessRoleConfidence(input)
    );
  }
);

test(
  "Confidence assessment does not mutate input",
  () => {
    const input = ranking([
      createRole(),
    ]);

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
  "\nFRESHER CONFIDENCE TEST SUMMARY"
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