import assert from "node:assert/strict";

import {
  QUALITY_CONFIG,
  QUALITY_MODULE_IDS,
} from "../src/config/quality";

import {
  clamp,
  roundPoints,
  ratioPoints,
  percentage,
  qualityBand,
  countWords,
  normalizeComparison,
  uniqueText,
  createEvidence,
  createCriterion,
  createQualityModule,
} from "../src/lib/quality/utils";

let passed = 0;
let failed = 0;

function test(
  name: string,
  callback: () => void
): void {
  try {
    callback();

    passed++;

    console.log(`PASS - ${name}`);
  } catch (error) {
    failed++;

    console.error(`FAIL - ${name}`);
    console.error(error);
  }
}

function sum(
  values: Record<string, number>
): number {
  return Object.values(values).reduce(
    (total, value) => total + value,
    0
  );
}

console.log(
  "\nPOSTING GLOBAL - QUALITY FOUNDATION TESTS\n"
);

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

test("C01 - Total quality weight is 100", () => {
  assert.equal(
    sum(QUALITY_CONFIG.weights),
    100
  );
});

test("C02 - Seven unique modules", () => {
  assert.equal(
    QUALITY_MODULE_IDS.length,
    7
  );

  assert.equal(
    new Set(QUALITY_MODULE_IDS).size,
    7
  );
});

test("C03 - Structure criteria total 10", () => {
  assert.equal(
    sum(QUALITY_CONFIG.criteria.structure),
    10
  );
});

test("C04 - Readability criteria total 20", () => {
  assert.equal(
    sum(QUALITY_CONFIG.criteria.readability),
    20
  );
});

test("C05 - Contact criteria total 10", () => {
  assert.equal(
    sum(QUALITY_CONFIG.criteria.contact),
    10
  );
});

test("C06 - Experienced sections total 15", () => {
  assert.equal(
    sum(
      QUALITY_CONFIG.criteria.sections.experienced
    ),
    15
  );
});

test("C07 - Fresher sections total 15", () => {
  assert.equal(
    sum(
      QUALITY_CONFIG.criteria.sections.fresher
    ),
    15
  );
});

test("C08 - Summary criteria total 10", () => {
  assert.equal(
    sum(QUALITY_CONFIG.criteria.summary),
    10
  );
});

test("C09 - Skills criteria total 10", () => {
  assert.equal(
    sum(QUALITY_CONFIG.criteria.skills),
    10
  );
});

test("C10 - Experienced achievements total 25", () => {
  assert.equal(
    sum(
      QUALITY_CONFIG.criteria.achievements.experienced
    ),
    25
  );
});

test("C11 - Fresher achievements total 25", () => {
  assert.equal(
    sum(
      QUALITY_CONFIG.criteria.achievements.fresher
    ),
    25
  );
});

test("C12 - Quality version available", () => {
  assert.equal(
    QUALITY_CONFIG.version,
    "1.0.0"
  );
});

// --------------------------------------------------
// NUMERICAL UTILITIES
// --------------------------------------------------

test("N01 - Upper score boundary", () => {
  assert.equal(
    clamp(120, 0, 100),
    100
  );
});

test("N02 - Lower score boundary", () => {
  assert.equal(
    clamp(-10, 0, 100),
    0
  );
});

test("N03 - Round decimal points", () => {
  assert.equal(
    roundPoints(3.456),
    3.46
  );
});

test("N04 - Ratio points", () => {
  assert.equal(
    ratioPoints(2, 4, 10),
    5
  );
});

test("N05 - Ratio cannot exceed maximum", () => {
  assert.equal(
    ratioPoints(20, 4, 10),
    10
  );
});

test("N06 - Invalid ratio rejected", () => {
  assert.throws(
    () => ratioPoints(1, 0, 10)
  );
});

test("N07 - Percentage calculation", () => {
  assert.equal(
    percentage(75, 100),
    75
  );
});

test("N08 - Zero denominator handled", () => {
  assert.equal(
    percentage(0, 0),
    0
  );
});

test("N09 - Score band boundaries", () => {
  assert.equal(qualityBand(80), "good");
  assert.equal(qualityBand(79), "fair");
  assert.equal(qualityBand(60), "fair");
  assert.equal(qualityBand(59), "poor");
});

test("N10 - Invalid numerical value rejected", () => {
  assert.throws(
    () => clamp(NaN, 0, 100)
  );
});

// --------------------------------------------------
// TEXT AND EVIDENCE
// --------------------------------------------------

test("T01 - Word counting", () => {
  assert.equal(
    countWords("Developed REST APIs"),
    3
  );
});

test("T02 - Empty text word count", () => {
  assert.equal(countWords(""), 0);
});

test("T03 - Comparison normalization", () => {
  assert.equal(
    normalizeComparison("  Power   BI "),
    "power bi"
  );
});

test("T04 - Technical punctuation preserved", () => {
  assert.equal(
    normalizeComparison(
      "C++ C# .NET Node.js"
    ),
    "c++ c# .net node.js"
  );
});

test("T05 - Duplicate text removed", () => {
  assert.deepEqual(
    uniqueText([
      "Python",
      "python",
      "SQL",
      " SQL ",
    ]),
    ["Python", "SQL"]
  );
});

