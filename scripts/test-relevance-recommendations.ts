import assert from "node:assert/strict";

import {
  RELEVANCE_CONFIG,
  createSkillRecommendation,
  prioritizeRecommendations,
  generateRelevanceRecommendations,
} from "@/lib/relevance";

import type {
  RelevanceCareerLevel,
  RelevanceEvidenceRecord,
  RelevanceRecommendation,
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

    console.log("PASS - " + name);
  } catch (error) {
    failed++;

    console.error("FAIL - " + name);

    console.error(error);
  }
}

function createEvidence(
  id = "skill-1",

  importance:
    RelevanceEvidenceRecord["importance"] =
      "essential",

  status:
    RelevanceEvidenceRecord["evidenceStatus"] =
      "listed",

  weight = 0.6
): RelevanceEvidenceRecord {
  return {
    skillId: id,

    sourceId: "esco-1.2.1",

    label: "Example " + id,

    importance,

    normalizedImportance: null,

    evidenceStatus: status,

    evidenceWeight: weight,
  };
}

function createAnalysis(
  level: RelevanceCareerLevel =
    "experienced",

  evidence: RelevanceEvidenceRecord[] = [
    createEvidence(
      "skill-1",
      "essential",
      "demonstrated",
      1
    ),

    createEvidence("skill-2"),

    createEvidence(
      "skill-3",
      "supplementary"
    ),
  ]
): ResumeSkillAnalysisResult {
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
            "demonstrated" ? 1 : 0,

          listed:
            item.evidenceStatus ===
            "listed" ? 1 : 0,

          studied:
            item.evidenceStatus ===
            "studied" ? 1 : 0,

          aspirational: 0,

          negated: 0,

          incidental: 0,

          unknown: 0,
        },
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

          relationType:
            item.importance ===
            "essential"

              ? "essential"

              : "optional",

          level: item.importance,

          normalizedImportance: null,

          method:
            "esco-relationship",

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

  // Focused synthetic fixture.
  // Contains fields used by the
  // recommendation and coverage engines.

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

      occupationId:
        "occupation-1",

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

function requireRecommendation(
  item = createEvidence(),

  level: RelevanceCareerLevel =
    "experienced"
): RelevanceRecommendation {
  const result =
    createSkillRecommendation(
      item,
      level
    );

  assert.ok(result);

  return result;
}

console.log(
  "\nPOSTING GLOBAL - RELEVANCE RECOMMENDATION TESTS\n"
);

test("Listed core skill receives high priority", () => {
  const result =
    requireRecommendation();

  assert.equal(
    result.priority,
    "high"
  );

  assert.equal(
    result.kind,
    "strengthen-core-evidence"
  );
});

test("Supplementary skill receives medium priority", () => {
  const result =
    requireRecommendation(
      createEvidence(
        "skill-1",
        "supplementary"
      )
    );

  assert.equal(
    result.priority,
    "medium"
  );
});

test("O*NET high importance receives high priority", () => {
  assert.equal(
    requireRecommendation(
      createEvidence(
        "skill-1",
        "high"
      )
    ).priority,
    "high"
  );
});

test("Relevant software receives supplementary guidance", () => {
  assert.equal(
    requireRecommendation(
      createEvidence(
        "skill-1",
        "relevant"
      )
    ).kind,

    "strengthen-supplementary-evidence"
  );
});

test("Demonstrated evidence needs no skill recommendation", () => {
  assert.equal(
    createSkillRecommendation(
      createEvidence(
        "skill-1",
        "essential",
        "demonstrated",
        1
      ),

      "experienced"
    ),

    null
  );
});

test("Conflicting evidence is excluded", () => {
  assert.equal(
    createSkillRecommendation(
      createEvidence(
        "skill-1",
        "essential",
        "conflicting",
        0.5
      ),

      "experienced"
    ),

    null
  );
});

test("Missing evidence does not generate a skill gap", () => {
  assert.equal(
    createSkillRecommendation(
      createEvidence(
        "skill-1",
        "essential",
        "not-evidenced",
        0
      ),

      "experienced"
    ),

    null
  );
});

test("Unverified evidence is excluded", () => {
  assert.equal(
    createSkillRecommendation(
      createEvidence(
        "skill-1",
        "essential",
        "unverified",
        0
      ),

      "experienced"
    ),

    null
  );
});

test("Unverified importance is excluded", () => {
  assert.equal(
    createSkillRecommendation(
      createEvidence(
        "skill-1",
        "unverified"
      ),

      "experienced"
    ),

    null
  );
});

test("Invalid evidence weight is excluded", () => {
  assert.equal(
    createSkillRecommendation(
      createEvidence(
        "skill-1",
        "essential",
        "listed",
        NaN
      ),

      "experienced"
    ),

    null
  );
});

test("Excessive evidence weight is excluded", () => {
  assert.equal(
    createSkillRecommendation(
      createEvidence(
        "skill-1",
        "essential",
        "listed",
        2
      ),

      "experienced"
    ),

    null
  );
});

