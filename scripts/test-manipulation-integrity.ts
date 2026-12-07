import assert from "node:assert/strict";

import {
  MANIPULATION_CONFIG,
  extractMetricOccurrences,
  detectSuspiciousMetrics,
  hasMeaningfulSectionContent,
  detectEmptySections,
  detectHiddenText,
  finalizeManipulationFindings,
  summarizeManipulationFindings,
} from "@/lib/manipulation";

import type {
  MetricAnalysisInput,
  IntegritySection,
  HiddenTextEvidence,
} from "@/lib/manipulation";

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

function metricInput(
  lines: string[],
  reliable = true
): MetricAnalysisInput {
  return {
    extractionReliable: reliable,

    lines: lines.map(
      (text, lineIndex) => ({
        text,
        lineIndex,
        section: "experience",
      })
    ),
  };
}

function section(
  contentLines: string[],
  boundaryVerified = true
): IntegritySection {
  return {
    id: "skills",
    headingLineIndex: 5,
    contentLines,
    boundaryVerified,
  };
}

const hiddenEvidence: HiddenTextEvidence = {
  method: "invisible-rendering-mode",
  pageNumber: 1,
  characterCount: 100,
  verified: true,
  purpose: "unknown",
};

console.log(
  "\nPOSTING GLOBAL - MANIPULATION INTEGRITY TESTS\n"
);

// --------------------------------------------------
// METRIC EXTRACTION
// --------------------------------------------------

test("Percentage extraction", () => {
  const result = extractMetricOccurrences(
    metricInput(["Improved efficiency by 25%"])
  );

  assert.equal(result.length, 1);
  assert.equal(result[0].value, 25);
  assert.equal(result[0].kind, "percentage");
});

test("Decimal percentage extraction", () => {
  const result = extractMetricOccurrences(
    metricInput(["Improved accuracy by 12.5%"])
  );

  assert.equal(result[0].value, 12.5);
});

test("Comma-separated percentage extraction", () => {
  const result = extractMetricOccurrences(
    metricInput(["Revenue increased by 1,500%"])
  );

  assert.equal(result[0].value, 1500);
});

test("Negative percentage extraction", () => {
  const result = extractMetricOccurrences(
    metricInput(["Cost variation was -20%"])
  );

  assert.equal(result[0].value, -20);
});

test("Multiplier extraction", () => {
  const result = extractMetricOccurrences(
    metricInput(["Achieved 3x performance"])
  );

  assert.equal(result[0].value, 3);
  assert.equal(result[0].kind, "multiplier");
});

test("Unicode multiplier extraction", () => {
  const result = extractMetricOccurrences(
    metricInput(["Achieved 3× performance"])
  );

  assert.equal(result[0].value, 3);
});

test("Employment dates are not metrics", () => {
  assert.deepEqual(
    extractMetricOccurrences(
      metricInput(["2020 - 2026"])
    ),
    []
  );
});

test("Ordinary numerical quantities are ignored", () => {
  assert.deepEqual(
    extractMetricOccurrences(
      metricInput(["Managed 500 employees"])
    ),
    []
  );
});

test("Metric line positions are preserved", () => {
  const result = extractMetricOccurrences(
    metricInput([
      "Professional experience",
      "Improved efficiency by 25%",
    ])
  );

  assert.equal(result[0].lineIndex, 1);
});

test("Unreliable extraction blocks metrics", () => {
  assert.deepEqual(
    extractMetricOccurrences(
      metricInput(["Improved by 1500%"], false)
    ),
    []
  );
});

test("Excessive metric input is rejected", () => {
  assert.deepEqual(
    extractMetricOccurrences(
      metricInput([
        "a".repeat(
          MANIPULATION_CONFIG.limits
            .maximumInputCharacters + 1
        ),
      ])
    ),
    []
  );
});

// --------------------------------------------------
// METRIC FINDINGS
// --------------------------------------------------

test("Ordinary achievements are not flagged", () => {
  assert.deepEqual(
    detectSuspiciousMetrics(
      metricInput([
        "Improved efficiency by 25%",
        "Reduced costs by 15%",
        "Increased revenue by 150%",
      ])
    ),
    []
  );
});

test("Unusual percentage produces advisory", () => {
  const result = detectSuspiciousMetrics(
    metricInput(["Increased revenue by 1500%"])
  );

  assert.equal(result.length, 1);

  assert.equal(
    result[0].id,
    "unusual-percentage-magnitude"
  );
});

test("Unusual percentage is not verified fraud", () => {
  const result = detectSuspiciousMetrics(
    metricInput(["Increased revenue by 1500%"])
  );

  assert.equal(
    result[0].evidenceStatus,
    "suspected"
  );

  assert.equal(
    result[0].confidence,
    "low"
  );

  assert.equal(
    result[0].penaltyEligible,
    false
  );
});

