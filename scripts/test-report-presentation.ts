import assert from "node:assert/strict";

import {
  isValidNumber,
  presentReportQuality,
  presentQualityModule,
  presentOccupation,
  presentIntegrity,
  normalizeRecommendation,
  finalizeReportRecommendations,
  createReportPresentation,
  createReportPreview,
} from "@/lib/reports";

import type {
  ReportSource,
  ReportRecommendation,
} from "@/lib/reports";

import type {
  ModuleResult,
} from "@/lib/scoring/types";

import {
  createUnavailableManipulationResult,
} from "@/lib/manipulation/analyze";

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

const qualityModule: ModuleResult = {
  id: "skills",
  label: "Technical skills",
  points: 8,
  max: 10,
  assessedMax: 10,
  unassessedMax: 0,
  coverage: 100,

  issues: [
    {
      message: "Organize technical skills.",
      lost: 2,
    },
  ],

  passed: [
    "Skills section is present.",
  ],

  tips: [
    "Group related technical skills.",
    "Use consistent formatting.",
  ],
};

function fixture(): ReportSource {
  return {
    total: 96,
    rawTotal: 96,
    band: "good",
    caps: [],
    notes: [],

    modules: [
      structuredClone(qualityModule),
    ],

    topIssues: [
      {
        module: "Experience and achievements",
        message: "Describe the tools you used.",
        lost: 2,
      },
      {
        module: "Experience and achievements",
        message: "Include accurate figures.",
        lost: 1,
      },
    ],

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
  };
}

console.log(
  "\nPOSTING GLOBAL - REPORT PRESENTATION TESTS\n"
);

test("Valid score is accepted", () => {
  assert.equal(isValidNumber(96), true);
});

test("Zero score is accepted", () => {
  assert.equal(isValidNumber(0), true);
});

test("Negative score is rejected", () => {
  assert.equal(isValidNumber(-1), false);
});

test("Excessive score is rejected", () => {
  assert.equal(isValidNumber(101), false);
});

test("Non-finite score is rejected", () => {
  assert.equal(isValidNumber(NaN), false);
  assert.equal(isValidNumber(Infinity), false);
});

test("Quality score is preserved", () => {
  assert.equal(
    presentReportQuality(fixture()).score,
    96
  );
});

test("Quality maximum remains 100", () => {
  assert.equal(
    presentReportQuality(fixture())
      .maximumScore,
    100
  );
});

test("Provisional status is preserved", () => {
  assert.equal(
    presentReportQuality(fixture()).status,
    "provisional"
  );
});

test("Coverage is preserved", () => {
  assert.equal(
    presentReportQuality(fixture()).coverage,
    94
  );
});

test("Structure status is preserved", () => {
  assert.equal(
    presentReportQuality(fixture())
      .structureStatus,
    "pass"
  );
});

test("Complete assessment is recognized", () => {
  const input = fixture();

  input.qualityPreview = {
    ...input.qualityPreview!,
    status: "scored",
    coverage: 100,
    assessedMax: 100,
    unassessedMax: 0,
  };

  assert.equal(
    presentReportQuality(input).status,
    "complete"
  );
});

test("Legacy reports remain supported", () => {
  const input = fixture();

  delete input.qualityPreview;

  const quality =
    presentReportQuality(input);

  assert.equal(quality.status, "legacy");
  assert.equal(quality.score, 96);
  assert.equal(quality.coverage, null);
});

test("Invalid quality score is unavailable", () => {
  const input = fixture();

  input.total = 150;

  const quality =
    presentReportQuality(input);

  assert.equal(quality.score, null);
  assert.equal(quality.status, "unavailable");
});

test("Structure cap is preserved", () => {
  const input = fixture();

  input.total = 79;

  input.qualityPreview = {
    ...input.qualityPreview!,
    structureStatus: "fail",
    maximumScore: 79,
  };

  const quality =
    presentReportQuality(input);

  assert.equal(
    quality.structureStatus,
    "fail"
  );

  assert.equal(
    quality.eligibleMaximum,
    79
  );
});

test("Complete module is recognized", () => {
  const module =
    presentQualityModule(qualityModule);

  assert.equal(module.status, "complete");
  assert.equal(module.points, 8);
});

test("Partial module is recognized", () => {
  const module =
    presentQualityModule({
      ...qualityModule,
      points: 4,
      assessedMax: 5,
      unassessedMax: 5,
      coverage: 50,
    });

  assert.equal(module.status, "partial");
  assert.equal(module.assessedPoints, 5);
});

test("Unassessed module does not display zero", () => {
  const module =
    presentQualityModule({
      ...qualityModule,
      points: 0,
      assessedMax: 0,
      unassessedMax: 10,
      coverage: 0,
    });

  assert.equal(module.status, "unavailable");
  assert.equal(module.points, null);
});

test("Invalid module points are unavailable", () => {
  const module =
    presentQualityModule({
      ...qualityModule,
      points: 15,
    });

  assert.equal(module.points, null);
});

test("Missing occupation remains unavailable", () => {
  const occupation =
    presentOccupation();

  assert.equal(
    occupation.status,
    "unavailable"
  );

  assert.equal(occupation.title, null);
});

test("Uncalibrated relevance score remains null", () => {
  assert.equal(
    presentOccupation().relevanceScore,
    null
  );
});

