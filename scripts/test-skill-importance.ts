import assert from "node:assert/strict";

import {
  normalizeImportanceRating,
  getImportanceLevel,
  calculateSkillImportance,
  getSkillEvidenceStatus,
  classifyDocumentSkills,
  assessOccupationProfile,
} from "@/lib/skill-classification";

import type {
  OccupationalSkill,
  OccupationalRating,
  OccupationProfile,
  SkillRelationType,
  SkillMatch,
} from "@/lib/knowledge";

import type {
  AggregatedSkillEvidence,
  DocumentAnalysisResult,
  EvidenceContext,
} from "@/lib/nlp";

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

function createSkill(
  id = "skill-1",
  source = "esco-1.2.1",
  relation: SkillRelationType = "essential",
  type = "skill/competence"
): OccupationalSkill {
  return {
    id,

    source_id: source,

    external_id: id,

    label: "Example " + id,

    normalized_label:
      "example " + id,

    skill_type: type,

    reuse_level: null,

    description: null,

    status: "active",

    metadata: {},

    relation_type: relation,

    relation_source_id: source,

    relation_metadata: {},
  };
}

function createRating(
  overrides: Partial<OccupationalRating> = {}
): OccupationalRating {
  return {
    id: "rating-1",

    occupation_id: "occupation-1",

    source_id: "onet-31.0",

    skill_id: "skill-1",

    domain: "knowledge",

    element_id: "element-1",

    element_name: "Example",

    scale_id: "IM",

    scale_name: "Importance",

    category: "",

    data_value: 4,

    scale_min: 1,

    scale_max: 5,

    sample_size: 20,

    suppressed: false,

    not_relevant: false,

    metadata: {},

    ...overrides,
  };
}

function createEvidence(
  skill: OccupationalSkill,

  context: EvidenceContext =
    "demonstrated"
): AggregatedSkillEvidence {
  const match: SkillMatch = {
    ...skill,

    matched_alias: skill.label,

    match_type: "preferred",

    match_priority: 100,
  };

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

  contexts[context] = 1;

  return {
    skill: match,

    occurrenceCount: 1,

    contexts,

    sections: ["skills"],

    strongestContext: context,

    hasPositiveEvidence:
      context === "demonstrated" ||
      context === "listed" ||
      context === "studied",

    hasDemonstratedEvidence:
      context === "demonstrated",

    hasNegatedEvidence:
      context === "negated",

    conflictingEvidence: false,

    occurrences: [],
  };
}

