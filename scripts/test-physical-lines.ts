import { readFile } from "node:fs/promises";
import path from "node:path";

import { extractResumeText } from "../src/lib/parsers";

import {
  verifyPhysicalLines,
} from "../src/lib/parsers/physical-lines";

type PhysicalLineTest = {
  id: string;
  file: string;
  expectedPassed: boolean | null;
  expectedPages?: number;
  expectedWarning?: string;
};

const TESTS: PhysicalLineTest[] = [
  {
    id: "T01",
    file: "single-column/T01_standard.pdf",
    expectedPassed: true,
    expectedPages: 1,
  },
  {
    id: "T02",
    file: "single-column/T02_right_aligned_dates.pdf",
    expectedPassed: true,
    expectedPages: 1,
  },
  {
    id: "T03",
    file: "single-column/T03_centered_header.pdf",
    expectedPassed: true,
    expectedPages: 1,
  },
  {
    id: "T04",
    file: "multi-column/T04_two_columns.pdf",
    expectedPassed: true,
    expectedPages: 1,
  },
  {
    id: "T05",
    file: "multi-column/T05_narrow_sidebar.pdf",
    expectedPassed: true,
    expectedPages: 1,
  },
  {
    id: "T06",
    file: "multi-column/T06_three_columns.pdf",
    expectedPassed: true,
    expectedPages: 1,
  },
  {
    id: "T07",
    file: "mixed-layout/T07_mixed_header.pdf",
    expectedPassed: true,
    expectedPages: 1,
  },
  {
    id: "T08",
    file: "multi-column/T08_staggered_columns.pdf",
    expectedPassed: true,
    expectedPages: 1,
  },
  {
    id: "T09",
    file: "single-column/T09_table_layout.pdf",
    expectedPassed: true,
    expectedPages: 1,
  },
  {
    id: "T10",
    file: "single-column/T10_wrong_contact.pdf",
    expectedPassed: true,
    expectedPages: 1,
  },
  {
    id: "T11",
    file: "mixed-layout/T11_mixed_pages.pdf",
    expectedPassed: true,
    expectedPages: 2,
  },
  {
    id: "T12",
    file: "invalid/T12_overlapping_text.pdf",
    expectedPassed: false,
    expectedPages: 1,
    expectedWarning: "OVERLAPPING_TEXT",
  },
  {
    id: "T13",
    file: "invalid/T13_image_only.pdf",
    expectedPassed: false,
    expectedPages: 1,
    expectedWarning: "PHYSICAL_ITEMS_MISSING",
  },
  {
    id: "T14",
    file: "docx/T14_standard.docx",
    expectedPassed: null,
  },
  {
    id: "T15",
    file: "docx/T15_two_columns.docx",
    expectedPassed: null,
  },
];

type Assertion = {
  name: string;
  passed: boolean;
  expected: unknown;
  actual: unknown;
};

type TestResult = {
  id: string;
  status: "PASS" | "FAIL" | "ERROR" | "SKIP";
  passed: number;
  failed: number;
};

