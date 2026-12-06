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

  // I01 - HEADER EXTRACTION

  assert.equal(
    prepared.prepared.header.name?.value,
    "ASHA TEST"
  );

  console.log(
    "PASS - I01 - Prepared header available"
  );

  // I02 - ORIGINAL PARSER RESULT

  assert.strictEqual(
    prepared.prepared.original,
    standard.parsed
  );

  console.log(
    "PASS - I02 - Original parser result preserved"
  );

  // I03 - SECTIONS AND DATES

  assert.ok(
    prepared.prepared.sections.length > 0
  );

  assert.ok(
    prepared.prepared.dates.ranges.length > 0
  );

  console.log(
    "PASS - I03 - Sections and dates available"
  );

  // I04 - PHASE 04 QUALITY SCORE

  const standardResult =
    runScoring(standard);

  assert.equal(
    standardResult.quality?.version,
    "1.0.0"
  );

  assert.equal(
    standardResult.total,
    96
  );

  assert.equal(
    standardResult.rawTotal,
    96
  );

  assert.equal(
    standardResult.quality?.coverage,
    94
  );

  assert.equal(
    standardResult.quality?.status,
    "provisional"
  );

  assert.equal(
    standardResult.total,
    standardResult.quality?.finalScore
  );

  assert.equal(
    standardResult.structure?.status,
    "pass"
  );

  console.log(
    "PASS - I04 - Standard PDF quality score verified"
  );

  // I05 - CONTACT FORMAT EQUIVALENCE

  const separate = await loadInput(
    "single-column/T10_wrong_contact.pdf"
  );

  const separateResult =
    runScoring(separate);

  assert.equal(
    separateResult.total,
    standardResult.total
  );

  assert.equal(
    separateResult.quality?.coverage,
    standardResult.quality?.coverage
  );

  assert.equal(
    separateResult.structure?.status,
    "pass"
  );

  console.log(
    "PASS - I05 - Separate contact lines receive equal quality score"
  );

  // I06 - MIXED-LAYOUT SAFEGUARDS

  const mixed = await loadInput(
    "mixed-layout/T11_mixed_pages.pdf"
  );

  const mixedResult =
    runScoring(mixed);

  // Phase 04 quality scoring:
  //
  // Raw quality score: 91
  // Final quality score: 79
  // Assessment coverage: 84%
  //
  // Unassessed structure criteria retain
  // their configured maximum of 10.
  //
  // Their assessed maximum remains zero.

  assert.equal(
    mixedResult.rawTotal,
    91
  );

  assert.equal(
    mixedResult.total,
    79
  );

  assert.equal(
    mixedResult.quality?.coverage,
    84
  );

  assert.equal(
    mixedResult.quality?.status,
    "provisional"
  );

  assert.equal(
    mixedResult.structure?.status,
    "fail"
  );

  assert.equal(
    mixedResult.structure?.maximumScore,
    79
  );

  assert.ok(
    mixedResult.structure?.violations.some(
      (violation) =>
        violation.code === "L06_SINGLE_COLUMN"
    )
  );

  assert.ok(
    mixedResult.total <= mixedResult.rawTotal
  );

  assert.ok(
    mixedResult.quality?.caps.some(
      (cap) =>
        cap.code === "NON_SINGLE_COLUMN" &&
        cap.max === 79
    )
  );

  const mixedStructureModule =
    mixedResult.modules.find(
      (module) =>
        module.id === "structure"
    );

  assert.ok(mixedStructureModule);

  assert.equal(
    mixedStructureModule.points,
    0
  );

  assert.equal(
    mixedStructureModule.max,
    10
  );

  assert.equal(
    mixedStructureModule.assessedMax,
    0
  );

  assert.equal(
    mixedStructureModule.unassessedMax,
    10
  );

  assert.equal(
    mixedStructureModule.coverage,
    0
  );

  console.log(
    "PASS - I06 - Mixed-layout cap and unassessed points preserved"
  );

  // I07 - UNRELIABLE EXTRACTION

  const overlapping = await loadInput(
    "invalid/T12_overlapping_text.pdf"
  );

  assert.throws(
    () => prepareScoringInput(overlapping),
    {
      code: "UNRELIABLE_EXTRACTION",
    }
  );

  console.log(
    "PASS - I07 - Unreliable extraction blocked"
  );

  // I08 - UNREADABLE DOCUMENT

  const unreadable = await loadInput(
    "invalid/T13_image_only.pdf"
  );

  assert.throws(
    () => prepareScoringInput(unreadable),
    {
      code: "UNREADABLE_DOCUMENT",
    }
  );

  console.log(
    "PASS - I08 - Unreadable document blocked"
  );

  // I09 - DOCX VERIFICATION

  const docx = await loadInput(
    "docx/T14_standard.docx"
  );

  assert.throws(
    () => prepareScoringInput(docx),
    {
      code: "UNRELIABLE_EXTRACTION",
    }
  );

  console.log(
    "PASS - I09 - DOCX restriction preserved"
  );

  // I10 - DETERMINISTIC REPEATABILITY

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