import assert from "node:assert/strict";

import {
  RELEVANCE_CONFIG,
  getRelevanceWeights,
  roundRelevancePoints,
  isCoreOccupationalSkill,
  isSupplementaryOccupationalSkill,
  calculateEvidenceStrength,
  calculateRelevanceComponents,
  scoreOccupationalRelevance,
} from "@/lib/relevance";

import type {
  RelevanceCareerLevel,
  RelevanceEvidenceRecord,
  RelevanceCoverageResult,
  RelevanceComponentId,
} from "@/lib/relevance";

import type {
  ResumeSkillAnalysisResult,
} from "@/lib/skill-classification";

let passed = 0;
let failed = 0;

function test(
  name: string,

  run: () => void
): void {
  try {
    run();

    passed++;

    console.log(
      "PASS - " + name
    );
  } catch (error) {
    failed++;

    console.error(
      "FAIL - " + name
    );

    console.error(error);
  }
}

function createEvidence(
  id = "skill-1",

  importance:
    RelevanceEvidenceRecord["importance"] =
      "essential",

  evidenceStatus:
    RelevanceEvidenceRecord["evidenceStatus"] =
      "demonstrated",

  evidenceWeight = 1
): RelevanceEvidenceRecord {
  return {
    skillId: id,

    sourceId: "esco-1.2.1",

    label: "Example " + id,

    importance,

    normalizedImportance: null,

    evidenceStatus,

    evidenceWeight,
  };
}

function createCoverage(
  level: RelevanceCareerLevel =
    "experienced",

  evidence: RelevanceEvidenceRecord[] = [
    createEvidence("skill-1"),
    createEvidence("skill-2"),
    createEvidence("skill-3"),
  ]
): RelevanceCoverageResult {
  return {
    status: "eligible",

    careerLevel: level,

    occupationId: "occupation-1",

    occupationTitle:
      "Example Occupation",

    occupationSourceId:
      "esco-1.2.1",

    occupationalSkillCount:
      evidence.length,

    matchedSkillCount:
      evidence.length,

    verifiedImportanceSkillCount:
      evidence.length,

    demonstratedSkillCount:
      evidence.filter(
        (item) =>
          item.evidenceStatus ===
          "demonstrated"
      ).length,

    listedSkillCount:
      evidence.filter(
        (item) =>
          item.evidenceStatus ===
          "listed"
      ).length,

    studiedSkillCount:
      evidence.filter(
        (item) =>
          item.evidenceStatus ===
          "studied"
      ).length,

    conflictingSkillCount: 0,

    notEvidencedSkillCount: 0,

    unverifiedSkillCount: 0,

    evidence,

    allowEvidenceAssessment: true,

    allowOverallScore: false,

    allowRecommendations: true,

    issues: [],
  };
}

