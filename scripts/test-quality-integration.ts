import assert from "node:assert/strict";

import {
  readFile,
} from "node:fs/promises";

import path from "node:path";

import {
  extractResumeText,
} from "../src/lib/parsers";

import {
  runScoring,
  prepareScoringInput,
} from "../src/lib/scoring";

import {
  runQualityScoring,
} from "../src/lib/quality";

import {
  validateResumeStructure,
} from "../src/lib/structure";

import type {
  ScoreInput,
} from "../src/lib/scoring/types";

let passed = 0;
let failed = 0;

function test(
  name: string,
  callback: () => void
): void {
  try {
    callback();

    passed++;

    console.log(
      `PASS - ${name}`
    );
  } catch (error) {
    failed++;

    console.error(
      `FAIL - ${name}`
    );

    console.error(error);
  }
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

  const buffer =
    await readFile(filePath);

  const parsed =
    await extractResumeText(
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

function withLines(
  input: ScoreInput,
  lines: string[]
): ScoreInput {
  return {
    ...input,

    parsed: {
      ...input.parsed,

      text: lines.join("\n"),

      lines: lines.map(
        (text, index) => ({
          text,
          page: 1,
          lineNumber: index + 1,
          x: null,
          y: null,
          width: null,
          height: null,
          items: [],
          source: "raw-text" as const,
        })
      ),
    },
  };
}

async function main() {
  console.log(
    "\nPOSTING GLOBAL - QUALITY INTEGRATION TESTS\n"
  );

  const standard =
    await loadInput(
      "single-column/T01_standard.pdf"
    );

  const separate =
    await loadInput(
      "single-column/T10_wrong_contact.pdf"
    );

  const multi =
    await loadInput(
      "multi-column/T04_two_columns.pdf"
    );

  const mixed =
    await loadInput(
      "mixed-layout/T11_mixed_pages.pdf"
    );

  const overlap =
    await loadInput(
      "invalid/T12_overlapping_text.pdf"
    );

  const image =
    await loadInput(
      "invalid/T13_image_only.pdf"
    );

  const docx =
    await loadInput(
      "docx/T14_standard.docx"
    );

  const baseline =
    runScoring(standard);

  // QUALITY CONTRACT

  test(
    "I01 - Quality report exists",
    () => {
      assert.ok(
        baseline.quality
      );
    }
  );

  test(
    "I02 - Seven quality modules",
    () => {
      assert.equal(
        baseline.modules.length,
        7
      );
    }
  );

  test(
    "I03 - Configured maximum is 100",
    () => {
      assert.equal(
        baseline.quality
          ?.configuredMax,
        100
      );
    }
  );

  test(
    "I04 - Module weights total 100",
    () => {
      assert.equal(
        baseline.modules.reduce(
          (sum, module) =>
            sum + module.max,
          0
        ),
        100
      );
    }
  );

  test(
    "I05 - Compatibility score equals quality score",
    () => {
      assert.equal(
        baseline.total,
        baseline.quality?.finalScore
      );
    }
  );

  test(
    "I06 - Quality score within boundaries",
    () => {
      assert.ok(
        baseline.total >= 0 &&
        baseline.total <= 100
      );
    }
  );

  test(
    "I07 - Final score cannot exceed raw score",
    () => {
      assert.ok(
        baseline.total <=
          baseline.rawTotal
      );
    }
  );

  // INDEPENDENT RELEVANCE

  test(
    "I08 - No job description means no relevance score",
    () => {
      assert.equal(
        baseline.relevance?.status,
        "not-requested"
      );

      assert.equal(
        baseline.relevance?.score,
        null
      );
    }
  );

  const relevant = runScoring({
    ...standard,

    jobAd:
      "Python SQL Excel Power BI data analysis reporting dashboards.",
  });

  const unrelated = runScoring({
    ...standard,

    jobAd:
      "Java React Node.js MongoDB Kubernetes Docker AWS.",
  });

  test(
    "I09 - Relevant JD does not change quality",
    () => {
      assert.deepEqual(
        relevant.quality,
        baseline.quality
      );
    }
  );

  test(
    "I10 - Unrelated JD does not change quality",
    () => {
      assert.deepEqual(
        unrelated.quality,
        baseline.quality
      );
    }
  );

  test(
    "I11 - Target role does not change quality",
    () => {
      const result =
        runScoring({
          ...standard,

          role:
            "data-analyst",
        });

      assert.deepEqual(
        result.quality,
        baseline.quality
      );
    }
  );

  test(
    "I12 - Keyword module excluded from primary score",
    () => {
      assert.ok(
        relevant.modules.every(
          (module) =>
            module.id !==
            "keywords"
        )
      );
    }
  );

  test(
    "I13 - Insufficient JD returns no relevance score",
    () => {
      const result =
        runScoring({
          ...standard,

          jobAd:
            "Example fictional occupation.",
        });

      assert.equal(
        result.relevance?.status,
        "insufficient-data"
      );

      assert.equal(
        result.relevance?.score,
        null
      );
    }
  );

  test(
    "I14 - Relevance cannot add quality caps",
    () => {
      assert.deepEqual(
        unrelated.caps,
        baseline.caps
      );
    }
  );

  // STRUCTURE SAFEGUARDS

  test(
    "I15 - Standard structure passes",
    () => {
      assert.equal(
        baseline.structure?.status,
        "pass"
      );
    }
  );

  test(
    "I16 - Separate contact format has equal score",
    () => {
      assert.equal(
        runScoring(separate).total,
        baseline.total
      );
    }
  );

  test(
    "I17 - Multi-column score capped at 79",
    () => {
      const result =
        runScoring(multi);

      assert.equal(
        result.structure
          ?.maximumScore,
        79
      );

      assert.ok(
        result.total <= 79
      );
    }
  );

  test(
    "I18 - Mixed-column score capped at 79",
    () => {
      const result =
        runScoring(mixed);

      assert.equal(
        result.structure
          ?.maximumScore,
        79
      );

      assert.ok(
        result.total <= 79
      );

      assert.ok(
        result.total <=
          result.rawTotal
      );
    }
  );

  test(
    "I19 - Mixed layout retains mandatory cap metadata",
    () => {
      const result =
        runScoring(mixed);

      assert.ok(
        result.quality?.caps.some(
          (cap) =>
            cap.code ===
            "NON_SINGLE_COLUMN"
        )
      );
    }
  );

  // ASSESSMENT COVERAGE

  test(
    "I20 - Unknown criteria tracked separately",
    () => {
      const quality =
        baseline.quality!;

      assert.equal(
        quality.assessedMax +
          quality.unassessedMax,
        100
      );

      assert.ok(
        quality.earnedPoints <=
          quality.assessedMax
      );
    }
  );

  test(
    "I21 - Provisional score uses assessed denominator",
    () => {
      const quality =
        baseline.quality!;

      assert.equal(
        quality.rawScore,

        Math.round(
          Math.round(
            (
              quality.earnedPoints /
              quality.assessedMax
            ) * 10000
          ) / 100
        )
      );
    }
  );

  test(
    "I22 - Unassessed criteria require provisional status",
    () => {
      const quality =
        baseline.quality!;

      assert.equal(
        quality.status,

        quality.unassessedMax > 0
          ? "provisional"
          : "scored"
      );
    }
  );

  test(
    "I23 - Public metadata preserves coverage",
    () => {
      assert.equal(
        baseline.qualityPreview
          ?.coverage,

        baseline.quality
          ?.coverage
      );
    }
  );

  // CONTENT AND CAP RULES

  const baseLines = [
    "ASHA TEST",
    "Data Analyst",
    "Calicut, Kerala",
    "+91 98765 43210 | asha.test@example.com",
    "Professional Summary",
    "Data analyst with experience in business reporting and data preparation. Skilled in SQL, Python and Excel, with a focus on developing dashboards and improving the clarity of business performance reports for management teams.",
    "Technical Skills",
    "Python, SQL, Excel, Power BI, Data Visualization, Data Cleaning",
    "Professional Experience",
    "Data Analyst, Example Company",
    "January 2023 - December 2025",
    "Developed dashboards using Python and SQL.",
    "Automated reporting processes and improved efficiency.",
    "Prepared analytical reports using Excel.",
    "Improved reporting quality through automated validation.",
    "Education",
    "Bachelor of Technology, Example University, 2022",
  ];

  const withoutNumbers =
    runScoring(
      withLines(
        standard,
        baseLines
      )
    );

  test(
    "I24 - Missing numbers do not trigger mandatory cap",
    () => {
      assert.equal(
        withoutNumbers.structure
          ?.status,
        "pass"
      );

      assert.equal(
        withoutNumbers.quality
          ?.caps.length,
        0
      );
    }
  );

  test(
    "I25 - Strong non-quantified resume can exceed 79",
    () => {
      assert.ok(
        withoutNumbers.total > 79
      );
    }
  );

  test(
    "I26 - Wrong contact order triggers mandatory cap",
    () => {
      const lines =
        [...baseLines];

      lines[3] =
        "asha.test@example.com | +91 98765 43210";

      const result =
        runScoring(
          withLines(
            standard,
            lines
          )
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

  // PARSER SAFEGUARDS

  test(
    "I27 - Overlapping text rejected",
    () => {
      assert.throws(
        () => runScoring(overlap),

        {
          code:
            "UNRELIABLE_EXTRACTION",
        }
      );
    }
  );

  test(
    "I28 - Image-only document rejected",
    () => {
      assert.throws(
        () => runScoring(image),

        {
          code:
            "UNREADABLE_DOCUMENT",
        }
      );
    }
  );

  test(
    "I29 - Unverified DOCX rejected",
    () => {
      assert.throws(
        () => runScoring(docx),

        {
          code:
            "UNRELIABLE_EXTRACTION",
        }
      );
    }
  );

  test(
    "I30 - Uncertain structure has no quality score",
    () => {
      const prepared =
        prepareScoringInput(
          standard
        ).prepared;

      const structure =
        validateResumeStructure({
          prepared,

          level:
            standard.level,

          applyingTo:
            standard.applyingTo,
        });

      const result =
        runQualityScoring({
          prepared,

          level:
            standard.level,

          applyingTo:
            standard.applyingTo,

          structure: {
            ...structure,

            status:
              "uncertain",

            maximumScore:
              null,

            eligibleForHigherScore:
              false,
          },
        });

      assert.equal(
        result.status,
        "unscorable"
      );

      assert.equal(
        result.finalScore,
        null
      );
    }
  );

  // DETERMINISM

  test(
    "I31 - Complete report deterministic",
    () => {
      assert.deepEqual(
        runScoring(standard),
        baseline
      );
    }
  );

  test(
    "I32 - Quality report JSON serializable",
    () => {
      assert.deepEqual(
        JSON.parse(
          JSON.stringify(
            baseline.quality
          )
        ),

        baseline.quality
      );
    }
  );

  // DISPLAY SCORE COMPARISON

  console.log(
    "\nQUALITY SCORE COMPARISON\n"
  );

  const examples = [
    {
      name: "T01 Standard",
      result: baseline,
    },
    {
      name: "T10 Separate contact",
      result: runScoring(separate),
    },
    {
      name: "T04 Two columns",
      result: runScoring(multi),
    },
    {
      name: "T11 Mixed pages",
      result: runScoring(mixed),
    },
    {
      name: "Without numbers",
      result: withoutNumbers,
    },
    {
      name: "Relevant JD",
      result: relevant,
    },
    {
      name: "Unrelated JD",
      result: unrelated,
    },
  ];

  console.table(
    examples.map(
      ({ name, result }) => ({
        Resume: name,

        Raw: result.rawTotal,

        Final: result.total,

        Coverage:
          result.quality?.coverage,

        Status:
          result.quality?.status,

        Structure:
          result.structure?.status,

        Relevance:
          result.relevance?.score ??
          "N/A",
      })
    )
  );

  const total =
    passed + failed;

  console.log(
    "\n========================================"
  );

  console.log(
    "FINAL QUALITY INTEGRATION TEST SUMMARY"
  );

  console.log(
    `Total: ${total}`
  );

  console.log(
    `Passed: ${passed}`
  );

  console.log(
    `Failed: ${failed}`
  );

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
}

main().catch((error) => {
  console.error(
    "Quality integration test failed:",
    error
  );

  process.exitCode = 1;
});