test("Missing integrity is unavailable", () => {
  const integrity =
    presentIntegrity();

  assert.equal(
    integrity.status,
    "unavailable"
  );

  assert.equal(
    integrity.findingCount,
    null
  );
});

test("Unavailable integrity is not a clean result", () => {
  const integrity =
    presentIntegrity(
      createUnavailableManipulationResult()
    );

  assert.equal(
    integrity.findingCount,
    null
  );
});

test("Partial integrity limitation is preserved", () => {
  const input =
    createUnavailableManipulationResult();

  input.coverage.status = "partial";
  input.coverage.extractionReliable = true;

  input.warnings = [
    "Hidden text inspection is unavailable.",
  ];

  const integrity =
    presentIntegrity(input);

  assert.equal(integrity.status, "partial");
  assert.equal(integrity.findingCount, 0);

  assert.ok(
    integrity.description.includes(
      "Some checks remain unavailable"
    )
  );
});

test("Recommendation normalization is consistent", () => {
  assert.equal(
    normalizeRecommendation(
      "  Improve   Formatting. "
    ),
    "improve formatting"
  );
});

const recommendations: ReportRecommendation[] = [
  {
    id: "first",
    category: "quality",
    title: "Formatting",
    message: "Improve formatting.",
    priority: "high",
  },
  {
    id: "second",
    category: "integrity",
    title: "Formatting",
    message: "Improve formatting",
    priority: "low",
  },
  {
    id: "third",
    category: "quality",
    title: "Skills",
    message: "Organize technical skills.",
    priority: "medium",
  },
];

test("Duplicate recommendations are removed", () => {
  assert.equal(
    finalizeReportRecommendations(
      recommendations
    ).length,
    2
  );
});

test("High priority recommendations appear first", () => {
  const result =
    finalizeReportRecommendations(
      [...recommendations].reverse()
    );

  assert.equal(result[0].priority, "high");
});

test("Recommendation output is bounded", () => {
  const result =
    finalizeReportRecommendations(
      Array.from(
        { length: 50 },
        (_, index) => ({
          id: "recommendation-" + index,
          category: "quality" as const,
          title: "Improvement",
          message: "Recommendation " + index,
          priority: "medium" as const,
        })
      )
    );

  assert.equal(result.length, 30);
});

test("Full report preserves quality score", () => {
  const report =
    createReportPresentation(fixture());

  assert.equal(report.quality.score, 96);
});

test("Full report contains module breakdown", () => {
  const report =
    createReportPresentation(fixture());

  assert.equal(report.modules.length, 1);
});

test("Full report combines recommendations", () => {
  const report =
    createReportPresentation(fixture());

  assert.equal(
    report.recommendations.length,
    4
  );
});

test("Free preview exposes two recommendations", () => {
  const preview =
    createReportPreview(
      createReportPresentation(fixture())
    );

  assert.equal(
    preview.visibleRecommendations.length,
    2
  );
});

test("Locked recommendation count is bounded", () => {
  const preview =
    createReportPreview(
      createReportPresentation(fixture())
    );

  assert.equal(
    preview.lockedRecommendationCount,
    2
  );
});

test("Empty recommendations do not create locked items", () => {
  const input = fixture();

  input.topIssues = [];
  input.modules = [];

  const preview =
    createReportPreview(
      createReportPresentation(input)
    );

  assert.equal(
    preview.visibleRecommendations.length,
    0
  );

  assert.equal(
    preview.lockedRecommendationCount,
    0
  );
});

test("Preview excludes full module data", () => {
  const preview =
    createReportPreview(
      createReportPresentation(fixture())
    );

  assert.equal(
    "modules" in preview,
    false
  );
});

test("Preview excludes detailed integrity findings", () => {
  const preview =
    createReportPreview(
      createReportPresentation(fixture())
    );

  assert.equal(
    "integrity" in preview,
    false
  );
});

test("Preview excludes hidden recommendation text", () => {
  const preview =
    createReportPreview(
      createReportPresentation(fixture())
    );

  assert.equal(
    JSON.stringify(preview).includes(
      "Group related technical skills."
    ),
    false
  );
});

test("Report does not claim universal ATS accuracy", () => {
  const report =
    createReportPresentation(fixture());

  assert.ok(
    report.limitations.some(
      (item) =>
        item.includes(
          "not a universal ATS score"
        )
    )
  );
});

test("Report presentation is deterministic", () => {
  const input = fixture();

  assert.deepEqual(
    createReportPresentation(input),
    createReportPresentation(input)
  );
});

test("Report presentation does not mutate input", () => {
  const input = fixture();

  const before =
    JSON.stringify(input);

  createReportPresentation(input);

  assert.equal(
    JSON.stringify(input),
    before
  );
});

test("Preview does not mutate full report", () => {
  const report =
    createReportPresentation(fixture());

  const before =
    JSON.stringify(report);

  createReportPreview(report);

  assert.equal(
    JSON.stringify(report),
    before
  );
});

console.log(
  "\n========================================"
);

console.log(
  "REPORT PRESENTATION TEST SUMMARY"
);

console.log(
  "Total tests: " + (passed + failed)
);

console.log("Passed: " + passed);
console.log("Failed: " + failed);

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