function createAnalysis(
  level: RelevanceCareerLevel =
    "experienced",

  evidence: RelevanceEvidenceRecord[] = [
    createEvidence("skill-1"),
    createEvidence("skill-2"),
    createEvidence("skill-3"),
  ],

  educational = false
): ResumeSkillAnalysisResult {
  const sectionId =
    educational
      ? "education-1"
      : "skills-1";

  const section =
    educational
      ? "education"
      : "skills";

  const originalSkills =
    evidence.map(
      (item) => ({
        skill: {
          id: item.skillId,

          source_id: item.sourceId,

          label: item.label,

          normalized_label:
            item.label.toLowerCase(),
        },

        evidenceWeight:
          item.evidenceWeight,

        hasPositiveEvidence: true,

        hasDemonstratedEvidence:
          item.evidenceStatus ===
          "demonstrated",

        hasNegatedEvidence: false,

        conflictingEvidence: false,

        contexts: {
          demonstrated:
            item.evidenceStatus ===
            "demonstrated"
              ? 1
              : 0,

          listed:
            item.evidenceStatus ===
            "listed"
              ? 1
              : 0,

          studied:
            item.evidenceStatus ===
            "studied" || educational
              ? 1
              : 0,

          aspirational: 0,

          negated: 0,

          incidental: 0,

          unknown: 0,
        },

        occurrences: [
          {
            sectionId,

            section,

            context:
              educational
                ? "studied"
                : item.evidenceStatus,
          },
        ],
      })
    );

  const assessmentSkills =
    evidence.map(
      (item) => ({
        skillId: item.skillId,

        sourceId: item.sourceId,

        label: item.label,

        importance: {
          skillId: item.skillId,

          sourceId: item.sourceId,

          level: item.importance,

          relationType:
            item.importance ===
            "essential"
              ? "essential"
              : "optional",

          method:
            "esco-relationship",

          normalizedImportance: null,

          reasons: [],
        },

        evidenceStatus:
          item.evidenceStatus,

        evidenceWeight:
          item.evidenceWeight,

        recognizedInResume: true,

        potentialGap: false,
      })
    );

  // Focused synthetic fixture containing
  // fields consumed by the scoring engine.

  return {
    version: "1.0.0",

    careerLevel: level,

    detection: {
      careerLevel: level,

      confidence: {
        status: "high",

        allowRoleRecommendations:
          true,

        primaryRole: {
          occupation: {
            id: "occupation-1",

            title:
              "Example Occupation",

            source_id:
              "esco-1.2.1",
          },
        },
      },

      document: {
        sections: [
          {
            input: {
              id: sectionId,

              section,
            },
          },
        ],

        skills: originalSkills,

        coverage: {
          status: "complete",

          truncated: false,
        },
      },

      ranking: {
        coverage: {
          status: "complete",

          truncated: false,
        },
      },
    },

    classification: {
      careerLevel: level,

      skills: originalSkills,

      coverage: {
        status: "complete",

        truncated: false,
      },
    },

    assessment: {
      status: "available",

      occupationId: "occupation-1",

      occupationTitle:
        "Example Occupation",

      skills: assessmentSkills,

      allowRecommendations: true,

      summary: {
        occupationalSkillCount:
          evidence.length,
      },
    },

    coverage: {
      status: "complete",

      nlpComplete: true,

      roleDetectionComplete: true,

      classificationComplete: true,

      occupationalAssessmentAvailable:
        true,

      allowRoleRecommendations:
        true,
    },

    warnings: [],
  } as unknown as ResumeSkillAnalysisResult;
}

function getComponent(
  id: RelevanceComponentId,

  analysis = createAnalysis(),

  coverage = createCoverage()
) {
  const result =
    calculateRelevanceComponents(
      analysis,
      coverage
    ).find(
      (item) =>
        item.id === id
    );

  assert.ok(result);

  return result;
}

console.log(
  "\nPOSTING GLOBAL - RELEVANCE SCORING TESTS\n"
);

test("Relevance points round correctly", () => {
  assert.equal(
    roundRelevancePoints(12.3456),
    12.35
  );
});

test("Non-finite points are rejected", () => {
  assert.throws(
    () => roundRelevancePoints(NaN),
    /Invalid relevance points/
  );
});

test("ESCO essential skills are core skills", () => {
  assert.equal(
    isCoreOccupationalSkill(
      createEvidence()
    ),
    true
  );
});

test("O*NET high importance skills are core skills", () => {
  assert.equal(
    isCoreOccupationalSkill(
      createEvidence(
        "skill-1",
        "high"
      )
    ),
    true
  );
});

test("ESCO supplementary skills are recognized", () => {
  assert.equal(
    isSupplementaryOccupationalSkill(
      createEvidence(
        "skill-1",
        "supplementary"
      )
    ),
    true
  );
});

test("O*NET medium importance skills are supplementary", () => {
  assert.equal(
    isSupplementaryOccupationalSkill(
      createEvidence(
        "skill-1",
        "medium"
      )
    ),
    true
  );
});

test("O*NET low importance skills are supplementary", () => {
  assert.equal(
    isSupplementaryOccupationalSkill(
      createEvidence(
        "skill-1",
        "low"
      )
    ),
    true
  );
});

test("Relevant software is supplementary", () => {
  assert.equal(
    isSupplementaryOccupationalSkill(
      createEvidence(
        "skill-1",
        "relevant"
      )
    ),
    true
  );
});

test("Unverified importance belongs to neither component", () => {
  const item =
    createEvidence(
      "skill-1",
      "unverified"
    );

  assert.equal(
    isCoreOccupationalSkill(item),
    false
  );

  assert.equal(
    isSupplementaryOccupationalSkill(item),
    false
  );
});