test("Empty skill identifier is excluded", () => {
  assert.equal(
    createSkillRecommendation(
      createEvidence(""),

      "experienced"
    ),

    null
  );
});

test("Empty skill label is excluded", () => {
  const item =
    createEvidence();

  item.label = "";

  assert.equal(
    createSkillRecommendation(
      item,
      "experienced"
    ),

    null
  );
});

test("Fresher studied evidence receives academic guidance", () => {
  const result =
    requireRecommendation(
      createEvidence(
        "skill-1",
        "essential",
        "studied",
        0.8
      ),

      "fresher"
    );

  assert.equal(
    result.kind,

    "highlight-academic-evidence"
  );
});

test("Experienced studied evidence receives application guidance", () => {
  const result =
    requireRecommendation(
      createEvidence(
        "skill-1",
        "essential",
        "studied",
        0.5
      ),

      "experienced"
    );

  assert.equal(
    result.kind,

    "connect-learning-to-practice"
  );
});

test("Fresher listed guidance includes academic projects", () => {
  assert.match(
    requireRecommendation(
      createEvidence(),
      "fresher"
    ).message,

    /academic projects/
  );
});

test("Experienced listed guidance includes professional work", () => {
  assert.match(
    requireRecommendation()
      .message,

    /professional work/
  );
});

test("Recommendations use conditional truthful guidance", () => {
  assert.match(
    requireRecommendation()
      .message,

    /^If you have/
  );
});

test("Source skill identifiers are preserved", () => {
  const item =
    createEvidence();

  const result =
    requireRecommendation(item);

  assert.equal(
    result.skillId,
    item.skillId
  );

  assert.equal(
    result.sourceId,
    item.sourceId
  );
});

test("Unsupported career level is rejected", () => {
  assert.throws(
    () =>
      createSkillRecommendation(
        createEvidence(),

        "invalid" as RelevanceCareerLevel
      ),

    /Unsupported recommendation career level/
  );
});

test("Core recommendations appear before supplementary recommendations", () => {
  const core =
    requireRecommendation(
      createEvidence("core")
    );

  const supplementary =
    requireRecommendation(
      createEvidence(
        "supplementary",
        "supplementary"
      )
    );

  const result =
    prioritizeRecommendations([
      supplementary,
      core,
    ]);

  assert.equal(
    result[0].priority,
    "high"
  );
});

test("Duplicate skill recommendations are removed", () => {
  const item =
    requireRecommendation();

  assert.equal(
    prioritizeRecommendations([
      item,
      item,
    ]).length,

    1
  );
});

test("Recommendation output is bounded", () => {
  const items =
    Array.from(
      { length: 20 },

      (_, index) =>
        requireRecommendation(
          createEvidence(
            "skill-" + index
          )
        )
    );

  assert.equal(
    prioritizeRecommendations(
      items
    ).length,

    RELEVANCE_CONFIG.limits
      .maximumRecommendations
  );
});

test("Invalid recommendation limit is rejected", () => {
  assert.throws(
    () =>
      prioritizeRecommendations(
        [],
        0
      ),

    /Invalid recommendation limit/
  );
});

test("Excessive recommendation limit is rejected", () => {
  assert.throws(
    () =>
      prioritizeRecommendations(
        [],
        100
      ),

    /Invalid recommendation limit/
  );
});

test("Priority sorting does not mutate input", () => {
  const items = [
    requireRecommendation(
      createEvidence("skill-2")
    ),

    requireRecommendation(
      createEvidence("skill-1")
    ),
  ];

  const before =
    JSON.stringify(items);

  prioritizeRecommendations(items);

  assert.equal(
    JSON.stringify(items),
    before
  );
});

test("Eligible analysis generates personalized recommendations", () => {
  const result =
    generateRelevanceRecommendations(
      createAnalysis()
    );

  assert.equal(
    result.status,
    "available"
  );

  assert.equal(
    result.recommendations.length,
    2
  );
});

test("Occupation identifiers are preserved", () => {
  const result =
    generateRelevanceRecommendations(
      createAnalysis()
    );

  assert.equal(
    result.occupationId,
    "occupation-1"
  );

  assert.equal(
    result.occupationTitle,
    "Example Occupation"
  );
});

test("Ambiguous occupation produces general guidance only", () => {
  const analysis =
    createAnalysis();

  analysis.detection.confidence.status =
    "ambiguous";

  analysis.detection.confidence.primaryRole =
    null;

  analysis.detection.confidence
    .allowRoleRecommendations = false;

  analysis.coverage
    .allowRoleRecommendations = false;

  const result =
    generateRelevanceRecommendations(
      analysis
    );

  assert.equal(
    result.status,
    "general-only"
  );

  assert.equal(
    result.occupationId,
    null
  );

  assert.ok(
    result.recommendations.every(
      (item) =>
        !item.occupationSpecific
    )
  );
});