test("T06 - Evidence indices normalized", () => {
  assert.deepEqual(
    createEvidence(
      [4, 2, 4, -1, 1.5, 0]
    ).lineIndices,
    [0, 2, 4]
  );
});

test("T07 - Evidence section retained", () => {
  assert.equal(
    createEvidence(
      [1, 2],
      "skills"
    ).sectionId,
    "skills"
  );
});

// --------------------------------------------------
// CRITERION CONSTRUCTION
// --------------------------------------------------

test("R01 - Passing criterion", () => {
  const criterion = createCriterion({
    id: "TEST_PASS",
    label: "Test",
    points: 3,
    max: 3,
    message: "Passed",
  });

  assert.equal(
    criterion.status,
    "pass"
  );
});

test("R02 - Partial criterion", () => {
  const criterion = createCriterion({
    id: "TEST_PARTIAL",
    label: "Test",
    points: 1.5,
    max: 3,
    message: "Needs improvement",
  });

  assert.equal(
    criterion.status,
    "partial"
  );
});

test("R03 - Failed criterion", () => {
  const criterion = createCriterion({
    id: "TEST_FAIL",
    label: "Test",
    points: 0,
    max: 3,
    message: "Missing evidence",
  });

  assert.equal(
    criterion.status,
    "fail"
  );
});

test("R04 - Unassessed criterion", () => {
  const criterion = createCriterion({
    id: "TEST_UNKNOWN",
    label: "Test",
    points: null,
    max: 3,
    message: "Cannot verify",
  });

  assert.equal(
    criterion.status,
    "unassessed"
  );

  assert.equal(
    criterion.points,
    null
  );
});

test("R05 - Excessive points rejected", () => {
  assert.throws(
    () => createCriterion({
      id: "INVALID",
      label: "Invalid",
      points: 4,
      max: 3,
      message: "Invalid",
    })
  );
});

test("R06 - Negative points rejected", () => {
  assert.throws(
    () => createCriterion({
      id: "INVALID",
      label: "Invalid",
      points: -1,
      max: 3,
      message: "Invalid",
    })
  );
});

// --------------------------------------------------
// MODULE CONSTRUCTION
// --------------------------------------------------

const criteria = [
  createCriterion({
    id: "CONTACT_NAME",
    label: "Name",
    points: 2,
    max: 2,
    message: "Name found",
  }),

  createCriterion({
    id: "CONTACT_PHONE",
    label: "Phone",
    points: 2,
    max: 3,
    message: "Improve phone format",
  }),

  createCriterion({
    id: "CONTACT_EMAIL",
    label: "Email",
    points: 0,
    max: 3,
    message: "Email missing",
  }),

  createCriterion({
    id: "CONTACT_LOCATION",
    label: "Location",
    points: null,
    max: 2,
    message: "Location not verified",
  }),
];

const moduleResult = createQualityModule({
  id: "contact",
  label: "Contact details",
  criteria,
});

test("M01 - Configured maximum preserved", () => {
  assert.equal(moduleResult.max, 10);
});

test("M02 - Earned points calculated", () => {
  assert.equal(moduleResult.points, 4);
});

test("M03 - Assessed maximum calculated", () => {
  assert.equal(
    moduleResult.assessedMax,
    8
  );
});

test("M04 - Unassessed maximum calculated", () => {
  assert.equal(
    moduleResult.unassessedMax,
    2
  );
});

test("M05 - Coverage calculated", () => {
  assert.equal(
    moduleResult.coverage,
    80
  );
});

test("M06 - Failed and partial issues retained", () => {
  assert.equal(
    moduleResult.issues.length,
    2
  );
});

test("M07 - Unassessed criteria are not deductions", () => {
  assert.equal(
    moduleResult.issues.reduce(
      (total, issue) =>
        total + issue.lost,
      0
    ),
    4
  );
});

test("M08 - Unassessed criteria generate advice", () => {
  assert.ok(
    moduleResult.tips.includes(
      "Location not verified"
    )
  );
});

test("M09 - Incorrect module weight rejected", () => {
  assert.throws(
    () => createQualityModule({
      id: "contact",
      label: "Contact",
      criteria: criteria.slice(0, 2),
    })
  );
});

test("M10 - Duplicate criterion identifiers rejected", () => {
  const duplicate = criteria.map(
    (criterion) => ({
      ...criterion,
      id: "DUPLICATE",
    })
  );

  assert.throws(
    () => createQualityModule({
      id: "contact",
      label: "Contact",
      criteria: duplicate,
    })
  );
});

test("M11 - Module construction is deterministic", () => {
  assert.deepEqual(
    createQualityModule({
      id: "contact",
      label: "Contact details",
      criteria,
    }),
    moduleResult
  );
});

// --------------------------------------------------
// FINAL SUMMARY
// --------------------------------------------------

const total = passed + failed;

console.log(
  "\n========================================"
);

console.log(
  "FINAL QUALITY FOUNDATION TEST SUMMARY"
);

console.log(`Total: ${total}`);
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);

console.log(
  `Pass rate: ${
    total === 0
      ? "0.00"
      : (
          (passed / total) * 100
        ).toFixed(2)
  }%`
);

console.log(
  "========================================"
);

if (failed > 0) {
  process.exitCode = 1;
}