async function runTest(
  test: PhysicalLineTest
): Promise<TestResult> {
  console.log("\n" + "=".repeat(70));
  console.log(`${test.id} - ${test.file}`);
  console.log("=".repeat(70));

  const filePath = path.join(
    process.cwd(),
    "tests",
    "fixtures",
    "resumes",
    test.file
  );

  const buffer = await readFile(filePath);

  const parsed = await extractResumeText(
    buffer,
    path.basename(filePath)
  );

  const assertions: Assertion[] = [];

  function assert(
    name: string,
    actual: unknown,
    expected: unknown
  ): void {
    const passed =
      JSON.stringify(actual) ===
      JSON.stringify(expected);

    assertions.push({
      name,
      passed,
      expected,
      actual,
    });

    console.log(
      `${passed ? "PASS" : "FAIL"} - ${name}`
    );

    if (!passed) {
      console.log("  Expected:", expected);
      console.log("  Actual:", actual);
    }
  }

  console.log("\nPARSER INFORMATION");

  console.log({
    kind: parsed.kind,
    pages: parsed.pages,
    layout: parsed.layoutKind,
    columns: parsed.columnCount,
    parsingStatus: parsed.reliability.status,
    productionPhysicalLinesVerified:
      parsed.reliability.physicalLinesVerified,
    productionReadingOrderReliable:
      parsed.reliability.readingOrderReliable,
  });

  // DOCX physical verification requires
  // a rendered document representation.

  if (test.expectedPassed === null) {
    assert(
      "Document type",
      parsed.kind,
      "docx"
    );

    assert(
      "DOCX physical verification remains disabled",
      parsed.reliability.physicalLinesVerified,
      false
    );

    const passed = assertions.filter(
      (assertion) => assertion.passed
    ).length;

    const failed = assertions.filter(
      (assertion) => !assertion.passed
    ).length;

    console.log(
      "\nPDF coordinate verification is not applicable to DOCX."
    );

    return {
      id: test.id,
      status: failed > 0 ? "FAIL" : "SKIP",
      passed,
      failed,
    };
  }

  // Run the independent physical
  // line verification module.

  const verification = verifyPhysicalLines(
    parsed.pageData
  );

  console.log("\nPHYSICAL VERIFICATION RESULT");

  console.log({
    passed: verification.passed,
    pagesChecked: verification.pagesChecked,
    linesChecked: verification.linesChecked,
    itemsChecked: verification.itemsChecked,
    warningCount: verification.warnings.length,
  });

  // 1. Verify document type.

  assert(
    "Document type",
    parsed.kind,
    "pdf"
  );

  // 2. Verify expected result.

  assert(
    "Physical coordinate verification",
    verification.passed,
    test.expectedPassed
  );

  // 3. Verify page coverage.

  if (test.expectedPages !== undefined) {
    assert(
      "Pages checked",
      verification.pagesChecked,
      test.expectedPages
    );
  }

  // 4. Verify activated production reliability.
  //
  // Valid PDF fixtures are expected to pass.
  // Invalid PDF fixtures must remain blocked.
  //
  // These expectations apply to the current
  // fixtures, not every possible PDF document.

  assert(
    "Production physical verification matches expected result",
    parsed.reliability.physicalLinesVerified,
    test.expectedPassed
  );

  assert(
    "Production reading order matches expected result",
    parsed.reliability.readingOrderReliable,
    test.expectedPassed
  );

  // 5. Verify successful documents.

  if (test.expectedPassed === true) {
    assert(
      "No verification warnings",
      verification.warnings.length,
      0
    );

    const expectedLineCount =
      parsed.pageData.reduce(
        (total, page) =>
          total + (page.physicalLines?.length ?? 0),
        0
      );

    const expectedItemCount =
      parsed.pageData.reduce(
        (total, page) =>
          total + (page.items?.length ?? 0),
        0
      );

    assert(
      "Complete physical line coverage",
      verification.linesChecked,
      expectedLineCount
    );

    assert(
      "Complete original item coverage",
      verification.itemsChecked,
      expectedItemCount
    );

    assert(
      "Physical lines available",
      verification.linesChecked > 0,
      true
    );

    assert(
      "Original text items available",
      verification.itemsChecked > 0,
      true
    );
  }

  // 6. Verify expected failure warnings.

  if (test.expectedWarning) {
    const warningFound =
      verification.warnings.some(
        (warning) =>
          warning.code === test.expectedWarning
      );

    assert(
      `Expected warning: ${test.expectedWarning}`,
      warningFound,
      true
    );
  }

  // 7. Print verification warnings.

  console.log("\nVERIFICATION WARNINGS");

  if (verification.warnings.length === 0) {
    console.log("None");
  } else {
    console.table(
      verification.warnings.map(
        (warning) => ({
          code: warning.code,
          message: warning.message,
        })
      )
    );
  }

  // 8. Print page-level diagnostics.

  console.log("\nPAGE DIAGNOSTICS");

  console.table(
    parsed.pageData.map((page) => ({
      page: page.pageNumber,
      width: page.width,
      height: page.height,
      layout: page.pageLayout?.kind,
      physicalLines:
        page.physicalLines?.length ?? 0,
      logicalLines: page.lines.length,
      originalItems: page.items?.length ?? 0,
    }))
  );

  const passed = assertions.filter(
    (assertion) => assertion.passed
  ).length;

  const failed = assertions.filter(
    (assertion) => !assertion.passed
  ).length;

  const status =
    failed === 0 ? "PASS" : "FAIL";

  console.log("\nTEST RESULT");

  console.log({
    passed,
    failed,
    status,
  });

  return {
    id: test.id,
    status,
    passed,
    failed,
  };
}

async function main(): Promise<void> {
  console.log(
    "POSTING GLOBAL - PHYSICAL LINE VERIFICATION TEST SUITE"
  );

  console.log("Total fixtures:", TESTS.length);

  const results: TestResult[] = [];

  for (const test of TESTS) {
    try {
      const result = await runTest(test);

      results.push(result);
    } catch (error) {
      console.error(
        `${test.id} - EXECUTION ERROR`,
        error
      );

      results.push({
        id: test.id,
        status: "ERROR",
        passed: 0,
        failed: 0,
      });
    }
  }

  const passed = results.filter(
    (result) => result.status === "PASS"
  ).length;

  const failed = results.filter(
    (result) => result.status === "FAIL"
  ).length;

  const errors = results.filter(
    (result) => result.status === "ERROR"
  ).length;

  const skipped = results.filter(
    (result) => result.status === "SKIP"
  ).length;

  const totalAssertions = results.reduce(
    (total, result) =>
      total + result.passed + result.failed,
    0
  );

  const passedAssertions = results.reduce(
    (total, result) =>
      total + result.passed,
    0
  );

  const applicableFixtures =
    TESTS.length - skipped;

  const passRate =
    applicableFixtures > 0
      ? (passed / applicableFixtures) * 100
      : 0;

  console.log("\n" + "=".repeat(70));
  console.log("FINAL PHYSICAL LINE TEST SUMMARY");
  console.log("=".repeat(70));

  console.table(results);

  console.log("Total fixtures:", TESTS.length);
  console.log("Applicable fixtures:", applicableFixtures);
  console.log("Passed fixtures:", passed);
  console.log("Failed fixtures:", failed);
  console.log("Execution errors:", errors);
  console.log("Skipped fixtures:", skipped);
  console.log("Total assertions:", totalAssertions);
  console.log("Passed assertions:", passedAssertions);

  console.log(
    "Applicable fixture pass rate:",
    `${passRate.toFixed(2)}%`
  );

  if (failed > 0 || errors > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});