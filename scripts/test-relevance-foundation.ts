import assert from "node:assert/strict";

import {
  RELEVANCE_CONFIG,
  getRelevanceWeights,
  validateRelevanceCareerLevel,
  isPositiveOccupationalEvidence,
  hasVerifiedOccupationalImportance,
  evaluateRelevanceCoverage,
} from "@/lib/relevance";

import type {
  RelevanceCareerLevel,
} from "@/lib/relevance";

import type {
  OccupationalSkillAssessment,
  ResumeSkillAnalysisResult,
  ClassifiedSkillEvidence,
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

function createSkill(
  id = "skill-1"
): OccupationalSkillAssessment {
  return {
    skillId: id,

    sourceId: "esco-1.2.1",

    label: "Example " + id,

    importance: {
      skillId: id,

      sourceId: "esco-1.2.1",

      relationType: "essential",

      level: "essential",

      normalizedImportance: null,

      method: "esco-relationship",

      reasons: [],
    },

    evidenceStatus: "demonstrated",

    evidenceWeight: 1,

    recognizedInResume: true,

    potentialGap: false,
  };
}

function createOriginalEvidence(
  item: OccupationalSkillAssessment
): ClassifiedSkillEvidence {
  const demonstrated =
    item.evidenceStatus ===
    "demonstrated";

  const listed =
    item.evidenceStatus ===
    "listed";

  const studied =
    item.evidenceStatus ===
    "studied";

  return {
    skill: {
      id: item.skillId,

      source_id: item.sourceId,

      external_id: item.skillId,

      label: item.label,

      normalized_label:
        item.label.toLowerCase(),

      skill_type: "skill/competence",

      reuse_level: null,

      description: null,

      status: "active",

      metadata: {},
    },

    classification: {
      skillId: item.skillId,

      sourceId: item.sourceId,

      externalId: item.skillId,

      label: item.label,

      normalizedLabel:
        item.label.toLowerCase(),

      category: "technical",

      categoryLabel: "Technical Skills",

      sourceSkillType:
        "skill/competence",

      sourceCategory: null,

      reuseLevel: null,

      method: "source-hierarchy",

      confidence: "moderate",

      groups: [],

      reasons: [],
    },

    occurrenceCount: 1,

    contexts: {
      demonstrated:
        demonstrated ? 1 : 0,

      listed:
        listed ? 1 : 0,

      studied:
        studied ? 1 : 0,

      aspirational: 0,

      negated: 0,

      incidental: 0,

      unknown: 0,
    },

    sections: ["skills"],

    strongestContext:
      demonstrated
        ? "demonstrated"
        : listed
          ? "listed"
          : studied
            ? "studied"
            : "unknown",

    hasPositiveEvidence:
      demonstrated ||
      listed ||
      studied,

    hasDemonstratedEvidence:
      demonstrated,

    hasNegatedEvidence: false,

    conflictingEvidence: false,

    evidenceWeight:
      item.evidenceWeight,
  };
}

function createAnalysis(
  level: RelevanceCareerLevel =
    "experienced",

  skills: OccupationalSkillAssessment[] = [
    createSkill("skill-1"),
    createSkill("skill-2"),
    createSkill("skill-3"),
  ]
): ResumeSkillAnalysisResult {
  const count = (
    status:
      OccupationalSkillAssessment[
        "evidenceStatus"
      ]
  ): number =>
    skills.filter(
      (item) =>
        item.evidenceStatus === status
    ).length;

  // Focused synthetic fixture.
  // Only fields consumed by the
  // coverage engine are populated.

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

            title: "Example Occupation",

            source_id: "esco-1.2.1",
          },
        },
      },

      document: {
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

      skills:
        skills
          .filter(
            (item) =>
              item.recognizedInResume
          )
          .map(createOriginalEvidence),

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

      skills,

      allowRecommendations: true,

      summary: {
        occupationalSkillCount:
          skills.length,

        demonstratedCount:
          count("demonstrated"),

        listedCount:
          count("listed"),

        studiedCount:
          count("studied"),

        conflictingCount:
          count("conflicting"),

        notEvidencedCount:
          count("not-evidenced"),

        unverifiedCount:
          count("unverified"),

        potentialGapCount: 0,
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

console.log(
  "\nPOSTING GLOBAL - RELEVANCE FOUNDATION TESTS\n"
);

test("Relevance version is available", () => {
  assert.ok(
    RELEVANCE_CONFIG.version
  );
});

test("Experienced weights total 100", () => {
  assert.equal(
    Object.values(
      getRelevanceWeights(
        "experienced"
      )
    ).reduce(
      (sum, value) =>
        sum + value,
      0
    ),
    100
  );
});

test("Fresher weights total 100", () => {
  assert.equal(
    Object.values(
      getRelevanceWeights(
        "fresher"
      )
    ).reduce(
      (sum, value) =>
        sum + value,
      0
    ),
    100
  );
});

test("Experienced practical evidence has greater weight", () => {
  assert.ok(
    getRelevanceWeights(
      "experienced"
    ).practicalEvidence >

    getRelevanceWeights(
      "fresher"
    ).practicalEvidence
  );
});

test("Fresher educational evidence has greater weight", () => {
  assert.ok(
    getRelevanceWeights(
      "fresher"
    ).educationalEvidence >

    getRelevanceWeights(
      "experienced"
    ).educationalEvidence
  );
});

test("Unsupported career level is rejected", () => {
  assert.throws(
    () =>
      validateRelevanceCareerLevel(
        "invalid" as RelevanceCareerLevel
      ),

    /Unsupported relevance career level/
  );
});

test("Weight configuration is not exposed by reference", () => {
  assert.notEqual(
    getRelevanceWeights(
      "experienced"
    ),

    RELEVANCE_CONFIG.weights
      .experienced
  );
});

test("Demonstrated evidence is positive", () => {
  assert.equal(
    isPositiveOccupationalEvidence(
      createSkill()
    ),

    true
  );
});

test("Listed evidence is positive", () => {
  const item = createSkill();

  item.evidenceStatus = "listed";

  item.evidenceWeight = 0.6;

  assert.equal(
    isPositiveOccupationalEvidence(
      item
    ),

    true
  );
});

test("Studied evidence is positive", () => {
  const item = createSkill();

  item.evidenceStatus = "studied";

  item.evidenceWeight = 0.8;

  assert.equal(
    isPositiveOccupationalEvidence(
      item
    ),

    true
  );
});

test("Conflicting evidence is excluded", () => {
  const item = createSkill();

  item.evidenceStatus =
    "conflicting";

  assert.equal(
    isPositiveOccupationalEvidence(
      item
    ),

    false
  );
});

test("Unrecognized evidence is excluded", () => {
  const item = createSkill();

  item.recognizedInResume = false;

  assert.equal(
    isPositiveOccupationalEvidence(
      item
    ),

    false
  );
});

test("Zero evidence weight is excluded", () => {
  const item = createSkill();

  item.evidenceWeight = 0;

  assert.equal(
    isPositiveOccupationalEvidence(
      item
    ),

    false
  );
});

test("Non-finite evidence weight is excluded", () => {
  const item = createSkill();

  item.evidenceWeight = NaN;

  assert.equal(
    isPositiveOccupationalEvidence(
      item
    ),

    false
  );
});

test("Evidence weight above one is excluded", () => {
  const item = createSkill();

  item.evidenceWeight = 1.5;

  assert.equal(
    isPositiveOccupationalEvidence(
      item
    ),

    false
  );
});

test("ESCO essential importance is verified", () => {
  assert.equal(
    hasVerifiedOccupationalImportance(
      createSkill()
    ),

    true
  );
});

test("ESCO optional importance is verified", () => {
  const item = createSkill();

  item.importance.relationType =
    "optional";

  item.importance.level =
    "supplementary";

  assert.equal(
    hasVerifiedOccupationalImportance(
      item
    ),

    true
  );
});

test("Fabricated ESCO numeric rating is rejected", () => {
  const item = createSkill();

  item.importance.normalizedImportance =
    100;

  assert.equal(
    hasVerifiedOccupationalImportance(
      item
    ),

    false
  );
});

test("O*NET importance rating is verified", () => {
  const item = createSkill();

  item.sourceId = "onet-31.0";

  item.importance.sourceId =
    "onet-31.0";

  item.importance.method =
    "onet-rating";

  item.importance.relationType =
    "knowledge";

  item.importance.level = "high";

  item.importance.normalizedImportance =
    80;

  assert.equal(
    hasVerifiedOccupationalImportance(
      item
    ),

    true
  );
});

test("O*NET software importance is verified", () => {
  const item = createSkill();

  item.sourceId = "onet-31.0";

  item.importance.sourceId =
    "onet-31.0";

  item.importance.method =
    "onet-software";

  item.importance.relationType =
    "software";

  item.importance.level = "relevant";

  assert.equal(
    hasVerifiedOccupationalImportance(
      item
    ),

    true
  );
});

test("Unverified importance is excluded", () => {
  const item = createSkill();

  item.importance.method =
    "unverified";

  item.importance.level =
    "unverified";

  assert.equal(
    hasVerifiedOccupationalImportance(
      item
    ),

    false
  );
});

test("Mismatched importance identifier is rejected", () => {
  const item = createSkill();

  item.importance.skillId =
    "another-skill";

  assert.equal(
    hasVerifiedOccupationalImportance(
      item
    ),

    false
  );
});

test("Complete evidence is eligible for assessment", () => {
  const result =
    evaluateRelevanceCoverage(
      createAnalysis()
    );

  assert.equal(
    result.status,

    "eligible"
  );

  assert.equal(
    result.allowEvidenceAssessment,

    true
  );

  assert.equal(
    result.matchedSkillCount,

    3
  );
});

test("Uncalibrated overall score remains disabled", () => {
  const result =
    evaluateRelevanceCoverage(
      createAnalysis()
    );

  assert.equal(
    result.allowOverallScore,

    false
  );
});

test("Ambiguous role blocks relevance", () => {
  const analysis =
    createAnalysis();

  analysis.detection.confidence.status =
    "ambiguous";

  analysis.detection.confidence.primaryRole =
    null;

  const result =
    evaluateRelevanceCoverage(
      analysis
    );

  assert.equal(
    result.status,

    "role-uncertain"
  );

  assert.equal(
    result.allowEvidenceAssessment,

    false
  );
});

test("Incomplete NLP blocks relevance", () => {
  const analysis =
    createAnalysis();

  analysis.detection.document.coverage.status =
    "partial";

  const result =
    evaluateRelevanceCoverage(
      analysis
    );

  assert.equal(
    result.status,

    "incomplete"
  );
});

test("Truncated role ranking blocks relevance", () => {
  const analysis =
    createAnalysis();

  analysis.detection.ranking.coverage.truncated =
    true;

  assert.equal(
    evaluateRelevanceCoverage(
      analysis
    ).status,

    "incomplete"
  );
});

test("Incomplete classification blocks relevance", () => {
  const analysis =
    createAnalysis();

  analysis.classification.coverage.status =
    "partial";

  assert.equal(
    evaluateRelevanceCoverage(
      analysis
    ).status,

    "incomplete"
  );
});

test("Incomplete assessment blocks relevance", () => {
  const analysis =
    createAnalysis();

  analysis.assessment.status =
    "incomplete";

  assert.equal(
    evaluateRelevanceCoverage(
      analysis
    ).status,

    "incomplete"
  );
});

test("Career level mismatch blocks relevance", () => {
  const analysis =
    createAnalysis();

  analysis.classification.careerLevel =
    "fresher";

  assert.equal(
    evaluateRelevanceCoverage(
      analysis
    ).status,

    "incomplete"
  );
});

test("Occupation mismatch blocks relevance", () => {
  const analysis =
    createAnalysis();

  analysis.assessment.occupationId =
    "other-occupation";

  assert.equal(
    evaluateRelevanceCoverage(
      analysis
    ).status,

    "incomplete"
  );
});

test("Duplicate occupational evidence blocks relevance", () => {
  const analysis =
    createAnalysis(
      "experienced",

      [
        createSkill("skill-1"),
        createSkill("skill-1"),
        createSkill("skill-2"),
      ]
    );

  assert.equal(
    evaluateRelevanceCoverage(
      analysis
    ).status,

    "incomplete"
  );
});

test("Cross-source evidence is rejected", () => {
  const analysis =
    createAnalysis();

  analysis.assessment.skills[0].sourceId =
    "onet-31.0";

  assert.equal(
    evaluateRelevanceCoverage(
      analysis
    ).status,

    "incomplete"
  );
});

test("Unverified skill gaps are rejected", () => {
  const analysis =
    createAnalysis();

  analysis.assessment.skills[0].potentialGap =
    true;

  assert.equal(
    evaluateRelevanceCoverage(
      analysis
    ).status,

    "incomplete"
  );
});

test("Insufficient matched skills block relevance", () => {
  const analysis =
    createAnalysis(
      "experienced",

      [
        createSkill("skill-1"),
      ]
    );

  assert.equal(
    evaluateRelevanceCoverage(
      analysis
    ).status,

    "insufficient-evidence"
  );
});

test("Insufficient importance evidence blocks relevance", () => {
  const analysis =
    createAnalysis();

  analysis.assessment.skills[0].importance.method =
    "unverified";

  analysis.assessment.skills[0].importance.level =
    "unverified";

  assert.equal(
    evaluateRelevanceCoverage(
      analysis
    ).status,

    "insufficient-evidence"
  );
});

test("Experienced assessment requires demonstrated evidence", () => {
  const skills = [
    createSkill("skill-1"),
    createSkill("skill-2"),
    createSkill("skill-3"),
  ];

  for (const item of skills) {
    item.evidenceStatus = "listed";

    item.evidenceWeight = 0.6;
  }

  assert.equal(
    evaluateRelevanceCoverage(
      createAnalysis(
        "experienced",
        skills
      )
    ).status,

    "insufficient-evidence"
  );
});

test("Fresher assessment accepts studied evidence", () => {
  const skills = [
    createSkill("skill-1"),
    createSkill("skill-2"),
    createSkill("skill-3"),
  ];

  for (const item of skills) {
    item.evidenceStatus = "studied";

    item.evidenceWeight = 0.8;
  }

  assert.equal(
    evaluateRelevanceCoverage(
      createAnalysis(
        "fresher",
        skills
      )
    ).status,

    "eligible"
  );
});

test("Missing occupational evidence is not a skill gap", () => {
  const missing =
    createSkill("missing");

  missing.evidenceStatus =
    "not-evidenced";

  missing.evidenceWeight = 0;

  missing.recognizedInResume =
    false;

  const result =
    evaluateRelevanceCoverage(
      createAnalysis(
        "experienced",

        [
          createSkill("skill-1"),
          createSkill("skill-2"),
          createSkill("skill-3"),
          missing,
        ]
      )
    );

  assert.equal(
    result.status,

    "eligible"
  );

  assert.equal(
    result.matchedSkillCount,

    3
  );

  assert.equal(
    result.notEvidencedSkillCount,

    1
  );
});

test("Original resume evidence is required", () => {
  const analysis =
    createAnalysis();

  analysis.classification.skills =
    [];

  assert.equal(
    evaluateRelevanceCoverage(
      analysis
    ).status,

    "incomplete"
  );
});

test("Conflicting original evidence cannot be promoted", () => {
  const analysis =
    createAnalysis();

  analysis.classification.skills[0].conflictingEvidence =
    true;

  assert.equal(
    evaluateRelevanceCoverage(
      analysis
    ).status,

    "incomplete"
  );
});

test("Recommendation restrictions are preserved", () => {
  const analysis =
    createAnalysis();

  analysis.coverage.allowRoleRecommendations =
    false;

  const result =
    evaluateRelevanceCoverage(
      analysis
    );

  assert.equal(
    result.allowRecommendations,

    false
  );
});

test("Coverage evaluation is deterministic", () => {
  const analysis =
    createAnalysis();

  assert.deepEqual(
    evaluateRelevanceCoverage(
      analysis
    ),

    evaluateRelevanceCoverage(
      analysis
    )
  );
});

test("Coverage evaluation does not mutate input", () => {
  const analysis =
    createAnalysis();

  const before =
    JSON.stringify(analysis);

  evaluateRelevanceCoverage(
    analysis
  );

  assert.equal(
    JSON.stringify(analysis),

    before
  );
});

test("Relevance cannot modify resume quality", () => {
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
  "RELEVANCE FOUNDATION TEST SUMMARY"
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