import assert from "node:assert/strict";

import {
  createReportPresentation,
  createReportPreview,
  presentQualityModule,
} from "@/lib/reports";

import type {
  ReportSource,
} from "@/lib/reports";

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

function fixture(): ReportSource {
  return {
    total: 96,
    rawTotal: 96,
    band: "good",
    caps: [],
    notes: [],

    qualityPreview: {
      name: "Posting Global Resume Quality Score",
      version: "1.0.0",
      status: "provisional",
      coverage: 94,
      assessedMax: 94,
      unassessedMax: 6,
      structureStatus: "pass",
      maximumScore: 100,
    },

    topIssues: [
      {
        module: "Experience",
        message: "Describe the tools you used.",
        lost: 2,
      },

      {
        module: "Achievements",
        message: "Include accurate figures.",
        lost: 1,
      },
    ],

    modules: [
      {
        id: "skills",
        label: "Skills",
        points: 8,
        max: 10,
        assessedMax: 10,
        unassessedMax: 0,
        coverage: 100,

        issues: [],
        passed: [],

        tips: [
          "PRIVATE_RECOMMENDATION_ONE",
          "PRIVATE_RECOMMENDATION_TWO",
        ],
      },
    ],
  };
}

function preview() {
  return createReportPreview(
    createReportPresentation(fixture())
  );
}

console.log(
  "\nPOSTING GLOBAL - DASHBOARD TESTS\n"
);

test("Quality score is preserved", () => {
  assert.equal(
    preview().quality.score,
    96
  );
});

test("Maximum score is preserved", () => {
  assert.equal(
    preview().quality.maximumScore,
    100
  );
});

test("Provisional assessment is preserved", () => {
  assert.equal(
    preview().quality.status,
    "provisional"
  );
});

test("Assessment coverage is preserved", () => {
  assert.equal(
    preview().quality.coverage,
    94
  );
});

test("Structure status is preserved", () => {
  assert.equal(
    preview().quality.structureStatus,
    "pass"
  );
});

test("Structure cap is preserved", () => {
  const input = fixture();

  input.total = 79;
  input.band = "fair";

  input.qualityPreview = {
    ...input.qualityPreview!,
    structureStatus: "fail",
    maximumScore: 79,
  };

  const result = createReportPreview(
    createReportPresentation(input)
  );

  assert.equal(
    result.quality.structureStatus,
    "fail"
  );

  assert.equal(
    result.quality.eligibleMaximum,
    79
  );
});

test("Missing occupational evidence is unavailable", () => {
  assert.equal(
    preview().occupationStatus,
    "unavailable"
  );
});

test("Two recommendations are visible", () => {
  assert.equal(
    preview().visibleRecommendations.length,
    2
  );
});

test("Two locked indicators are returned", () => {
  assert.equal(
    preview().lockedRecommendationCount,
    2
  );
});

test("Locked recommendations are not exposed", () => {
  const serialized = JSON.stringify(
    preview()
  );

  assert.equal(
    serialized.includes(
      "PRIVATE_RECOMMENDATION_ONE"
    ),
    false
  );

  assert.equal(
    serialized.includes(
      "PRIVATE_RECOMMENDATION_TWO"
    ),
    false
  );
});

test("Full quality modules are excluded", () => {
  assert.equal(
    "modules" in preview(),
    false
  );
});

test("Detailed integrity findings are excluded", () => {
  assert.equal(
    "integrity" in preview(),
    false
  );
});

test("Full occupational evidence is excluded", () => {
  assert.equal(
    "occupation" in preview(),
    false
  );

  assert.equal(
    "occupational" in preview(),
    false
  );
});

test("Numeric occupational relevance is excluded", () => {
  assert.equal(
    JSON.stringify(preview()).includes(
      "relevanceScore"
    ),
    false
  );
});

test("Public preview has an explicit field set", () => {
  assert.deepEqual(
    Object.keys(preview()).sort(),
    [
      "version",
      "quality",
      "occupationStatus",
      "visibleRecommendations",
      "lockedRecommendationCount",
      "limitations",
    ].sort()
  );
});

test("Partial module preserves assessed denominator", () => {
  const module = presentQualityModule({
    id: "test",
    label: "Test module",
    points: 4,
    max: 10,
    assessedMax: 5,
    unassessedMax: 5,
    coverage: 50,
    issues: [],
    passed: [],
    tips: [],
  });

  assert.equal(
    module.status,
    "partial"
  );

  assert.equal(
    module.assessedPoints,
    5
  );

  assert.equal(
    Math.round(
      (module.points! /
        module.assessedPoints!) *
        100
    ),
    80
  );
});

test("Unassessed module does not display zero", () => {
  const module = presentQualityModule({
    id: "test",
    label: "Test module",
    points: 0,
    max: 10,
    assessedMax: 0,
    unassessedMax: 10,
    coverage: 0,
    issues: [],
    passed: [],
    tips: [],
  });

  assert.equal(
    module.points,
    null
  );

  assert.equal(
    module.status,
    "unavailable"
  );
});

test("Legacy reports remain supported", () => {
  const input = fixture();

  delete input.qualityPreview;

  const result = createReportPreview(
    createReportPresentation(input)
  );

  assert.equal(
    result.quality.status,
    "legacy"
  );

  assert.equal(
    result.quality.score,
    96
  );

  assert.equal(
    result.quality.coverage,
    null
  );
});

test("No recommendations produce no locked indicators", () => {
  const input = fixture();

  input.topIssues = [];
  input.modules = [];

  const result = createReportPreview(
    createReportPresentation(input)
  );

  assert.equal(
    result.visibleRecommendations.length,
    0
  );

  assert.equal(
    result.lockedRecommendationCount,
    0
  );
});

test("Preview does not modify the original report", () => {
  const input = fixture();

  const before = JSON.stringify(input);

  createReportPreview(
    createReportPresentation(input)
  );

  assert.equal(
    JSON.stringify(input),
    before
  );
});

test("Dashboard preview is deterministic", () => {
  assert.deepEqual(
    preview(),
    preview()
  );
});

test("Universal ATS accuracy is not claimed", () => {
  assert.ok(
    preview().limitations.some(
      (item) =>
        item.includes(
          "not a universal ATS score"
        )
    )
  );
});

console.log(
  "\n========================================"
);

console.log(
  "DASHBOARD TEST SUMMARY"
);

console.log(
  "Total tests: " + (passed + failed)
);

console.log(
  "Passed: " + passed
);

console.log(
  "Failed: " + failed
);

console.log(
  "Status: " +
    (failed === 0 ? "SUCCESS" : "FAILED")
);

console.log(
  "========================================"
);

if (failed > 0) {
  process.exitCode = 1;
}