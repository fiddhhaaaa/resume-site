import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  extractResumeText,
} from "@/lib/parsers";

import {
  prepareScoringInput,
  runScoring,
} from "@/lib/scoring";

import type {
  ScoreInput,
} from "@/lib/scoring/types";

import {
  runIntegratedScoring,
} from "@/lib/scoring/occupational";

import {
  analyzeResumeIntegrity,
  createUnavailableManipulationResult,
} from "@/lib/manipulation/analyze";

async function main(): Promise<void> {
  let passed = 0;

  function test(
    name: string,
    run: () => void
  ): void {
    run();

    passed++;

    console.log(
      "PASS - " + name
    );
  }

  const file =
    "tests/fixtures/resumes/single-column/T01_standard.pdf";

  const buffer =
    await readFile(file);

  const parsed =
    await extractResumeText(
      buffer,
      "T01_standard.pdf"
    );

  const input: ScoreInput = {
    parsed,
    level: "experienced",
    applyingTo: "IN",
    role: null,
    jobAd: "",
  };

  const prepared =
    prepareScoringInput(input);

  const before =
    JSON.stringify(prepared);

  const integrity =
    analyzeResumeIntegrity(prepared);

  test("Integrity version is available", () => {
    assert.equal(
      integrity.version,
      "1.0.0"
    );
  });

  test("Reliable extraction is preserved", () => {
    assert.equal(
      integrity.coverage.extractionReliable,
      true
    );
  });

  test("Incomplete inspection remains partial", () => {
    assert.equal(
      integrity.coverage.status,
      "partial"
    );
  });

  test("Hidden text limitation is disclosed", () => {
    assert.ok(
      integrity.warnings.some(
        (warning) =>
          warning.includes("Hidden text")
      )
    );
  });

  test("Missing NLP evidence is disclosed", () => {
    assert.ok(
      integrity.warnings.some(
        (warning) =>
          warning.includes("skill repetition")
      )
    );
  });

  test("Integrity does not mutate preprocessing", () => {
    assert.equal(
      JSON.stringify(prepared),
      before
    );
  });

  test("Integrity analysis is deterministic", () => {
    assert.deepEqual(
      integrity,
      analyzeResumeIntegrity(prepared)
    );
  });

  test("Integrity findings are advisory", () => {
    assert.ok(
      integrity.findings.every(
        (finding) =>
          !finding.penaltyEligible
      )
    );
  });

  test("Integrity summary is consistent", () => {
    assert.equal(
      integrity.summary.findingCount,
      integrity.findings.length
    );
  });

  test("Unavailable analysis is explicit", () => {
    assert.equal(
      createUnavailableManipulationResult()
        .coverage.status,
      "unavailable"
    );
  });

  const baseline =
    runScoring(input);

  let calls = 0;

  const integrated =
    await runIntegratedScoring(
      input,
      {
        analyzer: async () => {
          calls++;

          throw new Error(
            "Simulated occupational failure."
          );
        },
      }
    );

  test("Occupational analysis executes once", () => {
    assert.equal(calls, 1);
  });

  test("Occupational failure is handled", () => {
    assert.equal(
      integrated.occupational.status,
      "unavailable"
    );
  });

  test("Integrity survives occupational failure", () => {
    assert.equal(
      integrated.integrity.coverage.status,
      "partial"
    );
  });

  test("Quality score remains unchanged", () => {
    assert.equal(
      integrated.total,
      baseline.total
    );
  });

  test("Quality modules remain unchanged", () => {
    assert.deepEqual(
      integrated.modules,
      baseline.modules
    );
  });

  test("Quality caps remain unchanged", () => {
    assert.deepEqual(
      integrated.caps,
      baseline.caps
    );
  });

  test("Quality assessment remains unchanged", () => {
    assert.deepEqual(
      integrated.quality,
      baseline.quality
    );
  });

  test("No additional integrity penalties", () => {
    assert.equal(
      integrated.integrity.summary
        .penaltyEligibleCount,
      0
    );
  });

  test("Legacy relevance score remains disabled", () => {
    assert.equal(
      integrated.relevance?.score,
      null
    );
  });

  test("Raw NLP document is not stored", () => {
    assert.equal(
      "document" in integrated,
      false
    );

    assert.equal(
      "detection" in integrated,
      false
    );
  });

  console.log(
    "\n========================================"
  );

  console.log(
    "MANIPULATION INTEGRATION TEST SUMMARY"
  );

  console.log(
    "Passed: " + passed
  );

  console.log("Failed: 0");

  console.log("Status: SUCCESS");

  console.log(
    "========================================"
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});