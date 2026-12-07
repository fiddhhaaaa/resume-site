import assert from "node:assert/strict";

import {
  buildReportEmail,
} from "@/lib/email/report-email";

import {
  createReportPresentation,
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

const SITE_URL =
  "https://example.com";

const REPORT_URL =
  SITE_URL +
  "/report/test-report-token-123456789";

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
          "Use clear skill descriptions.",
          "Add relevant project evidence.",
        ],
      },
    ],
  };
}

function email(
  result: ReportSource = fixture()
) {
  return buildReportEmail({
    result,
    reportUrl: REPORT_URL,
    siteUrl: SITE_URL,
  });
}

console.log(
  "\nPOSTING GLOBAL - REPORT EMAIL TESTS\n"
);

test("Email subject preserves quality score", () => {
  assert.equal(
    email().subject,
    "Your resume score: 96/100"
  );
});

test("HTML email preserves quality score", () => {
  assert.ok(
    email().html.includes(">96</div>")
  );
});

test("Plain text preserves quality score", () => {
  assert.ok(
    email().text.includes("96/100")
  );
});

test("Quality score terminology is correct", () => {
  assert.ok(
    email().html.includes(
      "RESUME QUALITY SCORE"
    )
  );

  assert.ok(
    email().text.includes(
      "resume quality score"
    )
  );
});

test("Strong band is preserved", () => {
  assert.ok(
    email().html.includes("Strong")
  );
});

test("Fair band is preserved", () => {
  const result = fixture();

  result.total = 70;
  result.band = "fair";

  assert.ok(
    email(result).text.includes(
      "Needs work"
    )
  );
});

test("Poor band is preserved", () => {
  const result = fixture();

  result.total = 40;
  result.band = "poor";

  assert.ok(
    email(result).text.includes(
      "Needs a lot of work"
    )
  );
});

test("Zero is a valid score", () => {
  const result = fixture();

  result.total = 0;
  result.rawTotal = 0;
  result.band = "poor";

  assert.equal(
    email(result).subject,
    "Your resume score: 0/100"
  );
});

test("Invalid score is unavailable", () => {
  const result = fixture();

  result.total = -1;

  assert.equal(
    email(result).subject,
    "Your resume report is ready"
  );

  assert.ok(
    email(result).text.includes(
      "Unavailable"
    )
  );
});

test("Non-finite score is not displayed", () => {
  const result = fixture();

  result.total = Number.NaN;

  assert.equal(
    email(result).html.includes("NaN"),
    false
  );
});

test("Legacy reports remain supported", () => {
  const result = fixture();

  delete result.qualityPreview;

  assert.equal(
    email(result).subject,
    "Your resume score: 96/100"
  );
});

test("HTML contains the full report link", () => {
  assert.ok(
    email().html.includes(
      'href="' + REPORT_URL + '"'
    )
  );
});

test("Plain text contains the full report link", () => {
  assert.ok(
    email().text.includes(REPORT_URL)
  );
});

test("Resume rewrite promotion is preserved", () => {
  assert.ok(
    email().html.includes(
      SITE_URL + "/#pricing"
    )
  );
});

test("Recommendations use shared presentation ordering", () => {
  const result = fixture();

  const expected =
    createReportPresentation(result)
      .recommendations
      .slice(0, 3);

  const output = email(result).text;

  let previousIndex = -1;

  for (const item of expected) {
    const currentIndex =
      output.indexOf(item.message);

    assert.ok(currentIndex >= 0);

    assert.ok(
      currentIndex > previousIndex
    );

    previousIndex = currentIndex;
  }
});

test("Only three recommendations appear", () => {
  const output = email();

  assert.ok(
    output.text.includes(
      "Use clear skill descriptions."
    )
  );

  assert.equal(
    output.text.includes(
      "Add relevant project evidence."
    ),
    false
  );

  assert.equal(
    output.html.includes(
      "Add relevant project evidence."
    ),
    false
  );
});

