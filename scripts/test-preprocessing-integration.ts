import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  extractResumeText,
} from "../src/lib/parsers";

import {
  prepareScoringInput,
  runScoring,
} from "../src/lib/scoring";

import type {
  ScoreInput,
} from "../src/lib/scoring/types";

async function loadInput(
  relativePath: string
): Promise<ScoreInput> {
  const filePath = path.join(
    process.cwd(),
    "tests",
    "fixtures",
    "resumes",
    relativePath
  );

  const buffer = await readFile(filePath);

  const parsed = await extractResumeText(
    buffer,
    path.basename(filePath)
  );

  return {
    parsed,
    level: "experienced",
    applyingTo: "IN",
    role: null,
    jobAd: "",
  };
}

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - PREPROCESSING INTEGRATION TESTS\n"
  );

  const standard = await loadInput(
    "single-column/T01_standard.pdf"
  );

  const prepared =
    prepareScoringInput(standard);

  assert.equal(
    prepared.prepared.header.name?.value,
    "ASHA TEST"
  );

  console.log(
    "PASS - I01 - Prepared header available"
  );

  assert.strictEqual(
    prepared.prepared.original,
    standard.parsed
  );

  console.log(
    "PASS - I02 - Original parser result preserved"
  );

  assert.ok(
    prepared.prepared.sections.length > 0
  );

  assert.ok(
    prepared.prepared.dates.ranges.length > 0
  );

  console.log(
    "PASS - I03 - Sections and dates available"
  );

  const standardResult =
    runScoring(standard);

  assert.equal(
    standardResult.total,
    91
  );

  console.log(
    "PASS - I04 - Standard PDF score unchanged"
  );

  const separate = await loadInput(
    "single-column/T10_wrong_contact.pdf"
  );

  assert.equal(
    runScoring(separate).total,
    standardResult.total
  );

  console.log(
    "PASS - I05 - Separate contact lines score unchanged"
  );

  const mixed = await loadInput(
    "mixed-layout/T11_mixed_pages.pdf"
  );

  const mixedResult = runScoring(mixed);

  assert.equal(
    mixedResult.rawTotal,
    91
  );

  assert.equal(
    mixedResult.total,
    79
  );

  console.log(
    "PASS - I06 - Mixed-layout score cap preserved"
  );

  const overlapping = await loadInput(
    "invalid/T12_overlapping_text.pdf"
  );

  assert.throws(
    () => prepareScoringInput(overlapping),
    { code: "UNRELIABLE_EXTRACTION" }
  );

  console.log(
    "PASS - I07 - Unreliable extraction blocked"
  );

  const unreadable = await loadInput(
    "invalid/T13_image_only.pdf"
  );

  assert.throws(
    () => prepareScoringInput(unreadable),
    { code: "UNREADABLE_DOCUMENT" }
  );

  console.log(
    "PASS - I08 - Unreadable document blocked"
  );

  const docx = await loadInput(
    "docx/T14_standard.docx"
  );

  assert.throws(
    () => prepareScoringInput(docx),
    { code: "UNRELIABLE_EXTRACTION" }
  );

  console.log(
    "PASS - I09 - DOCX restriction preserved"
  );

  assert.deepEqual(
    runScoring(standard),
    standardResult
  );

  console.log(
    "PASS - I10 - Deterministic scoring preserved"
  );

  console.log(
    "\n========================================"
  );

  console.log(
    "FINAL INTEGRATION TEST SUMMARY"
  );

  console.log("Total: 10");
  console.log("Passed: 10");
  console.log("Failed: 0");
  console.log("Pass rate: 100.00%");

  console.log(
    "========================================"
  );
}

main().catch((error) => {
  console.error(
    "Integration test failed:",
    error
  );

  process.exitCode = 1;
});