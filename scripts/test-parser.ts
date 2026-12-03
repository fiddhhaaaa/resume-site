
import { readFile } from "node:fs/promises";
import path from "node:path";

import { extractResumeText } from "../src/lib/parsers";
import { verifyPdfPhysicalLines } from "../src/lib/parsers/layout";
import type { ParsedResume } from "../src/lib/parsers/types";

// --------------------------------------------------
// Configuration
// --------------------------------------------------

const ROOT = process.cwd();

const FIXTURE_DIR = path.join(
  ROOT,
  "tests",
  "fixtures",
  "resumes"
);

const EXPECTED_RESULTS_FILE = path.join(
  ROOT,
  "tests",
  "expected-results",
  "parser-results.json"
);

// --------------------------------------------------
// Types
// --------------------------------------------------

type ExpectedResult = {
  id: string;
  file: string;
  expectedLayout?: string;
  expectedColumns?: number;
  expectedReadable?: boolean;
  expectedPages?: number;
  expectedWarning?: string;
  expectedReadingOrderReliable?: boolean;
  expectedPhysicalLinesVerified?: boolean;
  expectedStructure?: string;
  containsTable?: boolean;
};

type AssertionResult = {
  name: string;
  expected: unknown;
  actual: unknown;
  passed: boolean;
};

type TestStatus = "PASS" | "FAIL" | "ERROR";

type TestResult = {
  id: string;
  file: string;
  status: TestStatus;
  assertions: AssertionResult[];
  deferred: string[];
  error?: string;
};

// --------------------------------------------------
// Assertion helper
// --------------------------------------------------

function assertEqual(
  name: string,
  expected: unknown,
  actual: unknown
): AssertionResult {
  return {
    name,
    expected,
    actual,
    passed: expected === actual,
  };
}

// --------------------------------------------------
// Text item preservation
// --------------------------------------------------

function itemKey(item: {
  text: string;
  page: number;
  x: number | null;
  y: number | null;
  width: number | null;
  height: number | null;
}): string {
  return JSON.stringify([
    item.text,
    item.page,
    item.x,
    item.y,
    item.width,
    item.height,
  ]);
}

function checkItemPreservation(
  parsed: ParsedResume
): boolean {
  const original = parsed.pageData.flatMap(
    (page) => page.items ?? []
  );

  const reconstructed = parsed.lines.flatMap(
    (line) => line.items
  );

  if (original.length !== reconstructed.length) {
    return false;
  }

  const counts = new Map<string, number>();

  for (const item of original) {
    const key = itemKey(item);

    counts.set(
      key,
      (counts.get(key) ?? 0) + 1
    );
  }

  for (const item of reconstructed) {
    const key = itemKey(item);
    const count = counts.get(key) ?? 0;

    if (count === 0) {
      return false;
    }

    counts.set(key, count - 1);
  }

  return [...counts.values()].every(
    (count) => count === 0
  );
}

// --------------------------------------------------
// Parser diagnostics
// --------------------------------------------------

function printDiagnostics(
  parsed: ParsedResume
): void {
  console.log("\nPARSER DIAGNOSTICS");

  console.log(
    "Parser version:",
    parsed.parserVersion
  );

  console.log("File type:", parsed.kind);
  console.log("Pages:", parsed.pages);

  console.log(
    "Layout candidate:",
    parsed.layoutKind ?? "unknown"
  );

  console.log(
    "Column count candidate:",
    parsed.columnCount ?? "unknown"
  );

  console.log(
    "Column detection status:",
    parsed.detailedLayout.columns.status
  );

  console.log(
    "Parsing status:",
    parsed.reliability.status
  );

  console.log(
    "Characters:",
    parsed.reliability.characterCount
  );

  console.log(
    "Words:",
    parsed.reliability.wordCount
  );

  console.log(
    "Logical lines:",
    parsed.lines.length
  );

  console.log(
    "Physical lines:",
    parsed.physicalLines?.length ?? 0
  );

  console.log(
    "Reading order reliable:",
    parsed.reliability.readingOrderReliable
  );

  console.log(
    "Physical lines verified:",
    parsed.reliability.physicalLinesVerified
  );

  if (parsed.kind === "pdf") {
    console.log(
      "Physical line consistency candidate:",
      verifyPdfPhysicalLines(parsed.pageData)
    );

    console.log(
      "Text items preserved:",
      checkItemPreservation(parsed)
    );
  }

  console.log("\nPAGE LAYOUTS");

  for (const page of parsed.pageData) {
    console.log({
      page: page.pageNumber,
      layout: page.pageLayout?.kind,
      columns: page.pageLayout?.columnCount,
      confidence: page.pageLayout?.confidence,
      readingOrder:
        page.pageLayout?.readingOrderMethod,
    });
  }

  console.log("\nWARNINGS");

  if (parsed.reliability.warnings.length === 0) {
    console.log("None");
  } else {
    for (const warning of parsed.reliability.warnings) {
      console.log(
        `- ${warning.code}: ${warning.message}`
      );
    }
  }

  console.log("\nFIRST 10 LOGICAL LINES");

  for (const line of parsed.lines.slice(0, 10)) {
    console.log(
      `${line.lineNumber}. ${line.text}`
    );
  }

  if (parsed.kind === "pdf") {
    console.log("\nFIRST 10 PHYSICAL LINES");

    for (const line of (
      parsed.physicalLines ?? []
    ).slice(0, 10)) {
      console.log(
        `${line.lineNumber}. ${line.text}`
      );
    }
  }
}