test("Core and supplementary groups are independent", () => {
  const item =
    createEvidence();

  assert.equal(
    isSupplementaryOccupationalSkill(item),
    false
  );
});

test("Empty evidence has no numeric strength", () => {
  assert.equal(
    calculateEvidenceStrength([]),
    null
  );
});

test("Full evidence strength equals one", () => {
  assert.equal(
    calculateEvidenceStrength([
      createEvidence("skill-1"),
      createEvidence("skill-2"),
    ]),
    1
  );
});

test("Evidence strength uses the mean weight", () => {
  const result =
    calculateEvidenceStrength([
      createEvidence("skill-1"),

      createEvidence(
        "skill-2",
        "essential",
        "listed",
        0.6
      ),
    ]);

  assert.equal(result, 0.8);
});

test("Duplicate evidence is rejected", () => {
  assert.throws(
    () =>
      calculateEvidenceStrength([
        createEvidence("skill-1"),
        createEvidence("skill-1"),
      ]),
    /Duplicate relevance evidence/
  );
});

test("Negative evidence weight is rejected", () => {
  assert.throws(
    () =>
      calculateEvidenceStrength([
        createEvidence(
          "skill-1",
          "essential",
          "listed",
          -1
        ),
      ]),
    /Invalid relevance evidence weight/
  );
});

test("Zero evidence weight is rejected", () => {
  assert.throws(
    () =>
      calculateEvidenceStrength([
        createEvidence(
          "skill-1",
          "essential",
          "listed",
          0
        ),
      ]),
    /Invalid relevance evidence weight/
  );
});

test("Evidence weight above one is rejected", () => {
  assert.throws(
    () =>
      calculateEvidenceStrength([
        createEvidence(
          "skill-1",
          "essential",
          "listed",
          1.5
        ),
      ]),
    /Invalid relevance evidence weight/
  );
});

test("Non-finite evidence weight is rejected", () => {
  assert.throws(
    () =>
      calculateEvidenceStrength([
        createEvidence(
          "skill-1",
          "essential",
          "listed",
          NaN
        ),
      ]),
    /Invalid relevance evidence weight/
  );
});

test("Four relevance components are returned", () => {
  assert.equal(
    calculateRelevanceComponents(
      createAnalysis(),
      createCoverage()
    ).length,
    4
  );
});

test("Experienced component maximums total 100", () => {
  const result =
    calculateRelevanceComponents(
      createAnalysis(),
      createCoverage()
    );

  assert.equal(
    result.reduce(
      (sum, item) =>
        sum + item.max,
      0
    ),
    100
  );
});

test("Fresher component maximums total 100", () => {
  const result =
    calculateRelevanceComponents(
      createAnalysis("fresher"),
      createCoverage("fresher")
    );

  assert.equal(
    result.reduce(
      (sum, item) =>
        sum + item.max,
      0
    ),
    100
  );
});

test("Experienced core evidence maximum is correct", () => {
  assert.equal(
    getComponent("coreAlignment").points,
    45
  );
});

test("Fresher core evidence maximum is correct", () => {
  assert.equal(
    getComponent(
      "coreAlignment",
      createAnalysis("fresher"),
      createCoverage("fresher")
    ).points,
    40
  );
});

test("Mixed core evidence strength is correct", () => {
  const evidence = [
    createEvidence("skill-1"),

    createEvidence("skill-2"),

    createEvidence(
      "skill-3",
      "essential",
      "listed",
      0.6
    ),
  ];

  assert.equal(
    getComponent(
      "coreAlignment",
      createAnalysis(
        "experienced",
        evidence
      ),
      createCoverage(
        "experienced",
        evidence
      )
    ).points,
    39
  );
});

test("Missing supplementary evidence is unassessed", () => {
  const result =
    getComponent(
      "supplementaryAlignment"
    );

  assert.equal(
    result.status,
    "unassessed"
  );

  assert.equal(
    result.points,
    null
  );
});

test("Small component samples remain partial", () => {
  const evidence = [
    createEvidence("skill-1"),
  ];

  const result =
    getComponent(
      "coreAlignment",
      createAnalysis(
        "experienced",
        evidence
      ),
      createCoverage(
        "experienced",
        evidence
      )
    );

  assert.equal(
    result.status,
    "partial"
  );

  assert.equal(
    result.points,
    null
  );
});

