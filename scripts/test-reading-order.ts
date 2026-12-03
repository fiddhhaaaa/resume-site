
import { readFile } from "node:fs/promises";
import path from "node:path";

import { extractResumeText } from "../src/lib/parsers";

type ReadingOrderTest = {
  id: string;
  file: string;
  expectedLayout: string;
  expectedColumns: number;
  expectedLogicalLines: number;
  expectedPhysicalLines: number;
  expectedMethod: string;
  expectedSequence?: string[];
  expectedColumnLengths?: number[];
};

const TESTS: ReadingOrderTest[] = [
  {
    id: "T01",
    file: "single-column/T01_standard.pdf",
    expectedLayout: "single-column",
    expectedColumns: 1,
    expectedLogicalLines: 25,
    expectedPhysicalLines: 25,
    expectedMethod: "physical-lines",
    expectedSequence: [
      "ASHA TEST",
      "Data Analyst",
      "Calicut, Kerala",
      "+91 98765 43210 | asha.test@example.com",
      "PROFESSIONAL SUMMARY",
      "TECHNICAL SKILLS",
      "PROFESSIONAL EXPERIENCE",
      "EDUCATION",
    ],
  },
  {
    id: "T02",
    file: "single-column/T02_right_aligned_dates.pdf",
    expectedLayout: "single-column",
    expectedColumns: 1,
    expectedLogicalLines: 24,
    expectedPhysicalLines: 24,
    expectedMethod: "physical-lines",
  },
  {
    id: "T03",
    file: "single-column/T03_centered_header.pdf",
    expectedLayout: "single-column",
    expectedColumns: 1,
    expectedLogicalLines: 25,
    expectedPhysicalLines: 25,
    expectedMethod: "physical-lines",
  },
  {
    id: "T04",
    file: "multi-column/T04_two_columns.pdf",
    expectedLayout: "multi-column",
    expectedColumns: 2,
    expectedLogicalLines: 34,
    expectedPhysicalLines: 17,
    expectedMethod: "column-aware",
    expectedColumnLengths: [17, 17],
  },
  {
    id: "T05",
    file: "multi-column/T05_narrow_sidebar.pdf",
    expectedLayout: "multi-column",
    expectedColumns: 2,
    expectedLogicalLines: 31,
    expectedPhysicalLines: 16,
    expectedMethod: "column-aware",
    expectedColumnLengths: [15, 16],
  },
  {
    id: "T06",
    file: "multi-column/T06_three_columns.pdf",
    expectedLayout: "multi-column",
    expectedColumns: 3,
    expectedLogicalLines: 36,
    expectedPhysicalLines: 12,
    expectedMethod: "column-aware",
    expectedColumnLengths: [12, 12, 12],
  },
  {
    id: "T07",
    file: "mixed-layout/T07_mixed_header.pdf",
    expectedLayout: "mixed",
    expectedColumns: 2,
    expectedLogicalLines: 29,
    expectedPhysicalLines: 17,
    expectedMethod: "column-aware",
    expectedSequence: [
      "ASHA TEST",
      "Data Analyst",
      "Calicut, Kerala",
      "PROFESSIONAL SUMMARY",
      "TECHNICAL SKILLS",
      "PROFESSIONAL EXPERIENCE",
      "EDUCATION",
    ],
  },
  {
    id: "T08",
    file: "multi-column/T08_staggered_columns.pdf",
    expectedLayout: "multi-column",
    expectedColumns: 2,
    expectedLogicalLines: 29,
    expectedPhysicalLines: 25,
    expectedMethod: "column-aware",
    expectedColumnLengths: [17, 12],
    expectedSequence: [
      "ASHA TEST",
      "Data Analyst",
      "Calicut, Kerala",
      "+91 98765 43210",
      "asha.test@example.com",
      "PROFESSIONAL SUMMARY",
      "Experienced data analytics professional",
      "Skilled in business intelligence",
      "Focused on actionable business insights",
      "TECHNICAL SKILLS",
      "Python SQL and Microsoft Excel",
      "Power BI and data visualization",
      "Statistical analysis and reporting",
      "CERTIFICATIONS",
      "Data Analytics Fundamentals",
      "LANGUAGES",
      "English and Malayalam",
      "PROFESSIONAL EXPERIENCE",
      "Data Analyst at Example Analytics",
      "January 2023 to December 2025",
      "Developed business performance dashboards",
      "Automated recurring monthly reports",
      "Analyzed customer behavior patterns",
      "Improved reporting efficiency significantly",
      "EDUCATION",
      "Bachelor of Technology in Data Science",
      "Example University academic program",
      "Graduated during the year 2022",
      "Completed practical analytics projects",
    ],
  },
  {
    id: "T10",
    file: "single-column/T10_wrong_contact.pdf",
    expectedLayout: "single-column",
    expectedColumns: 1,
    expectedLogicalLines: 26,
    expectedPhysicalLines: 26,
    expectedMethod: "physical-lines",
    expectedSequence: [
      "ASHA TEST",
      "Data Analyst",
      "Calicut, Kerala",
      "+91 98765 43210",
      "asha.test@example.com",
      "PROFESSIONAL SUMMARY",
    ],
  },
];