test("Repeated metrics are detected", () => {
  const result = detectSuspiciousMetrics(
    metricInput([
      "Achieved 95% accuracy",
      "Maintained 95% satisfaction",
      "Delivered 95% completion",
      "Recorded 95% compliance",
    ])
  );

  assert.equal(result.length, 1);

  assert.equal(
    result[0].id,
    "repeated-numerical-claims"
  );

  assert.equal(
    result[0].evidence[0].count,
    4
  );
});

test("Three repeated metrics remain below threshold", () => {
  assert.deepEqual(
    detectSuspiciousMetrics(
      metricInput([
        "Achieved 95% accuracy",
        "Maintained 95% satisfaction",
        "Recorded 95% compliance",
      ])
    ),
    []
  );
});

test("Same-line metric repetition is not inflated", () => {
  assert.deepEqual(
    detectSuspiciousMetrics(
      metricInput(["95% 95% 95% 95%"])
    ),
    []
  );
});

test("Percentage and multiplier are separate", () => {
  assert.deepEqual(
    detectSuspiciousMetrics(
      metricInput([
        "Improved by 5%",
        "Increased by 5%",
        "Achieved 5x performance",
        "Delivered 5x throughput",
      ])
    ),
    []
  );
});

test("Metric findings do not expose original claims", () => {
  const result = detectSuspiciousMetrics(
    metricInput([
      "Confidential project increased revenue by 1500%",
    ])
  );

  assert.equal(
    JSON.stringify(result)
      .includes("Confidential project"),
    false
  );
});

test("Metric analysis does not mutate input", () => {
  const input = metricInput([
    "Increased revenue by 1500%",
  ]);

  const before = JSON.stringify(input);

  detectSuspiciousMetrics(input);

  assert.equal(
    JSON.stringify(input),
    before
  );
});

// --------------------------------------------------
// EMPTY SECTION CONTENT
// --------------------------------------------------

test("Empty content is not meaningful", () => {
  assert.equal(
    hasMeaningfulSectionContent([]),
    false
  );
});

test("Whitespace is not meaningful", () => {
  assert.equal(
    hasMeaningfulSectionContent([
      " ",
      "\t",
      "",
    ]),
    false
  );
});

test("Bullet-only content is not meaningful", () => {
  assert.equal(
    hasMeaningfulSectionContent([
      "•",
      "-",
      "***",
    ]),
    false
  );
});

test("Placeholder content is not meaningful", () => {
  assert.equal(
    hasMeaningfulSectionContent([
      "N/A",
      "To be updated",
      "TBD",
    ]),
    false
  );
});

test("Placeholder punctuation is normalized", () => {
  assert.equal(
    hasMeaningfulSectionContent([
      "N/A.",
      "TBD!",
    ]),
    false
  );
});

test("Normal skills are meaningful", () => {
  assert.equal(
    hasMeaningfulSectionContent([
      "Python",
      "SQL",
    ]),
    true
  );
});

test("Short C skill is preserved", () => {
  assert.equal(
    hasMeaningfulSectionContent(["C"]),
    true
  );
});

test("Short R skill is preserved", () => {
  assert.equal(
    hasMeaningfulSectionContent(["R"]),
    true
  );
});

test("Numerical content is preserved", () => {
  assert.equal(
    hasMeaningfulSectionContent(["2026"]),
    true
  );
});

test("Mixed placeholder and real content is meaningful", () => {
  assert.equal(
    hasMeaningfulSectionContent([
      "N/A",
      "Python",
    ]),
    true
  );
});

// --------------------------------------------------
// EMPTY SECTION FINDINGS
// --------------------------------------------------

test("Verified empty section is detected", () => {
  const result = detectEmptySections({
    extractionReliable: true,
    sections: [section([])],
  });

  assert.equal(result.length, 1);

  assert.equal(
    result[0].category,
    "empty-sections"
  );
});

test("Nonempty section is not flagged", () => {
  assert.deepEqual(
    detectEmptySections({
      extractionReliable: true,
      sections: [section(["Python"])],
    }),
    []
  );
});

test("Unverified section boundaries block findings", () => {
  assert.deepEqual(
    detectEmptySections({
      extractionReliable: true,
      sections: [section([], false)],
    }),
    []
  );
});

test("Unreliable extraction blocks empty sections", () => {
  assert.deepEqual(
    detectEmptySections({
      extractionReliable: false,
      sections: [section([])],
    }),
    []
  );
});

test("Empty section avoids duplicate penalties", () => {
  const result = detectEmptySections({
    extractionReliable: true,
    sections: [section([])],
  });

  assert.equal(
    result[0].existingQualityIssue,
    true
  );

  assert.equal(
    result[0].penaltyEligible,
    false
  );
});

test("Section heading position is preserved", () => {
  const result = detectEmptySections({
    extractionReliable: true,
    sections: [section([])],
  });

  assert.deepEqual(
    result[0].evidence[0].lineIndices,
    [5]
  );
});

test("Duplicate section positions are counted once", () => {
  const result = detectEmptySections({
    extractionReliable: true,

    sections: [
      section([]),
      section([]),
    ],
  });

  assert.equal(
    result[0].evidence.length,
    1
  );
});