test("Supplementary evidence is scored separately", () => {
  const evidence = [
    createEvidence(
      "skill-1",
      "supplementary"
    ),

    createEvidence(
      "skill-2",
      "supplementary"
    ),

    createEvidence(
      "skill-3",
      "supplementary"
    ),
  ];

  assert.equal(
    getComponent(
      "supplementaryAlignment",
      createAnalysis(
        "experienced",
        evidence
      ),
      createCoverage(
        "experienced",
        evidence
      )
    ).points,
    15
  );
});

test("Practical evidence maximum is correct", () => {
  assert.equal(
    getComponent(
      "practicalEvidence"
    ).points,
    30
  );
});

test("Practical evidence proportion is correct", () => {
  const evidence = [
    createEvidence("skill-1"),

    createEvidence("skill-2"),

    createEvidence("skill-3"),

    createEvidence(
      "skill-4",
      "essential",
      "listed",
      0.6
    ),
  ];

  assert.equal(
    getComponent(
      "practicalEvidence",
      createAnalysis(
        "experienced",
        evidence
      ),
      createCoverage(
        "experienced",
        evidence
      )
    ).points,
    22.5
  );
});

test("Missing demonstrated evidence is unassessed", () => {
  const evidence = [
    createEvidence(
      "skill-1",
      "essential",
      "listed",
      0.6
    ),
  ];

  const result =
    getComponent(
      "practicalEvidence",
      createAnalysis(
        "experienced",
        evidence
      ),
      createCoverage(
        "experienced",
        evidence
      )
    );

  assert.equal(
    result.points,
    null
  );
});

test("Missing educational evidence is unassessed", () => {
  assert.equal(
    getComponent(
      "educationalEvidence"
    ).points,
    null
  );
});

test("Experienced educational evidence weighting", () => {
  const evidence = [
    createEvidence("skill-1"),
    createEvidence("skill-2"),
    createEvidence("skill-3"),
  ];

  assert.equal(
    getComponent(
      "educationalEvidence",

      createAnalysis(
        "experienced",
        evidence,
        true
      ),

      createCoverage(
        "experienced",
        evidence
      )
    ).points,
    5
  );
});

test("Fresher educational evidence weighting", () => {
  const evidence = [
    createEvidence("skill-1"),
    createEvidence("skill-2"),
    createEvidence("skill-3"),
  ];

  assert.equal(
    getComponent(
      "educationalEvidence",

      createAnalysis(
        "fresher",
        evidence,
        true
      ),

      createCoverage(
        "fresher",
        evidence
      )
    ).points,
    20
  );
});

test("Studied evidence outside education does not establish educational context", () => {
  const evidence = [
    createEvidence(
      "skill-1",
      "essential",
      "studied",
      0.8
    ),

    createEvidence(
      "skill-2",
      "essential",
      "studied",
      0.8
    ),

    createEvidence(
      "skill-3",
      "essential",
      "studied",
      0.8
    ),
  ];

  assert.equal(
    getComponent(
      "educationalEvidence",

      createAnalysis(
        "fresher",
        evidence
      ),

      createCoverage(
        "fresher",
        evidence
      )
    ).points,
    null
  );
});

test("Ineligible coverage blocks all components", () => {
  const coverage =
    createCoverage();

  coverage.status =
    "incomplete";

  const result =
    calculateRelevanceComponents(
      createAnalysis(),
      coverage
    );

  assert.ok(
    result.every(
      (item) =>
        item.points === null &&
        item.status === "unassessed"
    )
  );
});

test("Evidence assessment restriction is respected", () => {
  const coverage =
    createCoverage();

  coverage.allowEvidenceAssessment =
    false;

  assert.ok(
    calculateRelevanceComponents(
      createAnalysis(),
      coverage
    ).every(
      (item) =>
        item.points === null
    )
  );
});

test("Career level mismatch is rejected", () => {
  assert.throws(
    () =>
      calculateRelevanceComponents(
        createAnalysis("fresher"),
        createCoverage("experienced")
      ),
    /career level mismatch/
  );
});

test("Component scores remain bounded", () => {
  const result =
    calculateRelevanceComponents(
      createAnalysis(),
      createCoverage()
    );

  assert.ok(
    result.every(
      (item) =>
        item.points === null ||
        (
          item.points >= 0 &&
          item.points <= item.max
        )
    )
  );
});