test("Duplicate recommendations are removed", () => {
  const result = fixture();

  result.modules[0].tips.unshift(
    "Describe the tools you used."
  );

  const output = email(result).text;

  const occurrences =
    output.split(
      "Describe the tools you used."
    ).length - 1;

  assert.equal(occurrences, 1);
});

test("Empty recommendations are handled", () => {
  const result = fixture();

  result.topIssues = [];
  result.modules = [];

  assert.ok(
    email(result).text.includes(
      "No additional priority recommendations"
    )
  );
});

test("Empty recommendations do not produce empty headings", () => {
  const result = fixture();

  result.topIssues = [];
  result.modules = [];

  assert.equal(
    email(result).html.includes(
      "Fix these first"
    ),
    false
  );
});

test("Structure cap guidance is preserved", () => {
  const result = fixture();

  result.total = 79;
  result.band = "fair";

  result.caps = [
    {
      max: 79,
      reason: "Required section missing.",
    },
  ];

  result.qualityPreview = {
    ...result.qualityPreview!,
    structureStatus: "fail",
    maximumScore: 79,
  };

  assert.ok(
    email(result).html.includes(
      "Required section missing."
    )
  );

  assert.ok(
    email(result).text.includes(
      "Required section missing."
    )
  );
});

test("Recommendation HTML is escaped", () => {
  const result = fixture();

  result.topIssues[0].message =
    "<script>alert(1)</script>";

  const output = email(result).html;

  assert.equal(
    output.includes("<script>"),
    false
  );

  assert.ok(
    output.includes("&lt;script&gt;")
  );
});

test("Recommendation title HTML is escaped", () => {
  const result = fixture();

  result.topIssues[0].module =
    "<b>Experience</b>";

  const output = email(result).html;

  assert.ok(
    output.includes(
      "&lt;b&gt;Experience&lt;/b&gt;"
    )
  );
});

test("Structure guidance HTML is escaped", () => {
  const result = fixture();

  result.caps = [
    {
      max: 79,
      reason: "<script>test</script>",
    },
  ];

  const output = email(result).html;

  assert.equal(
    output.includes("<script>"),
    false
  );

  assert.ok(
    output.includes("&lt;script&gt;")
  );
});

test("Report URL attributes are escaped", () => {
  const output = buildReportEmail({
    result: fixture(),

    reportUrl:
      REPORT_URL + '?a="test"&b=1',

    siteUrl: SITE_URL,
  });

  assert.ok(
    output.html.includes(
      "?a=&quot;test&quot;&amp;b=1"
    )
  );
});

test("Technical assessment details remain hidden", () => {
  const output = email();

  for (const phrase of [
    "Assessment coverage",
    "94%",
    "Role uncertain",
    "Provisional",
  ]) {
    assert.equal(
      output.html.includes(phrase),
      false
    );

    assert.equal(
      output.text.includes(phrase),
      false
    );
  }
});

test("Uncalibrated relevance is not displayed", () => {
  const output = email();

  assert.equal(
    output.html.includes(
      "Occupational relevance score"
    ),
    false
  );

  assert.equal(
    output.text.includes(
      "Occupational relevance score"
    ),
    false
  );
});

test("Universal ATS accuracy is not claimed", () => {
  assert.ok(
    email().text.includes(
      "not a universal ATS score"
    )
  );

  assert.ok(
    email().html.includes(
      "not a universal ATS score"
    )
  );
});

test("Email generation does not mutate the report", () => {
  const result = fixture();

  const before =
    JSON.stringify(result);

  email(result);

  assert.equal(
    JSON.stringify(result),
    before
  );
});

test("Email generation is deterministic", () => {
  assert.deepEqual(
    email(),
    email()
  );
});

test("Email contains valid document boundaries", () => {
  const output = email().html;

  assert.ok(
    output.startsWith(
      "<!doctype html>"
    )
  );

  assert.ok(
    output.endsWith("</html>")
  );
});

console.log(
  "\n========================================"
);

console.log(
  "REPORT EMAIL TEST SUMMARY"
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