test("Incomplete NLP blocks recommendations", () => {
  const analysis =
    createAnalysis();

  analysis.detection.document
    .coverage.status = "partial";

  const result =
    generateRelevanceRecommendations(
      analysis
    );

  assert.equal(
    result.status,
    "unavailable"
  );

  assert.equal(
    result.recommendations.length,
    0
  );
});

test("Ambiguous role with incomplete NLP blocks all recommendations", () => {
  const analysis =
    createAnalysis();

  analysis.detection.confidence.status =
    "ambiguous";

  analysis.detection.confidence.primaryRole =
    null;

  analysis.detection.document
    .coverage.status = "partial";

  assert.equal(
    generateRelevanceRecommendations(
      analysis
    ).status,

    "unavailable"
  );
});

test("Truncated role ranking blocks recommendations", () => {
  const analysis =
    createAnalysis();

  analysis.detection.ranking
    .coverage.truncated = true;

  assert.equal(
    generateRelevanceRecommendations(
      analysis
    ).status,

    "unavailable"
  );
});

test("Incomplete classification blocks recommendations", () => {
  const analysis =
    createAnalysis();

  analysis.classification
    .coverage.status = "partial";

  assert.equal(
    generateRelevanceRecommendations(
      analysis
    ).status,

    "unavailable"
  );
});

test("Incomplete assessment blocks recommendations", () => {
  const analysis =
    createAnalysis();

  analysis.assessment.status =
    "incomplete";

  assert.equal(
    generateRelevanceRecommendations(
      analysis
    ).status,

    "unavailable"
  );
});

test("Recommendation authorization is respected", () => {
  const analysis =
    createAnalysis();

  analysis.coverage
    .allowRoleRecommendations = false;

  const result =
    generateRelevanceRecommendations(
      analysis
    );

  assert.equal(
    result.status,
    "unavailable"
  );

  assert.equal(
    result.recommendations.length,
    0
  );
});

test("Insufficient evidence produces general guidance only", () => {
  const result =
    generateRelevanceRecommendations(
      createAnalysis(
        "experienced",

        [
          createEvidence("skill-1"),
        ]
      )
    );

  assert.equal(
    result.status,
    "general-only"
  );

  assert.ok(
    result.recommendations.every(
      (item) =>
        !item.occupationSpecific
    )
  );
});

test("Conflicting original evidence blocks personalized recommendations", () => {
  const analysis =
    createAnalysis();

  analysis.classification.skills[1]
    .conflictingEvidence = true;

  assert.equal(
    generateRelevanceRecommendations(
      analysis
    ).status,

    "unavailable"
  );
});

test("Unverified skill gaps block recommendations", () => {
  const analysis =
    createAnalysis();

  analysis.assessment.skills[0]
    .potentialGap = true;

  assert.equal(
    generateRelevanceRecommendations(
      analysis
    ).status,

    "unavailable"
  );
});

test("Fully demonstrated evidence needs no additional skill guidance", () => {
  const evidence =
    Array.from(
      { length: 3 },

      (_, index) =>
        createEvidence(
          "skill-" + index,

          "essential",

          "demonstrated",

          1
        )
    );

  const result =
    generateRelevanceRecommendations(
      createAnalysis(
        "experienced",
        evidence
      )
    );

  assert.equal(
    result.status,
    "no-improvements"
  );

  assert.equal(
    result.recommendations.length,
    0
  );
});

test("Omitted recommendation count is consistent", () => {
  const evidence = [
    createEvidence(
      "demonstrated",
      "essential",
      "demonstrated",
      1
    ),

    ...Array.from(
      { length: 12 },

      (_, index) =>
        createEvidence(
          "skill-" + index
        )
    ),
  ];

  const result =
    generateRelevanceRecommendations(
      createAnalysis(
        "experienced",
        evidence
      )
    );

  assert.equal(
    result.totalCandidates,
    12
  );

  assert.equal(
    result.recommendations.length,
    8
  );

  assert.equal(
    result.omittedCount,
    4
  );
});

test("Recommendations are deterministic", () => {
  const analysis =
    createAnalysis();

  assert.deepEqual(
    generateRelevanceRecommendations(
      analysis
    ),

    generateRelevanceRecommendations(
      analysis
    )
  );
});

test("Recommendation generation does not mutate analysis", () => {
  const analysis =
    createAnalysis();

  const before =
    JSON.stringify(analysis);

  generateRelevanceRecommendations(
    analysis
  );

  assert.equal(
    JSON.stringify(analysis),
    before
  );
});

test("Recommendation version is preserved", () => {
  assert.equal(
    generateRelevanceRecommendations(
      createAnalysis()
    ).version,

    RELEVANCE_CONFIG.version
  );
});

test("Recommendations remain independent of quality scoring", () => {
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
  "RELEVANCE RECOMMENDATION TEST SUMMARY"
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