// --------------------------------------------------
// Execute an individual test
// --------------------------------------------------

async function runTest(
  expected: ExpectedResult
): Promise<TestResult> {
  const assertions: AssertionResult[] = [];
  const deferred: string[] = [];

  console.log("\n" + "=".repeat(65));
  console.log(`${expected.id} - ${expected.file}`);
  console.log("=".repeat(65));

  try {
    const filePath = path.join(
      FIXTURE_DIR,
      expected.file
    );

    const buffer = await readFile(filePath);

    const parsed = await extractResumeText(
      buffer,
      path.basename(filePath)
    );

    printDiagnostics(parsed);

    // Layout candidate

    if (expected.expectedLayout !== undefined) {
      assertions.push(
        assertEqual(
          "Layout candidate",
          expected.expectedLayout,
          parsed.layoutKind
        )
      );
    }

    // Column count candidate

    if (expected.expectedColumns !== undefined) {
      assertions.push(
        assertEqual(
          "Column count candidate",
          expected.expectedColumns,
          parsed.columnCount
        )
      );
    }

    // Readable does not necessarily mean reliable.

    if (expected.expectedReadable !== undefined) {
      assertions.push(
        assertEqual(
          "Readable document",
          expected.expectedReadable,
          parsed.reliability.status !== "unreadable"
        )
      );
    }

    // Page count

    if (expected.expectedPages !== undefined) {
      assertions.push(
        assertEqual(
          "Page count",
          expected.expectedPages,
          parsed.pages
        )
      );
    }

    // Expected warning

    if (expected.expectedWarning !== undefined) {
      assertions.push(
        assertEqual(
          `Warning: ${expected.expectedWarning}`,
          true,
          parsed.reliability.warnings.some(
            (warning) =>
              warning.code === expected.expectedWarning
          )
        )
      );
    }

    // Reading order reliability

    if (
      expected.expectedReadingOrderReliable !== undefined
    ) {
      assertions.push(
        assertEqual(
          "Reading order reliable",
          expected.expectedReadingOrderReliable,
          parsed.reliability.readingOrderReliable
        )
      );
    }

    // Physical line verification

    if (
      expected.expectedPhysicalLinesVerified !== undefined
    ) {
      assertions.push(
        assertEqual(
          "Physical lines verified",
          expected.expectedPhysicalLinesVerified,
          parsed.reliability.physicalLinesVerified
        )
      );
    }

    // Text item preservation

    if (
      parsed.kind === "pdf" &&
      parsed.reliability.status !== "unreadable"
    ) {
      assertions.push(
        assertEqual(
          "Text item preservation",
          true,
          checkItemPreservation(parsed)
        )
      );
    }

    // Features not yet fully implemented

    if (expected.containsTable === true) {
      deferred.push(
        "PDF table detection is not yet implemented."
      );
    }

    if (expected.expectedStructure !== undefined) {
      deferred.push(
        "Mandatory structure scoring is tested separately."
      );
    }

    console.log("\nASSERTIONS");

    for (const assertion of assertions) {
      console.log(
        `${assertion.passed ? "PASS" : "FAIL"} - ${assertion.name}`
      );

      if (!assertion.passed) {
        console.log(
          "  Expected:",
          assertion.expected
        );

        console.log(
          "  Actual:",
          assertion.actual
        );
      }
    }

    for (const message of deferred) {
      console.log(`DEFERRED - ${message}`);
    }

    const passed =
      assertions.length > 0 &&
      assertions.every(
        (assertion) => assertion.passed
      );

    return {
      id: expected.id,
      file: expected.file,
      status: passed ? "PASS" : "FAIL",
      assertions,
      deferred,
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : String(error);

    console.error("TEST ERROR:", message);

    return {
      id: expected.id,
      file: expected.file,
      status: "ERROR",
      assertions,
      deferred,
      error: message,
    };
  }
}

// --------------------------------------------------
// Main execution
// --------------------------------------------------

async function main(): Promise<void> {
  const content = await readFile(
    EXPECTED_RESULTS_FILE,
    "utf8"
  );

  const expectedResults = JSON.parse(
    content
  ) as ExpectedResult[];

  if (
    !Array.isArray(expectedResults) ||
    expectedResults.length !== 15
  ) {
    throw new Error(
      "Expected exactly 15 parser test definitions."
    );
  }

  const results: TestResult[] = [];

  console.log("POSTING GLOBAL - PARSER TEST SUITE");
  console.log(
    `Total fixtures: ${expectedResults.length}`
  );

  for (const expected of expectedResults) {
    results.push(await runTest(expected));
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

  const deferred = results.reduce(
    (total, result) =>
      total + result.deferred.length,
    0
  );

  console.log("\n" + "=".repeat(65));
  console.log("FINAL TEST SUMMARY");
  console.log("=".repeat(65));

  console.table(
    results.map((result) => ({
      ID: result.id,
      File: result.file,
      Status: result.status,
      Assertions: result.assertions.length,
      Deferred: result.deferred.length,
    }))
  );

  console.log("Total:", results.length);
  console.log("Passed:", passed);
  console.log("Failed:", failed);
  console.log("Errors:", errors);
  console.log("Deferred checks:", deferred);

  console.log(
    "Fixture pass rate:",
    `${((passed / results.length) * 100).toFixed(2)}%`
  );

  if (failed > 0 || errors > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("Test suite failed:", error);
  process.exitCode = 1;
});
