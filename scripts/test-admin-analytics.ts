import assert from "node:assert/strict";

import {
  percentage,
  validScore,
  scoreBand,
  formatMetric,
} from "@/lib/admin/metrics";

let passed = 0;
let failed = 0;

function test(
  name: string,
  run: () => void
) {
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

console.log(
  "\nPOSTING GLOBAL - ADMIN ANALYTICS TESTS\n"
);

test("Percentage calculation is correct", () => {
  assert.equal(percentage(5, 10), 50);
});

test("Percentage rounds to one decimal", () => {
  assert.equal(percentage(1, 3), 33.3);
});

test("Zero conversion is valid", () => {
  assert.equal(percentage(0, 10), 0);
});

test("Full conversion is valid", () => {
  assert.equal(percentage(10, 10), 100);
});

test("Empty denominator is unavailable", () => {
  assert.equal(percentage(0, 0), null);
});

test("Negative numerator is rejected", () => {
  assert.equal(percentage(-1, 10), null);
});

test("Negative denominator is rejected", () => {
  assert.equal(percentage(1, -10), null);
});

test("Excessive numerator is rejected", () => {
  assert.equal(percentage(11, 10), null);
});

test("Non-finite numerator is rejected", () => {
  assert.equal(
    percentage(Number.NaN, 10),
    null
  );
});

test("Non-finite denominator is rejected", () => {
  assert.equal(
    percentage(1, Infinity),
    null
  );
});

test("Valid quality score is accepted", () => {
  assert.equal(validScore(96), 96);
});

test("Zero score is accepted", () => {
  assert.equal(validScore(0), 0);
});

test("Maximum score is accepted", () => {
  assert.equal(validScore(100), 100);
});

test("Negative score is rejected", () => {
  assert.equal(validScore(-1), null);
});

test("Excessive score is rejected", () => {
  assert.equal(validScore(101), null);
});

test("Missing score is unavailable", () => {
  assert.equal(validScore(undefined), null);
});

test("Null score is unavailable", () => {
  assert.equal(validScore(null), null);
});

test("Numeric strings are rejected", () => {
  assert.equal(validScore("96"), null);
});

test("Non-finite score is rejected", () => {
  assert.equal(validScore(Infinity), null);
});

test("Strong band starts at 80", () => {
  assert.equal(scoreBand(80), "strong");
});

test("Fair band includes 79", () => {
  assert.equal(scoreBand(79), "fair");
});

test("Fair band starts at 60", () => {
  assert.equal(scoreBand(60), "fair");
});

test("Poor band includes 59", () => {
  assert.equal(scoreBand(59), "poor");
});

test("Poor band includes zero", () => {
  assert.equal(scoreBand(0), "poor");
});

test("Invalid score has no performance band", () => {
  assert.equal(
    scoreBand(null),
    "unavailable"
  );
});

test("Unavailable metrics are not zero", () => {
  assert.equal(
    formatMetric(null),
    "Unavailable"
  );
});

test("Unavailable metrics omit suffix", () => {
  assert.equal(
    formatMetric(null, "%"),
    "Unavailable"
  );
});

test("Zero metric remains visible", () => {
  assert.equal(formatMetric(0), "0");
});

test("Metric suffix is preserved", () => {
  assert.equal(
    formatMetric(94, "%"),
    "94%"
  );
});

test("Large counts are formatted", () => {
  assert.equal(
    formatMetric(1000),
    "1,000"
  );
});

test("Non-finite metric is unavailable", () => {
  assert.equal(
    formatMetric(Number.NaN),
    "Unavailable"
  );
});

console.log(
  "\n========================================"
);

console.log(
  "ADMIN ANALYTICS TEST SUMMARY"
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