test("Component assessed maximums are consistent", () => {
  const result =
    calculateRelevanceComponents(
      createAnalysis(),
      createCoverage()
    );

  for (const item of result) {
    assert.equal(
      item.assessedMax +
      item.unassessedMax,
      item.max
    );
  }
});

test("Component labels match configuration", () => {
  const result =
    calculateRelevanceComponents(
      createAnalysis(),
      createCoverage()
    );

  for (const item of result) {
    assert.equal(
      item.label,
      RELEVANCE_CONFIG.components[
        item.id
      ]
    );
  }
});

test("Eligible occupational scoring is provisional", () => {
  const result =
    scoreOccupationalRelevance(
      createAnalysis()
    );

  assert.equal(
    result.status,
    "provisional"
  );
});

test("Overall relevance score remains unavailable", () => {
  const result =
    scoreOccupationalRelevance(
      createAnalysis()
    );

  assert.equal(
    result.score,
    null
  );

  assert.equal(
    result.coverage.allowOverallScore,
    false
  );
});

test("Ambiguous role produces no relevance score", () => {
  const analysis =
    createAnalysis();

  analysis.detection.confidence.status =
    "ambiguous";

  analysis.detection.confidence.primaryRole =
    null;

  const result =
    scoreOccupationalRelevance(
      analysis
    );

  assert.equal(
    result.status,
    "role-uncertain"
  );

  assert.equal(
    result.score,
    null
  );

  assert.ok(
    result.components.every(
      (item) =>
        item.points === null
    )
  );
});

test("Incomplete NLP produces no relevance score", () => {
  const analysis =
    createAnalysis();

  analysis.detection.document.coverage.status =
    "partial";

  const result =
    scoreOccupationalRelevance(
      analysis
    );

  assert.equal(
    result.status,
    "incomplete"
  );

  assert.equal(
    result.score,
    null
  );
});

test("Insufficient evidence produces no relevance score", () => {
  const result =
    scoreOccupationalRelevance(
      createAnalysis(
        "experienced",
        [
          createEvidence("skill-1"),
        ]
      )
    );

  assert.equal(
    result.status,
    "insufficient-evidence"
  );

  assert.equal(
    result.score,
    null
  );
});

test("Occupation identifiers are preserved", () => {
  const result =
    scoreOccupationalRelevance(
      createAnalysis()
    );

  assert.equal(
    result.occupationId,
    "occupation-1"
  );

  assert.equal(
    result.occupationSourceId,
    "esco-1.2.1"
  );
});

test("Scoring version is preserved", () => {
  assert.equal(
    scoreOccupationalRelevance(
      createAnalysis()
    ).version,
    RELEVANCE_CONFIG.version
  );
});

test("Scoring is deterministic", () => {
  const analysis =
    createAnalysis();

  assert.deepEqual(
    scoreOccupationalRelevance(
      analysis
    ),

    scoreOccupationalRelevance(
      analysis
    )
  );
});

test("Scoring does not mutate analysis", () => {
  const analysis =
    createAnalysis();

  const before =
    JSON.stringify(analysis);

  scoreOccupationalRelevance(
    analysis
  );

  assert.equal(
    JSON.stringify(analysis),
    before
  );
});

test("Component calculation does not mutate coverage", () => {
  const coverage =
    createCoverage();

  const before =
    JSON.stringify(coverage);

  calculateRelevanceComponents(
    createAnalysis(),
    coverage
  );

  assert.equal(
    JSON.stringify(coverage),
    before
  );
});

test("Configured career level maximums are preserved", () => {
  const result =
    calculateRelevanceComponents(
      createAnalysis(),
      createCoverage()
    );

  const weights =
    getRelevanceWeights(
      "experienced"
    );

  for (const item of result) {
    assert.equal(
      item.max,
      weights[item.id]
    );
  }
});

test("Relevance remains independent of quality scoring", () => {
  assert.equal(
    RELEVANCE_CONFIG.safeguards
      .affectResumeQualityScore,
    false
  );
});

console.log(
  "\n========================================"
);

console.log(
  "RELEVANCE SCORING TEST SUMMARY"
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

console.log(
  "========================================"
);

if (failed > 0) {
  process.exitCode = 1;
}