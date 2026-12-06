import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  extractResumeText,
} from "../src/lib/parsers";

import type {
  ParsedResume,
  ParsedLine,
} from "../src/lib/parsers/types";

import {
  runScoring,
  applyScoreCaps,
} from "../src/lib/scoring";

import type {
  ScoreInput,
} from "../src/lib/scoring/types";

let passed = 0;

function test(
  name: string,
  callback: () => void
): void {
  callback();
  passed++;

  console.log(`PASS - ${name}`);
}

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

/**
 * Synthetic input for scoring rule tests.
 *
 * Verified layout metadata is retained
 * deliberately to isolate logical rules.
 *
 * This does not independently verify
 * the physical geometry of a PDF.
 */

function withLines(
  original: ParsedResume,
  values: string[]
): ParsedResume {
  const lines: ParsedLine[] = values.map(
    (text, index) => ({
      text,
      page: 1,
      lineNumber: index + 1,
      x: null,
      y: null,
      width: null,
      height: null,
      items: [],
      source: "raw-text",
    })
  );

  return {
    ...original,
    text: values.join("\n"),
    lines,
  };
}

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - STRUCTURE SCORING INTEGRATION TESTS\n"
  );

  // LOAD ACTUAL RESUME FIXTURES

  const standard = await loadInput(
    "single-column/T01_standard.pdf"
  );

  const separate = await loadInput(
    "single-column/T10_wrong_contact.pdf"
  );

  const mixed = await loadInput(
    "mixed-layout/T11_mixed_pages.pdf"
  );

  const twoColumns = await loadInput(
    "multi-column/T04_two_columns.pdf"
  );

  const overlapping = await loadInput(
    "invalid/T12_overlapping_text.pdf"
  );

  const unreadable = await loadInput(
    "invalid/T13_image_only.pdf"
  );

  const docx = await loadInput(
    "docx/T14_standard.docx"
  );

  // SYNTHETIC RESUME CONTENT

  const base = [
    "ASHA TEST",
    "Data Analyst",
    "Calicut, Kerala",
    "+91 98765 43210 | asha.test@example.com",
    "Professional Summary",
    "Data analyst with experience in reporting.",
    "Technical Skills",
    "Python, SQL, Excel, Power BI",
    "Professional Experience",
    "Data Analyst, Example Company",
    "January 2023 - December 2025",
    "Developed business intelligence dashboards.",
    "Education",
    "Bachelor of Technology, 2022",
  ];

  function synthetic(
    values: string[],
    level: ScoreInput["level"] =
      "experienced"
  ): ScoreInput {
    return {
      ...standard,

      level,

      parsed: withLines(
        standard.parsed,
        values
      ),
    };
  }

  // GENERATE BASELINE REPORTS

  const standardResult =
    runScoring(standard);

  const separateResult =
    runScoring(separate);

  const mixedResult =
    runScoring(mixed);

  const twoColumnResult =
    runScoring(twoColumns);

  // I01 - STRUCTURE RESULT CONTRACT

  test(
    "I01 - Full scoring result includes structure validation",
    () => {
      assert.ok(
        standardResult.structure
      );

      assert.ok(
        standardResult.quality
      );

      assert.deepEqual(
        standardResult.quality.structure,
        standardResult.structure
      );
    }
  );

  // I02 - STANDARD STRUCTURE

  test(
    "I02 - Standard PDF passes structure",
    () => {
      assert.equal(
        standardResult.structure?.status,
        "pass"
      );

      assert.equal(
        standardResult.structure?.maximumScore,
        100
      );

      assert.equal(
        standardResult.structure?.eligibleForHigherScore,
        true
      );
    }
  );

  // I03 - PHASE 04 QUALITY BASELINE

  test(
    "I03 - Standard PDF quality score matches version 1.0.0 baseline",
    () => {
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

      assert.ok(
        standardResult.total <=
          standardResult.rawTotal
      );
    }
  );

  // I04 - CONTACT FORMAT EQUIVALENCE

  test(
    "I04 - Separate contact lines receive equal score",
    () => {
      assert.equal(
        separateResult.structure?.status,
        "pass"
      );

      assert.equal(
        separateResult.total,
        standardResult.total
      );

      assert.equal(
        separateResult.quality?.coverage,
        standardResult.quality?.coverage
      );
    }
  );

  // I05 - FULL STRUCTURE POINTS

  test(
    "I05 - Passing structure receives full applicable structure points",
    () => {
      const module =
        standardResult.modules.find(
          (item) =>
            item.id === "structure"
        );

      assert.ok(module);

      assert.equal(
        module.max,
        10
      );

      assert.equal(
        module.points,
        module.max
      );

      assert.equal(
        module.assessedMax,
        10
      );

      assert.equal(
        module.unassessedMax,
        0
      );

      assert.equal(
        module.coverage,
        100
      );
    }
  );

  // I06 - MIXED-LAYOUT STRUCTURE FAILURE

  test(
    "I06 - Mixed layout fails structure",
    () => {
      assert.equal(
        mixedResult.structure?.status,
        "fail"
      );

      assert.equal(
        mixedResult.structure?.maximumScore,
        79
      );

      assert.equal(
        mixedResult.structure?.eligibleForHigherScore,
        false
      );

      assert.ok(
        mixedResult.structure?.violations.some(
          (item) =>
            item.code === "L06_SINGLE_COLUMN"
        )
      );
    }
  );

  // I07 - MIXED-LAYOUT SCORE CAP

  test(
    "I07 - Mixed layout cannot exceed 79",
    () => {
      assert.equal(
        mixedResult.rawTotal,
        91
      );

      assert.equal(
        mixedResult.total,
        79
      );

      assert.ok(
        mixedResult.total <=
          mixedResult.rawTotal
      );

      assert.ok(
        mixedResult.quality?.caps.some(
          (cap) =>
            cap.code === "NON_SINGLE_COLUMN" &&
            cap.max === 79
        )
      );
    }
  );

  // I08 - TWO-COLUMN SCORE CAP

  test(
    "I08 - Two-column layout cannot exceed 79",
    () => {
      assert.equal(
        twoColumnResult.structure?.status,
        "fail"
      );

      assert.equal(
        twoColumnResult.structure?.maximumScore,
        79
      );

      assert.ok(
        twoColumnResult.total <= 79
      );

      assert.ok(
        twoColumnResult.total <=
          twoColumnResult.rawTotal
      );

      assert.equal(
        twoColumnResult.total,
        72
      );
    }
  );

  // I09 - UNASSESSED STRUCTURE CRITERIA

  test(
    "I09 - Unassessed multi-column structure retains configured weight without awarding points",
    () => {
      const module =
        mixedResult.modules.find(
          (item) =>
            item.id === "structure"
        );

      assert.ok(module);

      assert.equal(
        module.points,
        0
      );

      assert.equal(
        module.max,
        10
      );

      assert.equal(
        module.assessedMax,
        0
      );

      assert.equal(
        module.unassessedMax,
        10
      );

      assert.equal(
        module.coverage,
        0
      );

      assert.equal(
        mixedResult.quality?.coverage,
        84
      );

      assert.equal(
        mixedResult.quality?.status,
        "provisional"
      );

      const qualityModule =
        mixedResult.quality?.modules.find(
          (item) =>
            item.id === "structure"
        );

      assert.ok(qualityModule);

      assert.ok(
        qualityModule.criteria.every(
          (criterion) =>
            criterion.status === "unassessed" &&
            criterion.points === null
        )
      );
    }
  );

  // I10 - CONTACT ORDER

  test(
    "I10 - Reversed contact order enforces structure cap",
    () => {
      const values = [...base];

      values[3] =
        "asha.test@example.com | +91 98765 43210";

      const result = runScoring(
        synthetic(values)
      );

      assert.equal(
        result.structure?.status,
        "fail"
      );

      assert.ok(
        result.total <= 79
      );

      assert.ok(
        result.structure?.violations.some(
          (item) =>
            item.code === "H11_CONTACT_ORDER"
        )
      );
    }
  );

  // I11 - ADDITIONAL SECTION ORDER

  test(
    "I11 - Additional sections before education enforce cap",
    () => {
      const values = [
        ...base.slice(0, 12),

        "Certifications",
        "Data Analytics Fundamentals",

        ...base.slice(12),
      ];

      const result = runScoring(
        synthetic(values)
      );

      assert.equal(
        result.structure?.status,
        "fail"
      );

      assert.ok(
        result.total <= 79
      );

      assert.ok(
        result.structure?.violations.some(
          (item) =>
            item.code ===
            "S09_ADDITIONAL_AFTER_EDUCATION"
        )
      );
    }
  );

  // I12 - EMPTY MANDATORY SECTION

  test(
    "I12 - Empty mandatory summary enforces cap",
    () => {
      const values = base.filter(
        (_, index) => index !== 5
      );

      const result = runScoring(
        synthetic(values)
      );

      assert.equal(
        result.structure?.status,
        "fail"
      );

      assert.ok(
        result.total <= 79
      );

      assert.ok(
        result.structure?.violations.some(
          (item) =>
            item.code ===
            "S01_SUMMARY_CONTENT"
        )
      );
    }
  );

  // I13 - FRESHER TITLE OPTIONAL

  test(
    "I13 - Fresher without job title passes structure",
    () => {
      const values = base.filter(
        (_, index) => index !== 1
      );

      const result = runScoring(
        synthetic(values, "fresher")
      );

      assert.equal(
        result.structure?.status,
        "pass"
      );
    }
  );

  // I14 - EXPERIENCED TITLE REQUIRED

  test(
    "I14 - Experienced candidate without title fails",
    () => {
      const values = base.filter(
        (_, index) => index !== 1
      );

      const result = runScoring(
        synthetic(values)
      );

      assert.equal(
        result.structure?.status,
        "fail"
      );

      assert.ok(
        result.total <= 79
      );
    }
  );

  // I15 - UNRELIABLE EXTRACTION

  test(
    "I15 - Unreliable extraction blocks scoring",
    () => {
      assert.throws(
        () => runScoring(overlapping),
        {
          code: "UNRELIABLE_EXTRACTION",
        }
      );
    }
  );

  // I16 - UNREADABLE PDF

  test(
    "I16 - Unreadable PDF blocks scoring",
    () => {
      assert.throws(
        () => runScoring(unreadable),
        {
          code: "UNREADABLE_DOCUMENT",
        }
      );
    }
  );

  // I17 - UNVERIFIED DOCX

  test(
    "I17 - Unverified DOCX blocks scoring",
    () => {
      assert.throws(
        () => runScoring(docx),
        {
          code: "UNRELIABLE_EXTRACTION",
        }
      );
    }
  );

  // I18 - INCONSISTENT LAYOUT METADATA

  test(
    "I18 - Inconsistent layout blocks scoring",
    () => {
      const input: ScoreInput = {
        ...standard,

        parsed: {
          ...standard.parsed,
          columnCount: 2,
        },
      };

      assert.throws(
        () => runScoring(input),
        {
          code: "UNRELIABLE_EXTRACTION",
        }
      );
    }
  );

  // I19 - SCORE CAP SAFEGUARD

  test(
    "I19 - Score cap never increases a lower score",
    () => {
      assert.equal(
        applyScoreCaps(
          70,
          [
            {
              max: 79,
              reason: "Structure cap",
            },
          ]
        ),
        70
      );
    }
  );

  // I20 - DETERMINISTIC REPEATABILITY

  test(
    "I20 - Scoring remains deterministic",
    () => {
      assert.deepEqual(
        runScoring(standard),
        standardResult
      );
    }
  );

  // SCORE VERIFICATION TABLE

  console.log(
    "\nSCORE VERIFICATION"
  );

  console.table([
    {
      fixture: "T01",

      structure:
        standardResult.structure?.status,

      rawScore:
        standardResult.rawTotal,

      finalScore:
        standardResult.total,

      coverage:
        standardResult.quality?.coverage,

      status:
        standardResult.quality?.status,
    },

    {
      fixture: "T10",

      structure:
        separateResult.structure?.status,

      rawScore:
        separateResult.rawTotal,

      finalScore:
        separateResult.total,

      coverage:
        separateResult.quality?.coverage,

      status:
        separateResult.quality?.status,
    },

    {
      fixture: "T04",

      structure:
        twoColumnResult.structure?.status,

      rawScore:
        twoColumnResult.rawTotal,

      finalScore:
        twoColumnResult.total,

      coverage:
        twoColumnResult.quality?.coverage,

      status:
        twoColumnResult.quality?.status,
    },

    {
      fixture: "T11",

      structure:
        mixedResult.structure?.status,

      rawScore:
        mixedResult.rawTotal,

      finalScore:
        mixedResult.total,

      coverage:
        mixedResult.quality?.coverage,

      status:
        mixedResult.quality?.status,
    },
  ]);

  console.log(
    "\n========================================"
  );

  console.log(
    "FINAL STRUCTURE INTEGRATION TEST SUMMARY"
  );

  console.log("Total: 20");
  console.log(`Passed: ${passed}`);
  console.log("Failed: 0");
  console.log("Pass rate: 100.00%");

  console.log(
    "========================================"
  );
}

main().catch((error) => {
  console.error(
    "Structure integration test failed:",
    error
  );

  process.exitCode = 1;
});