import { readFile } from "node:fs/promises";
import path from "node:path";

import { extractResumeText } from "../src/lib/parsers";
import type {
  ParsedLine,
  ParsedResume,
} from "../src/lib/parsers/types";

type Fixture = {
  id: string;
  file: string;
  expectedSharedLines: number;
  expectedColumns: number[];
  expectedWarning?: string;
};

const FIXTURE_ROOT = path.join(
  process.cwd(),
  "tests",
  "fixtures",
  "resumes"
);

const FIXTURES: Fixture[] = [
  {
    id: "T01",
    file: "single-column/T01_standard.pdf",
    expectedSharedLines: 0,
    expectedColumns: [1],
  },
  {
    id: "T03",
    file: "single-column/T03_centered_header.pdf",
    expectedSharedLines: 0,
    expectedColumns: [1],
  },
  {
    id: "T04",
    file: "multi-column/T04_two_columns.pdf",
    expectedSharedLines: 0,
    expectedColumns: [2],
  },
  {
    id: "T05",
    file: "multi-column/T05_narrow_sidebar.pdf",
    expectedSharedLines: 0,
    expectedColumns: [2],
  },
  {
    id: "T06",
    file: "multi-column/T06_three_columns.pdf",
    expectedSharedLines: 0,
    expectedColumns: [3],
  },
  {
    id: "T07",
    file: "mixed-layout/T07_mixed_header.pdf",
    expectedSharedLines: 5,
    expectedColumns: [2],
  },
  {
    id: "T08",
    file: "multi-column/T08_staggered_columns.pdf",
    expectedSharedLines: 0,
    expectedColumns: [2],
  },
  {
    id: "T11",
    file: "mixed-layout/T11_mixed_pages.pdf",
    expectedSharedLines: 0,
    expectedColumns: [1, 2],
  },
  {
    id: "T12",
    file: "invalid/T12_overlapping_text.pdf",
    expectedSharedLines: 0,
    expectedColumns: [1],
    expectedWarning: "OVERLAPPING_TEXT",
  },
];

const EXPECTED_T07_HEADER = [
  "ASHA TEST",
  "Data Analyst",
  "Calicut, Kerala",
  "+91 98765 43210 | asha.test@example.com",
  "Data analytics professional experienced in business reporting, data preparation and performance analysis.",
];

type Assertion = {
  name: string;
  passed: boolean;
};

function normalizeText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function sameArray<T>(first: T[], second: T[]): boolean {
  return JSON.stringify(first) === JSON.stringify(second);
}

function getSharedLines(
  parsed: ParsedResume
): ParsedLine[] {
  return parsed.lines.filter(
    (line) => line.isFullWidth === true
  );
}

function verifySharedPhysicalRows(
  parsed: ParsedResume
): boolean {
  const sharedLines = getSharedLines(parsed);

  return sharedLines.every((line) => {
    const page = parsed.pageData.find(
      (entry) => entry.pageNumber === line.page
    );

    if (!page?.physicalLines) {
      return false;
    }

    const physicalLine = page.physicalLines.find(
      (entry) =>
        entry.lineNumber === line.physicalLineNumber
    );

    if (!physicalLine) {
      return false;
    }

    if (
      normalizeText(physicalLine.text) !==
      normalizeText(line.text)
    ) {
      return false;
    }

    if (
      physicalLine.items.length !== line.items.length
    ) {
      return false;
    }

    return physicalLine.items.every(
      (item, index) => item === line.items[index]
    );
  });
}

function verifyItemPreservation(
  parsed: ParsedResume
): boolean {
  const originalItems = parsed.pageData.flatMap(
    (page) => page.items ?? []
  );

  const logicalItems = parsed.lines.flatMap(
    (line) => line.items
  );

  if (originalItems.length !== logicalItems.length) {
    return false;
  }

  const counts = new Map<object, number>();

  for (const item of originalItems) {
    counts.set(item, (counts.get(item) ?? 0) + 1);
  }

  for (const item of logicalItems) {
    const count = counts.get(item) ?? 0;

    if (count <= 0) {
      return false;
    }

    counts.set(item, count - 1);
  }

  return [...counts.values()].every(
    (count) => count === 0
  );
}

function verifyBodyColumnAssignments(
  parsed: ParsedResume
): boolean {
  return parsed.pageData.every((page) => {
    const columnCount = page.pageLayout?.columnCount;

    if (!columnCount) {
      return false;
    }

    return page.lines.every((line) => {
      if (line.isFullWidth === true) {
        return line.columnIndex === null;
      }

      return (
        typeof line.columnIndex === "number" &&
        Number.isInteger(line.columnIndex) &&
        line.columnIndex >= 0 &&
        line.columnIndex < columnCount
      );
    });
  });
}

