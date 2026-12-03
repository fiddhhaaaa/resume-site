
import { readFile } from "node:fs/promises";
import path from "node:path";

import { extractResumeText } from "../src/lib/parsers";

import {
  reconstructPageReadingOrder,
} from "../src/lib/parsers/reading-order";

import type {
  ParsedPage,
  ParsedLine,
  ParsedTextItem,
} from "../src/lib/parsers/types";

type MutationTest = {
  id: string;
  name: string;
  expectedSharedHeader: boolean;
  expectedAmbiguity?: boolean;
  mutate: (page: ParsedPage) => void;
};

// Access original physical rows.

function getRows(
  page: ParsedPage
): ParsedLine[] {
  if (!page.physicalLines?.length) {
    throw new Error(
      "Physical rows are missing."
    );
  }

  return page.physicalLines;
}

// Access the first text item in a row.

function getItem(
  line: ParsedLine
): ParsedTextItem {
  const item = line.items[0];

  if (!item) {
    throw new Error(
      "Text item is missing."
    );
  }

  return item;
}

// Rebuild row metadata after mutations.

function rebuildRow(
  line: ParsedLine
): void {
  line.items.sort(
    (a, b) => (a.x ?? 0) - (b.x ?? 0)
  );

  const left = Math.min(
    ...line.items.map(
      (item) => item.x ?? 0
    )
  );

  const right = Math.max(
    ...line.items.map(
      (item) =>
        (item.x ?? 0) +
        (item.width ?? 0)
    )
  );

  line.x = left;
  line.width = right - left;

  line.text = line.items
    .map((item) => item.text)
    .join(" ");
}

// Synchronize page data after mutations.

function synchronizePage(
  page: ParsedPage
): void {
  const rows = getRows(page);

  rows.sort(
    (a, b) => (b.y ?? 0) - (a.y ?? 0)
  );

  rows.forEach((line, index) => {
    line.lineNumber = index + 1;
    line.physicalLineNumber = index + 1;
  });

  page.lines = rows;

  page.items = rows.flatMap(
    (line) => line.items
  );

  page.text = rows
    .map((line) => line.text)
    .join("\n");
}

// Check whether the original header
// was recognized as shared content.

function hasRecognizedHeader(
  lines: ParsedLine[]
): boolean {
  return (
    lines.length >= 5 &&
    lines.slice(0, 5).every(
      (line) =>
        line.isFullWidth === true &&
        line.columnIndex === null
    )
  );
}

// Verify that no extracted text items
// were lost or duplicated.