function createDocument(
  skills: AggregatedSkillEvidence[]
): DocumentAnalysisResult {
  return {
    version: "1.0.0",

    preprocessingVersion: "1.0.0",

    sections: [],

    skills,

    coverage: {
      status:
        skills.length > 0
          ? "complete"
          : "empty",

      sectionCount: 1,

      tokenCount: skills.length,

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

function createProfile(
  skills: OccupationalSkill[]
): OccupationProfile {
  return {
    occupation: {
      id: "occupation-1",

      source_id: "esco-1.2.1",

      external_id: "occupation-1",

      title: "Example Occupation",

      normalized_title:
        "example occupation",

      description: null,

      classification_code: null,

      isco_group: null,

      status: "active",

      metadata: {},
    },

    skills,

    tasks: [],

    ratings: [],

    truncated: {
      skills: false,
      tasks: false,
      ratings: false,
    },
  };
}

const esco = createSkill();

const onet = createSkill(
  "skill-1",
  "onet-31.0",
  "knowledge",
  "knowledge"
);

console.log(
  "\nPOSTING GLOBAL - SKILL IMPORTANCE TESTS\n"
);

test("Minimum rating normalizes to zero", () => {
  assert.equal(
    normalizeImportanceRating(1, 1, 5),
    0
  );
});

test("Maximum rating normalizes to 100", () => {
  assert.equal(
    normalizeImportanceRating(5, 1, 5),
    100
  );
});

test("Intermediate rating normalization", () => {
  assert.equal(
    normalizeImportanceRating(4, 1, 5),
    75
  );
});

test("Null rating is rejected", () => {
  assert.equal(
    normalizeImportanceRating(null, 1, 5),
    null
  );
});

test("Invalid scale is rejected", () => {
  assert.equal(
    normalizeImportanceRating(3, 5, 1),
    null
  );
});

test("Equal scale bounds are rejected", () => {
  assert.equal(
    normalizeImportanceRating(3, 3, 3),
    null
  );
});

test("Out-of-range rating is rejected", () => {
  assert.equal(
    normalizeImportanceRating(6, 1, 5),
    null
  );
});

test("Non-finite rating is rejected", () => {
  assert.equal(
    normalizeImportanceRating(NaN, 1, 5),
    null
  );
});

test("Importance thresholds are consistent", () => {
  assert.equal(getImportanceLevel(75), "high");
  assert.equal(getImportanceLevel(50), "medium");
  assert.equal(getImportanceLevel(49), "low");
  assert.equal(getImportanceLevel(-1), "unverified");
});

test("ESCO essential relationship", () => {
  const result =
    calculateSkillImportance(
      esco,
      [],
      "occupation-1"
    );

  assert.equal(result.level, "essential");

  assert.equal(
    result.normalizedImportance,
    null
  );
});

test("ESCO optional relationship", () => {
  const skill = createSkill(
    "optional",
    "esco-1.2.1",
    "optional"
  );

  assert.equal(
    calculateSkillImportance(
      skill,
      [],
      "occupation-1"
    ).level,

    "supplementary"
  );
});

test("O*NET importance rating", () => {
  const result =
    calculateSkillImportance(
      onet,
      [createRating()],
      "occupation-1"
    );

  assert.equal(result.level, "high");

  assert.equal(
    result.normalizedImportance,
    75
  );
});

test("O*NET software relationship", () => {
  const skill = createSkill(
    "software",
    "onet-31.0",
    "software",
    "software"
  );

  assert.equal(
    calculateSkillImportance(
      skill,
      [],
      "occupation-1"
    ).level,

    "relevant"
  );
});

for (const [name, override] of [
  ["Suppressed rating", { suppressed: true }],
  ["Not relevant rating", { not_relevant: true }],
  ["Wrong rating scale", { scale_id: "LV" }],
  ["Wrong occupation", { occupation_id: "other" }],
  ["Wrong skill", { skill_id: "other" }],
  ["Wrong source", { source_id: "esco-1.2.1" }],
  ["Wrong domain", { domain: "work_activities" }],
] as [string, Partial<OccupationalRating>][]) {
  test(name + " is ignored", () => {
    assert.equal(
      calculateSkillImportance(
        onet,
        [createRating(override)],
        "occupation-1"
      ).level,

      "unverified"
    );
  });
}

test("Repeated identical ratings do not inflate importance", () => {
  assert.equal(
    calculateSkillImportance(
      onet,
      [createRating(), createRating()],
      "occupation-1"
    ).normalizedImportance,

    75
  );
});

test("Conflicting ratings remain unverified", () => {
  assert.equal(
    calculateSkillImportance(
      onet,
      [
        createRating(),
        createRating({ data_value: 3 }),
      ],
      "occupation-1"
    ).level,

    "unverified"
  );
});

test("Cross-source relationship is rejected", () => {
  const skill = {
    ...esco,

    relation_source_id: "onet-31.0",
  };

  assert.equal(
    calculateSkillImportance(
      skill,
      [],
      "occupation-1"
    ).level,

    "unverified"
  );
});

for (const [context, expected] of [
  ["demonstrated", "demonstrated"],
  ["listed", "listed"],
  ["studied", "studied"],
  ["negated", "not-evidenced"],
  ["aspirational", "not-evidenced"],
  ["incidental", "not-evidenced"],
  ["unknown", "not-evidenced"],
] as const) {
  test(
    context + " evidence assessment",
    () => {
      const result =
        classifyDocumentSkills(
          createDocument([
            createEvidence(esco, context),
          ]),
          "experienced"
        );

      assert.equal(
        getSkillEvidenceStatus(
          result.skills[0],
          true
        ),

        expected
      );
    }
  );
}

test("Conflicting evidence remains explicit", () => {
  const evidence =
    createEvidence(esco);

  evidence.conflictingEvidence = true;

  evidence.hasNegatedEvidence = true;

  evidence.contexts.negated = 1;

  const classification =
    classifyDocumentSkills(
      createDocument([evidence]),
      "experienced"
    );

  assert.equal(
    getSkillEvidenceStatus(
      classification.skills[0],
      true
    ),

    "conflicting"
  );
});

test("Missing evidence with incomplete coverage is unverified", () => {
  assert.equal(
    getSkillEvidenceStatus(
      undefined,
      false
    ),

    "unverified"
  );
});

test("Missing evidence is not a confirmed gap", () => {
  const classification =
    classifyDocumentSkills(
      createDocument([
        createEvidence(esco),
      ]),
      "experienced"
    );

  const result =
    assessOccupationProfile(
      createProfile([
        esco,
        createSkill("missing"),
      ]),

      classification,

      true
    );

  assert.equal(
    result.summary.notEvidencedCount,
    1
  );

  assert.equal(
    result.summary.potentialGapCount,
    0
  );

  assert.ok(
    result.skills.every(
      (item) => !item.potentialGap
    )
  );
});

test("Uncertain occupation blocks assessment", () => {
  const classification =
    classifyDocumentSkills(
      createDocument([
        createEvidence(esco),
      ]),
      "experienced"
    );

  const result =
    assessOccupationProfile(
      createProfile([esco]),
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

  assert.equal(result.skills.length, 0);
});

test("Exact skill identifier matches evidence", () => {
  const classification =
    classifyDocumentSkills(
      createDocument([
        createEvidence(esco),
      ]),
      "experienced"
    );

  const result =
    assessOccupationProfile(
      createProfile([esco]),
      classification,
      true
    );

  assert.equal(
    result.summary.demonstratedCount,
    1
  );

  assert.equal(
    result.status,
    "available"
  );
});

test("Duplicate occupational skills do not inflate counts", () => {
  const classification =
    classifyDocumentSkills(
      createDocument([
        createEvidence(esco),
      ]),
      "experienced"
    );

  const result =
    assessOccupationProfile(
      createProfile([esco, esco]),
      classification,
      true
    );

  assert.equal(
    result.summary.occupationalSkillCount,
    1
  );
});

test("Partial classification blocks recommendations", () => {
  const classification =
    classifyDocumentSkills(
      createDocument([
        createEvidence(esco),
      ]),
      "experienced"
    );

  classification.coverage.status =
    "partial";

  const result =
    assessOccupationProfile(
      createProfile([esco]),
      classification,
      true
    );

  assert.equal(result.status, "incomplete");

  assert.equal(
    result.allowRecommendations,
    false
  );
});

test("Truncated occupational profile blocks recommendations", () => {
  const classification =
    classifyDocumentSkills(
      createDocument([
        createEvidence(esco),
      ]),
      "experienced"
    );

  const profile =
    createProfile([esco]);

  profile.truncated.skills = true;

  const result =
    assessOccupationProfile(
      profile,
      classification,
      true
    );

  assert.equal(result.status, "incomplete");

  assert.equal(
    result.allowRecommendations,
    false
  );
});

test("Cross-source labels do not establish equivalence", () => {
  const classification =
    classifyDocumentSkills(
      createDocument([
        createEvidence(onet),
      ]),
      "experienced"
    );

  const result =
    assessOccupationProfile(
      createProfile([esco]),
      classification,
      true
    );

  assert.equal(
    result.summary.demonstratedCount,
    0
  );

  assert.equal(
    result.summary.potentialGapCount,
    0
  );
});

test("Assessment is deterministic", () => {
  const classification =
    classifyDocumentSkills(
      createDocument([
        createEvidence(esco),
      ]),
      "experienced"
    );

  const profile =
    createProfile([esco]);

  assert.deepEqual(
    assessOccupationProfile(
      profile,
      classification,
      true
    ),

    assessOccupationProfile(
      profile,
      classification,
      true
    )
  );
});

test("Assessment does not mutate inputs", () => {
  const classification =
    classifyDocumentSkills(
      createDocument([
        createEvidence(esco),
      ]),
      "experienced"
    );

  const profile =
    createProfile([esco]);

  const before =
    JSON.stringify([
      profile,
      classification,
    ]);

  assessOccupationProfile(
    profile,
    classification,
    true
  );

  assert.equal(
    JSON.stringify([
      profile,
      classification,
    ]),

    before
  );
});

console.log(
  "\nSKILL IMPORTANCE TEST SUMMARY"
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