async function testFixture(fixture: Fixture) {
  const filePath = path.join(
    FIXTURE_ROOT,
    fixture.file
  );

  const buffer = await readFile(filePath);

  const parsed = await extractResumeText(
    buffer,
    fixture.file
  );

  const assertions: Assertion[] = [];

  function check(name: string, passed: boolean) {
    assertions.push({ name, passed });

    console.log(
      `${passed ? "PASS" : "FAIL"} - ${name}`
    );
  }

  const sharedLines = getSharedLines(parsed);

  const actualColumns = parsed.pageData.map(
    (page) => page.pageLayout?.columnCount ?? null
  );

  check(
    "Expected page column counts",
    sameArray(
      actualColumns,
      fixture.expectedColumns
    )
  );

  check(
    "Expected shared header line count",
    sharedLines.length === fixture.expectedSharedLines
  );

  check(
    "Shared lines have no individual column assignment",
    sharedLines.every(
      (line) => line.columnIndex === null
    )
  );

  check(
    "Original shared physical rows preserved",
    verifySharedPhysicalRows(parsed)
  );

  check(
    "Original text items preserved",
    verifyItemPreservation(parsed)
  );

  check(
    "Valid body column assignments",
    verifyBodyColumnAssignments(parsed)
  );

  if (fixture.id === "T07") {
    const actualHeader = sharedLines.map(
      (line) => normalizeText(line.text)
    );

    check(
      "Exact shared header text",
      sameArray(
        actualHeader,
        EXPECTED_T07_HEADER
      )
    );

    check(
      "Shared header appears before both columns",
      parsed.lines
        .slice(0, 5)
        .every(
          (line) => line.isFullWidth === true
        ) &&
        parsed.lines
          .slice(5)
          .every(
            (line) => line.isFullWidth !== true
          )
    );

    check(
      "Shared header physical row references",
      sameArray(
        sharedLines.map(
          (line) => line.physicalLineNumber
        ),
        [1, 2, 3, 4, 5]
      )
    );

    const bodyLines = parsed.lines.slice(5);

    check(
      "Twelve lines preserved in each body column",
      bodyLines.filter(
        (line) => line.columnIndex === 0
      ).length === 12 &&
        bodyLines.filter(
          (line) => line.columnIndex === 1
        ).length === 12
    );

    check(
      "Left column precedes right column",
      bodyLines
        .slice(0, 12)
        .every(
          (line) => line.columnIndex === 0
        ) &&
        bodyLines
          .slice(12)
          .every(
            (line) => line.columnIndex === 1
          )
    );

    check(
      "No false ambiguity warning",
      !parsed.reliability.warnings.some(
        (warning) =>
          warning.code === "AMBIGUOUS_COLUMN_ROWS"
      )
    );
  }

  if (fixture.expectedWarning) {
    check(
      `Expected warning: ${fixture.expectedWarning}`,
      parsed.reliability.warnings.some(
        (warning) =>
          warning.code === fixture.expectedWarning
      )
    );
  }

  check(
    "Expected physical verification",
    parsed.reliability.physicalLinesVerified ===
      (fixture.id !== "T12")
  );

  check(
    "Expected reading order reliability",
    parsed.reliability.readingOrderReliable ===
      (fixture.id !== "T12")
  );

  console.log("\nSHARED HEADER DIAGNOSTICS");

  console.table(
    sharedLines.map((line) => ({
      page: line.page,
      physicalLine: line.physicalLineNumber,
      readingOrder: line.readingOrderIndex,
      column: line.columnIndex,
      isFullWidth: line.isFullWidth,
      text: line.text,
    }))
  );

  const passed = assertions.filter(
    (assertion) => assertion.passed
  ).length;

  const failed = assertions.length - passed;

  return {
    id: fixture.id,
    status: failed === 0 ? "PASS" : "FAIL",
    passed,
    failed,
  };
}

async function main() {
  console.log(
    "POSTING GLOBAL - SHARED HEADER TEST SUITE"
  );

  console.log(
    `Total fixtures: ${FIXTURES.length}`
  );

  const results: {
    id: string;
    status: string;
    passed: number;
    failed: number;
  }[] = [];

  let executionErrors = 0;

  for (const fixture of FIXTURES) {
    console.log("\n" + "=".repeat(70));

    console.log(
      `${fixture.id} - ${fixture.file}`
    );

    console.log("=".repeat(70));

    try {
      const result = await testFixture(fixture);

      results.push(result);

      console.log("\nTEST RESULT");
      console.log(result);
    } catch (error) {
      executionErrors++;

      console.error(error);

      results.push({
        id: fixture.id,
        status: "ERROR",
        passed: 0,
        failed: 0,
      });
    }
  }

  const passedFixtures = results.filter(
    (result) => result.status === "PASS"
  ).length;

  const failedFixtures = results.filter(
    (result) => result.status === "FAIL"
  ).length;

  const passedAssertions = results.reduce(
    (total, result) => total + result.passed,
    0
  );

  const failedAssertions = results.reduce(
    (total, result) => total + result.failed,
    0
  );

  console.log("\n" + "=".repeat(70));

  console.log(
    "FINAL SHARED HEADER TEST SUMMARY"
  );

  console.log("=".repeat(70));

  console.table(results);

  console.log(
    `Total fixtures: ${FIXTURES.length}`
  );

  console.log(
    `Passed fixtures: ${passedFixtures}`
  );

  console.log(
    `Failed fixtures: ${failedFixtures}`
  );

  console.log(
    `Execution errors: ${executionErrors}`
  );

  console.log(
    `Total assertions: ${
      passedAssertions + failedAssertions
    }`
  );

  console.log(
    `Passed assertions: ${passedAssertions}`
  );

  console.log(
    `Failed assertions: ${failedAssertions}`
  );

  console.log(
    `Fixture pass rate: ${(
      (passedFixtures / FIXTURES.length) *
      100
    ).toFixed(2)}%`
  );

  if (failedFixtures > 0 || executionErrors > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});