import assert from "node:assert/strict";

import {
  SKILL_CLASSIFICATION_CONFIG,
} from "@/config/skill-classification";

import {
  classifySkill,
  classifySkillEvidence,
  classifyDocumentSkills,
  calculateSkillEvidenceWeight,
  summarizeSkillCategories,
  getSkillCategoryLabel,
} from "@/lib/skill-classification/classify";

import type {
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
  id: string,
  label: string,
  skillType: string,
  sourceId = "onet-31.0"
): SkillMatch {
  return {
    id,

    source_id: sourceId,

    external_id: id,

    label,

    normalized_label:
      label.toLowerCase(),

    skill_type: skillType,

    reuse_level: null,

    description: null,

    status: "active",

    metadata: {},

    matched_alias: label,

    match_type: "preferred",

    match_priority: 100,
  };
}

function createEvidence(
  skill: SkillMatch,
  context: EvidenceContext =
    "demonstrated"
): AggregatedSkillEvidence {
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
    skill,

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

      lookupBatches:
        skills.length > 0 ? 1 : 0,

      truncated: false,
    },

    warnings: [],
  };
}

const python = createSkill(
  "python",
  "Python",
  "software"
);

const accounting = createSkill(
  "accounting",
  "Accounting",
  "knowledge"
);

const communication = createSkill(
  "communication",
  "Communication",
  "transferable_skills"
);

const escoKnowledge = createSkill(
  "esco-knowledge",
  "Anatomy",
  "knowledge",
  "esco-1.2.1"
);

const escoSkill = createSkill(
  "esco-skill",
  "Welding",
  "skill/competence",
  "esco-1.2.1"
);

console.log(
  "\nPOSTING GLOBAL - SKILL CLASSIFICATION TESTS\n"
);

test(
  "Classification version exists",
  () => {
    assert.ok(
      SKILL_CLASSIFICATION_CONFIG.version
    );
  }
);

test(
  "Nine presentation categories exist",
  () => {
    assert.equal(
      Object.keys(
        SKILL_CLASSIFICATION_CONFIG.categories
      ).length,
      9
    );
  }
);

test(
  "Category labels are available",
  () => {
    assert.equal(
      getSkillCategoryLabel("digital"),
      "Digital Tools and Software"
    );
  }
);

test(
  "O*NET software is classified as digital",
  () => {
    assert.equal(
      classifySkill(python).category,
      "digital"
    );
  }
);

test(
  "O*NET knowledge classification",
  () => {
    assert.equal(
      classifySkill(accounting).category,
      "knowledge"
    );
  }
);

test(
  "O*NET transferable competency classification",
  () => {
    const result =
      classifySkill(communication);

    assert.equal(
      result.category,
      "knowledge"
    );

    assert.equal(
      result.confidence,
      "moderate"
    );
  }
);

test(
  "O*NET essential competency classification",
  () => {
    const skill = createSkill(
      "reading",
      "Reading Comprehension",
      "essential_skills"
    );

    assert.equal(
      classifySkill(skill).category,
      "knowledge"
    );
  }
);

test(
  "ESCO knowledge classification",
  () => {
    assert.equal(
      classifySkill(escoKnowledge).category,
      "knowledge"
    );
  }
);

test(
  "ESCO broad skill type is not guessed",
  () => {
    assert.equal(
      classifySkill(escoSkill).category,
      "unclassified"
    );
  }
);

test(
  "Unknown source remains unclassified",
  () => {
    const skill = createSkill(
      "unknown",
      "Unknown Skill",
      "software",
      "unknown-source"
    );

    assert.equal(
      classifySkill(skill).category,
      "unclassified"
    );
  }
);

test(
  "Unknown skill type remains unclassified",
  () => {
    const skill = createSkill(
      "unknown-type",
      "Unknown Skill",
      "unknown"
    );

    assert.equal(
      classifySkill(skill).category,
      "unclassified"
    );
  }
);

test(
  "Original identifiers are preserved",
  () => {
    const result =
      classifySkill(python);

    assert.equal(
      result.skillId,
      python.id
    );

    assert.equal(
      result.sourceId,
      python.source_id
    );

    assert.equal(
      result.externalId,
      python.external_id
    );
  }
);