test("Empty section analysis does not mutate input", () => {
  const input = {
    extractionReliable: true,
    sections: [section([])],
  };

  const before = JSON.stringify(input);

  detectEmptySections(input);

  assert.equal(
    JSON.stringify(input),
    before
  );
});

// --------------------------------------------------
// HIDDEN TEXT
// --------------------------------------------------

test("Unavailable inspection remains unavailable", () => {
  const result = detectHiddenText({
    inspectionStatus: "unavailable",
    evidence: [],
  });

  assert.equal(result.status, "unavailable");
  assert.deepEqual(result.findings, []);
});

test("Partial inspection remains partial", () => {
  const result = detectHiddenText({
    inspectionStatus: "partial",
    evidence: [hiddenEvidence],
  });

  assert.equal(result.status, "partial");
  assert.deepEqual(result.findings, []);
});

test("Complete inspection with no evidence is safe", () => {
  const result = detectHiddenText({
    inspectionStatus: "complete",
    evidence: [],
  });

  assert.equal(result.status, "complete");
  assert.deepEqual(result.findings, []);
});

test("Verified invisible text is detected", () => {
  const result = detectHiddenText({
    inspectionStatus: "complete",
    evidence: [hiddenEvidence],
  });

  assert.equal(result.findings.length, 1);

  assert.equal(
    result.findings[0].evidenceStatus,
    "verified"
  );
});

test("Unverified hidden text is excluded", () => {
  const result = detectHiddenText({
    inspectionStatus: "complete",

    evidence: [
      {
        ...hiddenEvidence,
        verified: false,
      },
    ],
  });

  assert.equal(result.status, "partial");
  assert.deepEqual(result.findings, []);
});

test("Legitimate OCR is excluded", () => {
  const result = detectHiddenText({
    inspectionStatus: "complete",

    evidence: [
      {
        ...hiddenEvidence,
        purpose: "ocr",
      },
    ],
  });

  assert.deepEqual(result.findings, []);
});

test("Accessibility text is excluded", () => {
  const result = detectHiddenText({
    inspectionStatus: "complete",

    evidence: [
      {
        ...hiddenEvidence,
        purpose: "accessibility",
      },
    ],
  });

  assert.deepEqual(result.findings, []);
});

test("Negative character count is rejected", () => {
  const result = detectHiddenText({
    inspectionStatus: "complete",

    evidence: [
      {
        ...hiddenEvidence,
        characterCount: -1,
      },
    ],
  });

  assert.equal(result.status, "partial");
  assert.deepEqual(result.findings, []);
});

test("Invalid page number is rejected", () => {
  const result = detectHiddenText({
    inspectionStatus: "complete",

    evidence: [
      {
        ...hiddenEvidence,
        pageNumber: 0,
      },
    ],
  });

  assert.equal(result.status, "partial");
  assert.deepEqual(result.findings, []);
});

test("Duplicate hidden text evidence is removed", () => {
  const result = detectHiddenText({
    inspectionStatus: "complete",

    evidence: [
      hiddenEvidence,
      hiddenEvidence,
    ],
  });

  assert.equal(
    result.findings[0].evidence.length,
    1
  );
});

test("Hidden text does not establish dishonest intent", () => {
  const result = detectHiddenText({
    inspectionStatus: "complete",
    evidence: [hiddenEvidence],
  });

  assert.equal(
    result.findings[0].penaltyEligible,
    false
  );

  assert.equal(
    result.findings[0].severity,
    "warning"
  );
});

test("Hidden text analysis does not mutate input", () => {
  const input = {
    inspectionStatus: "complete" as const,
    evidence: [hiddenEvidence],
  };

  const before = JSON.stringify(input);

  detectHiddenText(input);

  assert.equal(
    JSON.stringify(input),
    before
  );
});

// --------------------------------------------------
// COMBINED FINDINGS
// --------------------------------------------------

test("Combined integrity findings are aggregated", () => {
  const findings = finalizeManipulationFindings([
    ...detectSuspiciousMetrics(
      metricInput(["Increased revenue by 1500%"])
    ),

    ...detectEmptySections({
      extractionReliable: true,
      sections: [section([])],
    }),

    ...detectHiddenText({
      inspectionStatus: "complete",
      evidence: [hiddenEvidence],
    }).findings,
  ]);

  assert.equal(findings.length, 3);

  const summary =
    summarizeManipulationFindings(findings);

  assert.equal(summary.verifiedCount, 1);
  assert.equal(summary.observedCount, 1);
  assert.equal(summary.suspectedCount, 1);
  assert.equal(summary.penaltyEligibleCount, 0);
});

test("Combined integrity findings are deterministic", () => {
  const input = metricInput([
    "Increased revenue by 1500%",
  ]);

  assert.deepEqual(
    detectSuspiciousMetrics(input),
    detectSuspiciousMetrics(input)
  );
});

// --------------------------------------------------
// SUMMARY
// --------------------------------------------------

console.log(
  "\n========================================"
);

console.log(
  "MANIPULATION INTEGRITY TEST SUMMARY"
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