type Assertion = {
  name: string;
  passed: boolean;
  expected: unknown;
  actual: unknown;
};

function normalize(text: string): string {
  return text
    .replace(/\u00A0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Verify that expected text appears in order.
// Additional lines between expected entries
// are allowed.

function checkSequence(
  actual: string[],
  expected: string[]
): boolean {
  let position = 0;

  for (const expectedLine of expected) {
    const index = actual.findIndex(
      (line, index) =>
        index >= position &&
        normalize(line) === normalize(expectedLine)
    );

    if (index === -1) {
      return false;
    }

    position = index + 1;
  }

  return true;
}

async function runTest(
  test: ReadingOrderTest
): Promise<{
  id: string;
  status: string;
  passed: number;
  failed: number;
}> {
  console.log("\n" + "=".repeat(65));
  console.log(`${test.id} - ${test.file}`);
  console.log("=".repeat(65));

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

  const page = parsed.pageData[0];

  if (!page) {
    throw new Error("No parsed page available.");
  }

  const logicalLines = page.lines;

  const physicalLines =
    page.physicalLines ?? [];

  // 1. Validate layout classification.

  assert(
    "Layout classification",
    page.pageLayout?.kind,
    test.expectedLayout
  );

  assert(
    "Column count",
    page.pageLayout?.columnCount,
    test.expectedColumns
  );

  // 2. Validate reconstruction method.

  assert(
    "Reading order method",
    page.pageLayout?.readingOrderMethod,
    test.expectedMethod
  );

  // 3. Validate line counts.

  assert(
    "Logical line count",
    logicalLines.length,
    test.expectedLogicalLines
  );

  assert(
    "Physical line count",
    physicalLines.length,
    test.expectedPhysicalLines
  );

  // 4. Validate logical reading order indices.

  const validReadingOrderIndices =
    logicalLines.every(
      (line, index) =>
        line.readingOrderIndex === index
    );

  assert(
    "Sequential reading order indices",
    validReadingOrderIndices,
    true
  );

  // 5. Validate column grouping.

  if (test.expectedColumnLengths) {
    const actualColumnLengths =
      Array.from(
        { length: test.expectedColumns },
        (_, columnIndex) =>
          logicalLines.filter(
            (line) =>
              line.columnIndex === columnIndex
          ).length
      );

    assert(
      "Column line distribution",
      actualColumnLengths,
      test.expectedColumnLengths
    );

    const columnIndices =
      logicalLines.map(
        (line) => line.columnIndex
      );

    const expectedColumnIndices =
      test.expectedColumnLengths.flatMap(
        (length, columnIndex) =>
          Array.from(
            { length },
            () => columnIndex
          )
      );

    assert(
      "Complete column reading sequence",
      columnIndices,
      expectedColumnIndices
    );
  }

  // 6. Validate text sequence.

  if (test.expectedSequence) {
    const actualText =
      logicalLines.map(
        (line) => normalize(line.text)
      );

    assert(
      "Expected text reading sequence",
      checkSequence(
        actualText,
        test.expectedSequence
      ),
      true
    );

    // When the complete expected sequence
    // is available, require exact equality.

    if (
      test.expectedSequence.length ===
      test.expectedLogicalLines
    ) {
      assert(
        "Exact complete text sequence",
        actualText,
        test.expectedSequence.map(normalize)
      );
    }
  }

  // 7. Single-column logical lines should
  // preserve the physical text sequence.

  if (
    test.expectedMethod === "physical-lines"
  ) {
    assert(
      "Physical and logical text consistency",
      logicalLines.map(
        (line) => normalize(line.text)
      ),
      physicalLines.map(
        (line) => normalize(line.text)
      )
    );
  }

  // 8. Print complete reading order.

  console.log("\nCOMPLETE LOGICAL READING ORDER");

  logicalLines.forEach((line, index) => {
    console.log(
      `${index + 1}. ` +
      `[Column ${line.columnIndex ?? "unknown"}] ` +
      line.text
    );
  });

  const passed = assertions.filter(
    (assertion) => assertion.passed
  ).length;

  const failed = assertions.filter(
    (assertion) => !assertion.passed
  ).length;

  console.log("\nTEST RESULT");

  console.log({
    passed,
    failed,
    status: failed === 0 ? "PASS" : "FAIL",
  });

  return {
    id: test.id,
    status: failed === 0 ? "PASS" : "FAIL",
    passed,
    failed,
  };
}

async function main(): Promise<void> {
  console.log(
    "POSTING GLOBAL - READING ORDER TEST SUITE"
  );

  console.log(
    "Total fixtures:",
    TESTS.length
  );

  const results = [];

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

  console.log("\n" + "=".repeat(65));
  console.log("FINAL READING ORDER TEST SUMMARY");
  console.log("=".repeat(65));

  console.table(results);

  console.log("Total fixtures:", TESTS.length);
  console.log("Passed fixtures:", passed);
  console.log("Failed fixtures:", failed);
  console.log("Execution errors:", errors);

  console.log(
    "Total assertions:",
    totalAssertions
  );

  console.log(
    "Passed assertions:",
    passedAssertions
  );

  console.log(
    "Fixture pass rate:",
    `${((passed / TESTS.length) * 100).toFixed(2)}%`
  );

  if (failed > 0 || errors > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