test(
  "Original software category is preserved",
  () => {
    const skill = {
      ...python,

      metadata: {
        category:
          "Development environment software",
      },
    };

    assert.equal(
      classifySkill(skill).sourceCategory,
      "Development environment software"
    );
  }
);

test(
  "Invalid category metadata is ignored",
  () => {
    const skill = {
      ...python,

      metadata: {
        category: 123,
      },
    };

    assert.equal(
      classifySkill(skill).sourceCategory,
      null
    );
  }
);

test(
  "ESCO reuse level is preserved",
  () => {
    const skill = {
      ...escoSkill,

      reuse_level:
        "sector-specific",
    };

    assert.equal(
      classifySkill(skill).reuseLevel,
      "sector-specific"
    );
  }
);

test(
  "Demonstrated evidence receives full weight",
  () => {
    assert.equal(
      calculateSkillEvidenceWeight(
        createEvidence(python),
        "experienced"
      ),
      1
    );
  }
);

test(
  "Listed evidence receives partial weight",
  () => {
    assert.equal(
      calculateSkillEvidenceWeight(
        createEvidence(
          python,
          "listed"
        ),
        "experienced"
      ),
      0.6
    );
  }
);

test(
  "Experienced studied evidence weight",
  () => {
    assert.equal(
      calculateSkillEvidenceWeight(
        createEvidence(
          python,
          "studied"
        ),
        "experienced"
      ),
      0.5
    );
  }
);

test(
  "Fresher studied evidence receives greater weight",
  () => {
    assert.equal(
      calculateSkillEvidenceWeight(
        createEvidence(
          python,
          "studied"
        ),
        "fresher"
      ),
      0.8
    );
  }
);

for (const context of [
  "negated",
  "aspirational",
  "incidental",
  "unknown",
] as const) {
  test(
    context +
      " evidence receives zero weight",

    () => {
      assert.equal(
        calculateSkillEvidenceWeight(
          createEvidence(
            python,
            context
          ),
          "experienced"
        ),
        0
      );
    }
  );
}

test(
  "Conflicting evidence receives reduced weight",
  () => {
    const evidence =
      createEvidence(python);

    evidence.conflictingEvidence =
      true;

    evidence.hasNegatedEvidence =
      true;

    evidence.contexts.negated = 1;

    assert.equal(
      calculateSkillEvidenceWeight(
        evidence,
        "experienced"
      ),
      0.5
    );
  }
);

test(
  "Repeated occurrences do not increase weight",
  () => {
    const evidence =
      createEvidence(python);

    evidence.occurrenceCount = 100;

    evidence.contexts.demonstrated =
      100;

    assert.equal(
      calculateSkillEvidenceWeight(
        evidence,
        "experienced"
      ),
      1
    );
  }
);

test(
  "Classified evidence preserves context",
  () => {
    const evidence =
      createEvidence(
        python,
        "studied"
      );

    const result =
      classifySkillEvidence(
        evidence,
        "fresher"
      );

    assert.equal(
      result.strongestContext,
      "studied"
    );

    assert.equal(
      result.contexts.studied,
      1
    );

    assert.equal(
      result.evidenceWeight,
      0.8
    );
  }
);

test(
  "Empty document classification",
  () => {
    const result =
      classifyDocumentSkills(
        createDocument([]),
        "experienced"
      );

    assert.equal(
      result.coverage.status,
      "empty"
    );

    assert.equal(
      result.skills.length,
      0
    );
  }
);

test(
  "Document skills are classified",
  () => {
    const result =
      classifyDocumentSkills(
        createDocument([
          createEvidence(python),
          createEvidence(accounting),
          createEvidence(escoSkill),
        ]),
        "experienced"
      );

    assert.equal(
      result.coverage.processedSkillCount,
      3
    );

    assert.equal(
      result.coverage.classifiedSkillCount,
      2
    );

    assert.equal(
      result.coverage.unclassifiedSkillCount,
      1
    );
  }
);

test(
  "Duplicate skill identifiers are excluded",
  () => {
    const evidence =
      createEvidence(python);

    const result =
      classifyDocumentSkills(
        createDocument([
          evidence,
          evidence,
          evidence,
        ]),
        "experienced"
      );

    assert.equal(
      result.skills.length,
      1
    );
  }
);