function verifyItemPreservation(
  page: ParsedPage,
  lines: ParsedLine[]
): boolean {
  const originalItems = page.items ?? [];

  const reconstructedItems =
    lines.flatMap(
      (line) => line.items
    );

  if (
    originalItems.length !==
    reconstructedItems.length
  ) {
    return false;
  }

  const counts =
    new Map<ParsedTextItem, number>();

  for (const item of originalItems) {
    counts.set(
      item,
      (counts.get(item) ?? 0) + 1
    );
  }

  for (const item of reconstructedItems) {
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

// Define controlled header mutations.

const TESTS: MutationTest[] = [
  {
    id: "SH01",
    name: "Original valid shared header",
    expectedSharedHeader: true,
    expectedAmbiguity: false,

    mutate: () => {},
  },

  {
    id: "SH02",
    name: "Disconnected header fragments",
    expectedSharedHeader: false,

    mutate: (page) => {
      const line = getRows(page)[0];
      const original = getItem(line);

      line.items.push({
        ...original,
        text: "Disconnected text",
        x: 20,
        width: 70,
      });

      rebuildRow(line);
    },
  },

  {
    id: "SH03",
    name: "Overlapping header fragments",
    expectedSharedHeader: false,

    mutate: (page) => {
      const line = getRows(page)[0];
      const original = getItem(line);

      line.items.push({
        ...original,
        text: "Overlapping text",
        x: (original.x ?? 0) + 2,
      });

      rebuildRow(line);
    },
  },

  {
    id: "SH04",
    name: "Invalid header coordinates",
    expectedSharedHeader: false,

    mutate: (page) => {
      const line = getRows(page)[0];

      getItem(line).x = null;
    },
  },

  {
    id: "SH05",
    name: "Excessive header depth",
    expectedSharedHeader: false,

    mutate: (page) => {
      const line = getRows(page)[0];

      const offset =
        (page.height ?? 842) * 0.30;

      line.y = (line.y ?? 0) + offset;

      for (const item of line.items) {
        item.y = (item.y ?? 0) + offset;
      }
    },
  },

  {
    id: "SH06",
    name: "More than eight header rows",
    expectedSharedHeader: false,

    mutate: (page) => {
      const rows = getRows(page);

      const original = rows[0];

      const originalY = original.y ?? 0;

      // Insert four additional centered
      // rows between the first two rows.

      const additionalRows: ParsedLine[] =
        [];

      for (let i = 1; i <= 4; i++) {
        const y = originalY - i * 4;

        const items = original.items.map(
          (item) => ({
            ...item,
            text: `Extra header ${i}`,
            y,
          })
        );

        additionalRows.push({
          ...original,
          text: `Extra header ${i}`,
          y,
          items,
        });
      }

      rows.push(...additionalRows);
    },
  },

  {
    id: "SH07",
    name: "Insufficient independent column evidence",
    expectedSharedHeader: false,

    mutate: (page) => {
      const rows = getRows(page);

      // Retain the five header rows and
      // only two independent body rows.

      rows.splice(7);
    },
  },

  {
    id: "SH08",
    name: "Boundary-crossing body content",
    expectedSharedHeader: true,
    expectedAmbiguity: true,

    mutate: (page) => {
      const rows = getRows(page);

      const line = rows[9];

      if (!line) {
        throw new Error(
          "Body row is missing."
        );
      }

      const original = getItem(line);

      const width = page.width ?? 595;

      // Create a wide body item crossing
      // the central column boundary.

      line.items.push({
        ...original,
        text: "Ambiguous body content",
        x: width * 0.10,
        width: width * 0.80,
      });

      rebuildRow(line);
    },
  },

  {
    id: "SH09",
    name: "Header outside page boundaries",
    expectedSharedHeader: false,

    mutate: (page) => {
      const line = getRows(page)[0];

      getItem(line).x = -30;

      rebuildRow(line);
    },
  },
];

async function main(): Promise<void> {
  console.log(
    "POSTING GLOBAL - SHARED HEADER MUTATION TESTS"
  );

  const filePath = path.join(
    process.cwd(),
    "tests",
    "fixtures",
    "resumes",
    "mixed-layout",
    "T07_mixed_header.pdf"
  );

  const buffer = await readFile(filePath);

  const parsed = await extractResumeText(
    buffer,
    path.basename(filePath)
  );

  const originalPage = parsed.pageData[0];

  if (!originalPage) {
    throw new Error(
      "Baseline page is missing."
    );
  }

  const originalSnapshot =
    JSON.stringify(originalPage);

  const baseline = reconstructPageReadingOrder(
    structuredClone(originalPage)
  );

  if (
    !hasRecognizedHeader(baseline.lines)
  ) {
    throw new Error(
      "Baseline shared header verification failed."
    );
  }

  console.log(
    "Baseline shared header: PASS"
  );

  const results: {
    id: string;
    name: string;
    status: string;
    passed: number;
    failed: number;
  }[] = [];

  let executionErrors = 0;

  for (const test of TESTS) {
    console.log("\n" + "=".repeat(70));

    console.log(
      `${test.id} - ${test.name}`
    );

    console.log("=".repeat(70));

    try {
      const page =
        structuredClone(originalPage);

      test.mutate(page);

      synchronizePage(page);

      const physicalSnapshot =
        JSON.stringify(page.physicalLines);

      const result =
        reconstructPageReadingOrder(page);

      const recognized =
        hasRecognizedHeader(result.lines);

      const ambiguityFound =
        result.warnings.some(
          (warning) =>
            warning.code ===
            "AMBIGUOUS_COLUMN_ROWS"
        );

      const assertions: {
        name: string;
        passed: boolean;
      }[] = [];

      function check(
        name: string,
        passed: boolean
      ) {
        assertions.push({
          name,
          passed,
        });

        console.log(
          `${passed ? "PASS" : "FAIL"} - ${name}`
        );
      }

      check(
        "Expected shared header recognition",
        recognized ===
          test.expectedSharedHeader
      );

      if (
        test.expectedAmbiguity !== undefined
      ) {
        check(
          "Expected ambiguity warning",
          ambiguityFound ===
            test.expectedAmbiguity
        );
      }

      check(
        "All original text items preserved",
        verifyItemPreservation(
          page,
          result.lines
        )
      );

      check(
        "Physical rows remain unchanged",
        JSON.stringify(
          page.physicalLines
        ) === physicalSnapshot
      );

      check(
        "Expected reading order reliability",
        result.readingOrderReliable ===
          (test.id === "SH01")
      );

      console.log("\nDIAGNOSTICS");

      console.log({
        expectedSharedHeader:
          test.expectedSharedHeader,

        actualSharedHeader:
          recognized,

        layout:
          result.pageLayout.kind,

        columns:
          result.pageLayout.columnCount,

        confidence:
          result.pageLayout.confidence,

        ambiguityFound,

        physicalLines:
          page.physicalLines?.length,

        logicalLines:
          result.lines.length,
      });

      console.table(
        result.lines.slice(0, 10).map(
          (line) => ({
            text: line.text,
            column: line.columnIndex,
            fullWidth: line.isFullWidth,
            physicalLine:
              line.physicalLineNumber,
          })
        )
      );

      if (result.warnings.length > 0) {
        console.table(result.warnings);
      }

      const passed = assertions.filter(
        (assertion) => assertion.passed
      ).length;

      const failed =
        assertions.length - passed;

      results.push({
        id: test.id,
        name: test.name,

        status:
          failed === 0
            ? "PASS"
            : "FAIL",

        passed,
        failed,
      });
    } catch (error) {
      executionErrors++;

      console.error(error);

      results.push({
        id: test.id,
        name: test.name,
        status: "ERROR",
        passed: 0,
        failed: 0,
      });
    }
  }

  // SH10: Confirm the original page
  // was not modified by any mutation.

  const originalPreserved =
    JSON.stringify(originalPage) ===
    originalSnapshot;

  results.push({
    id: "SH10",
    name: "Original document preservation",

    status:
      originalPreserved
        ? "PASS"
        : "FAIL",

    passed:
      originalPreserved ? 1 : 0,

    failed:
      originalPreserved ? 0 : 1,
  });

  const passedTests = results.filter(
    (result) => result.status === "PASS"
  ).length;

  const failedTests = results.filter(
    (result) => result.status === "FAIL"
  ).length;

  const passedAssertions = results.reduce(
    (total, result) =>
      total + result.passed,
    0
  );

  const failedAssertions = results.reduce(
    (total, result) =>
      total + result.failed,
    0
  );

  console.log("\n" + "=".repeat(70));

  console.log(
    "FINAL SHARED HEADER MUTATION SUMMARY"
  );

  console.log("=".repeat(70));

  console.table(results);

  console.log(
    "Total tests:",
    results.length
  );

  console.log(
    "Passed tests:",
    passedTests
  );

  console.log(
    "Failed tests:",
    failedTests
  );

  console.log(
    "Execution errors:",
    executionErrors
  );

  console.log(
    "Total assertions:",
    passedAssertions + failedAssertions
  );

  console.log(
    "Passed assertions:",
    passedAssertions
  );

  console.log(
    "Failed assertions:",
    failedAssertions
  );

  console.log(
    "Original document preserved:",
    originalPreserved
  );

  console.log(
    "Mutation test pass rate:",
    `${(
      (passedTests / results.length) *
      100
    ).toFixed(2)}%`
  );

  if (
    failedTests > 0 ||
    executionErrors > 0
  ) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