test(
  "Cross-source skill records remain independent",
  () => {
    const secondSkill = {
      ...python,

      source_id:
        "esco-1.2.1",
    };

    const result =
      classifyDocumentSkills(
        createDocument([
          createEvidence(python),
          createEvidence(secondSkill),
        ]),
        "experienced"
      );

    assert.equal(
      result.skills.length,
      2
    );
  }
);

test(
  "Category summaries group skills correctly",
  () => {
    const result =
      classifyDocumentSkills(
        createDocument([
          createEvidence(python),
          createEvidence(accounting),
          createEvidence(communication),
        ]),
        "experienced"
      );

    const knowledge =
      result.categories.find(
        (item) =>
          item.category === "knowledge"
      );

    assert.equal(
      knowledge?.skillCount,
      2
    );
  }
);

test(
  "Category summaries exclude duplicate records",
  () => {
    const skill =
      classifySkillEvidence(
        createEvidence(python),
        "experienced"
      );

    const result =
      summarizeSkillCategories([
        skill,
        skill,
      ]);

    assert.equal(
      result[0].skillCount,
      1
    );
  }
);

test(
  "Negative evidence is not counted as positive",
  () => {
    const result =
      classifyDocumentSkills(
        createDocument([
          createEvidence(
            python,
            "negated"
          ),
        ]),
        "experienced"
      );

    assert.equal(
      result.coverage.positiveSkillCount,
      0
    );
  }
);

test(
  "Partial NLP coverage propagates",
  () => {
    const document =
      createDocument([
        createEvidence(python),
      ]);

    document.coverage.status =
      "partial";

    const result =
      classifyDocumentSkills(
        document,
        "experienced"
      );

    assert.equal(
      result.coverage.status,
      "partial"
    );
  }
);

test(
  "Truncated NLP coverage propagates",
  () => {
    const document =
      createDocument([
        createEvidence(python),
      ]);

    document.coverage.truncated =
      true;

    const result =
      classifyDocumentSkills(
        document,
        "experienced"
      );

    assert.equal(
      result.coverage.truncated,
      true
    );

    assert.equal(
      result.coverage.status,
      "partial"
    );
  }
);

test(
  "Maximum skill limit is enforced",
  () => {
    const limit =
      SKILL_CLASSIFICATION_CONFIG
        .limits.maximumSkills;

    const skills = Array.from(
      {
        length: limit + 1,
      },

      (_, index) =>
        createEvidence(
          createSkill(
            "skill-" + index,
            "Skill " + index,
            "software"
          )
        )
    );

    const result =
      classifyDocumentSkills(
        createDocument(skills),
        "experienced"
      );

    assert.equal(
      result.skills.length,
      limit
    );

    assert.equal(
      result.coverage.truncated,
      true
    );
  }
);

test(
  "Coverage counts are consistent",
  () => {
    const result =
      classifyDocumentSkills(
        createDocument([
          createEvidence(python),
          createEvidence(escoSkill),
        ]),
        "experienced"
      );

    assert.equal(
      result.coverage.classifiedSkillCount +
        result.coverage.unclassifiedSkillCount,

      result.coverage.processedSkillCount
    );
  }
);

test(
  "Classification is deterministic",
  () => {
    const document =
      createDocument([
        createEvidence(python),
        createEvidence(accounting),
        createEvidence(escoSkill),
      ]);

    assert.deepEqual(
      classifyDocumentSkills(
        document,
        "experienced"
      ),

      classifyDocumentSkills(
        document,
        "experienced"
      )
    );
  }
);

test(
  "Classification does not mutate input",
  () => {
    const document =
      createDocument([
        createEvidence(python),
        createEvidence(accounting),
      ]);

    const before =
      JSON.stringify(document);

    classifyDocumentSkills(
      document,
      "experienced"
    );

    assert.equal(
      JSON.stringify(document),
      before
    );
  }
);

test(
  "Unsupported career level is rejected",
  () => {
    assert.throws(
      () =>
        classifyDocumentSkills(
          createDocument([]),

          "invalid" as "experienced"
        ),

      /Unsupported skill classification career level/
    );
  }
);

console.log(
  "\n========================================"
);

console.log(
  "SKILL CLASSIFICATION TEST SUMMARY"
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