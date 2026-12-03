
import { readFile } from "node:fs/promises";
import path from "node:path";

import { extractResumeText } from "../src/lib/parsers";

import {
  verifyPhysicalLines,
  PHYSICAL_LINE_CONFIG,
} from "../src/lib/parsers/physical-lines";

import type {
  ParsedPage,
  ParsedLine,
  ParsedTextItem,
} from "../src/lib/parsers/types";

type MutationTest = {
  id: string;
  name: string;
  expectedPassed: boolean;
  expectedWarning?: string;
  mutate: (pages: ParsedPage[]) => void;
};

const WORKLOAD_WARNING =
  "PHYSICAL_VERIFICATION_LIMIT_EXCEEDED";

// Access the first page.

function firstPage(
  pages: ParsedPage[]
): ParsedPage {
  const page = pages[0];

  if (!page) {
    throw new Error("Test page is missing.");
  }

  return page;
}

// Access the physical lines.

function physicalLines(
  pages: ParsedPage[]
): ParsedLine[] {
  const lines =
    firstPage(pages).physicalLines;

  if (!lines || lines.length === 0) {
    throw new Error(
      "Physical lines are missing."
    );
  }

  return lines;
}

// Access the first physical line.

function firstLine(
  pages: ParsedPage[]
): ParsedLine {
  return physicalLines(pages)[0];
}

// Access the first physical text item.

function firstItem(
  pages: ParsedPage[]
): ParsedTextItem {
  const item = firstLine(pages).items[0];

  if (!item) {
    throw new Error("Text item is missing.");
  }

  return item;
}

// Define independent mutation tests.

const TESTS: MutationTest[] = [
  {
    id: "M01",
    name: "Unmodified valid document",
    expectedPassed: true,
    mutate: () => {},
  },

  {
    id: "M02",
    name: "Missing PDF pages",
    expectedPassed: false,
    expectedWarning: "PHYSICAL_PAGES_MISSING",
    mutate: (pages) => {
      pages.length = 0;
    },
  },

  {
    id: "M03",
    name: "Invalid page width",
    expectedPassed: false,
    expectedWarning: "INVALID_PAGE_DIMENSIONS",
    mutate: (pages) => {
      firstPage(pages).width = 0;
    },
  },

  {
    id: "M04",
    name: "Invalid page height",
    expectedPassed: false,
    expectedWarning: "INVALID_PAGE_DIMENSIONS",
    mutate: (pages) => {
      firstPage(pages).height = -100;
    },
  },

  {
    id: "M05",
    name: "Missing original text items",
    expectedPassed: false,
    expectedWarning: "PHYSICAL_ITEMS_MISSING",
    mutate: (pages) => {
      firstPage(pages).items = [];
    },
  },

  {
    id: "M06",
    name: "Missing physical lines",
    expectedPassed: false,
    expectedWarning: "PHYSICAL_LINES_MISSING",
    mutate: (pages) => {
      firstPage(pages).physicalLines = [];
    },
  },

  {
    id: "M07",
    name: "Incorrect physical line source",
    expectedPassed: false,
    expectedWarning:
      "INVALID_PHYSICAL_LINE_SOURCE",
    mutate: (pages) => {
      firstLine(pages).source = "raw-text";
    },
  },

  {
    id: "M08",
    name: "Incorrect line page association",
    expectedPassed: false,
    expectedWarning:
      "PHYSICAL_LINE_PAGE_MISMATCH",
    mutate: (pages) => {
      firstLine(pages).page = 99;
    },
  },

  {
    id: "M09",
    name: "Incorrect physical line numbering",
    expectedPassed: false,
    expectedWarning:
      "INVALID_PHYSICAL_LINE_NUMBER",
    mutate: (pages) => {
      firstLine(pages).lineNumber = 99;
    },
  },

  {
    id: "M10",
    name: "Missing line coordinates",
    expectedPassed: false,
    expectedWarning:
      "INVALID_PHYSICAL_LINE_COORDINATES",
    mutate: (pages) => {
      firstLine(pages).x = null;
    },
  },

  {
    id: "M11",
    name: "Incorrect vertical line ordering",
    expectedPassed: false,
    expectedWarning:
      "INVALID_PHYSICAL_LINE_ORDER",
    mutate: (pages) => {
      const lines = physicalLines(pages);

      [lines[0], lines[1]] = [
        lines[1],
        lines[0],
      ];
    },
  },

  {
    id: "M12",
    name: "Empty physical line",
    expectedPassed: false,
    expectedWarning: "EMPTY_PHYSICAL_LINE",
    mutate: (pages) => {
      firstLine(pages).text = "";
    },
  },

  {
    id: "M13",
    name: "Invalid text item coordinates",
    expectedPassed: false,
    expectedWarning:
      "INVALID_PHYSICAL_ITEM_COORDINATES",
    mutate: (pages) => {
      firstItem(pages).x = Number.NaN;
    },
  },

  {
    id: "M14",
    name: "Negative text item width",
    expectedPassed: false,
    expectedWarning:
      "INVALID_PHYSICAL_ITEM_COORDINATES",
    mutate: (pages) => {
      firstItem(pages).width = -10;
    },
  },

  {
    id: "M15",
    name: "Incorrect item page association",
    expectedPassed: false,
    expectedWarning:
      "PHYSICAL_ITEM_PAGE_MISMATCH",
    mutate: (pages) => {
      firstItem(pages).page = 99;
    },
  },

  {
    id: "M16",
    name: "Empty text item",
    expectedPassed: false,
    expectedWarning: "EMPTY_PHYSICAL_ITEM",
    mutate: (pages) => {
      firstItem(pages).text = "";
    },
  },

  {
    id: "M17",
    name: "Incorrect text baseline",
    expectedPassed: false,
    expectedWarning:
      "PHYSICAL_BASELINE_MISMATCH",
    mutate: (pages) => {
      const item = firstItem(pages);

      item.y = (item.y ?? 0) + 20;
    },
  },

  {
    id: "M18",
    name: "Incorrect line bounding box",
    expectedPassed: false,
    expectedWarning:
      "PHYSICAL_LINE_BOUNDS_MISMATCH",
    mutate: (pages) => {
      const line = firstLine(pages);

      line.width = (line.width ?? 0) + 50;
    },
  },

  {
    id: "M19",
    name: "Missing physical text item",
    expectedPassed: false,
    expectedWarning:
      "PHYSICAL_ITEM_PRESERVATION_FAILED",
    mutate: (pages) => {
      firstLine(pages).items.pop();
    },
  },

  {
    id: "M20",
    name: "Duplicated physical text item",
    expectedPassed: false,
    expectedWarning:
      "PHYSICAL_ITEM_PRESERVATION_FAILED",
    mutate: (pages) => {
      const line = firstLine(pages);

      line.items.push(line.items[0]);
    },
  },

  {
    id: "M21",
    name: "Missing complete physical row",
    expectedPassed: false,
    expectedWarning:
      "PHYSICAL_ITEM_PRESERVATION_FAILED",
    mutate: (pages) => {
      physicalLines(pages).splice(0, 1);
    },
  },

  {
    id: "M22",
    name: "Overlapping text fragments",
    expectedPassed: false,
    expectedWarning: "OVERLAPPING_TEXT",
    mutate: (pages) => {
      const page = firstPage(pages);
      const line = firstLine(pages);

      const duplicate = {
        ...line.items[0],
      };

      line.items.push(duplicate);

      page.items?.push(duplicate);
    },
  },

  {
    id: "M23",
    name: "Incorrect horizontal item ordering",
    expectedPassed: false,
    expectedWarning:
      "INVALID_HORIZONTAL_ITEM_ORDER",
    mutate: (pages) => {
      const page = firstPage(pages);
      const line = firstLine(pages);

      const original = line.items[0];

      const newItem = {
        ...original,
        x:
          (original.x ?? 0) +
          (original.width ?? 0) +
          20,
      };

      line.items.unshift(newItem);

      page.items?.push(newItem);
    },
  },

  {
    id: "M24",
    name: "Incorrect physical line reference",
    expectedPassed: false,
    expectedWarning:
      "INVALID_PHYSICAL_LINE_NUMBER",
    mutate: (pages) => {
      firstLine(pages).physicalLineNumber = 999;
    },
  },

  {
    id: "M25",
    name: "Non-finite page dimensions",
    expectedPassed: false,
    expectedWarning: "INVALID_PAGE_DIMENSIONS",
    mutate: (pages) => {
      firstPage(pages).width =
        Number.POSITIVE_INFINITY;
    },
  },

  {
    id: "M26",
    name: "Substantial overlap across physical lines",
    expectedPassed: false,
    expectedWarning: "CROSS_LINE_OVERLAP",
    mutate: (pages) => {
      const lines = physicalLines(pages);
      const first = lines[0];
      const second = lines[1];
      const firstItem = first?.items[0];
      const secondItem = second?.items[0];

      if (
        !first ||
        !second ||
        !firstItem ||
        !secondItem ||
        firstItem.x === null ||
        firstItem.y === null ||
        firstItem.width === null ||
        firstItem.height === null ||
        secondItem.x === null ||
        secondItem.y === null ||
        secondItem.width === null ||
        secondItem.height === null ||
        !Number.isFinite(firstItem.x) ||
        !Number.isFinite(firstItem.y) ||
        !Number.isFinite(firstItem.width) ||
        !Number.isFinite(firstItem.height) ||
        !Number.isFinite(secondItem.x) ||
        !Number.isFinite(secondItem.y) ||
        !Number.isFinite(secondItem.width) ||
        !Number.isFinite(secondItem.height) ||
        firstItem.width <= 0 ||
        firstItem.height <= 0 ||
        secondItem.width <= 0 ||
        secondItem.height <= 0
      ) {
        throw new Error(
          "Two physical lines with valid text items are required."
        );
      }

      firstItem.x = secondItem.x;

      firstItem.y =
        secondItem.y +
        Math.min(
          firstItem.height,
          secondItem.height
        ) * 0.25;

      first.y = firstItem.y;

      first.x = Math.min(
        ...first.items.map(
          (item) => item.x ?? Infinity
        )
      );

      const firstRight = Math.max(
        ...first.items.map(
          (item) =>
            (item.x ?? 0) +
            (item.width ?? 0)
        )
      );

      first.width = firstRight - first.x;

      first.height = Math.max(
        ...first.items.map(
          (item) => item.height ?? 0
        )
      );
    },
  },

  // Workload safeguard mutation tests.

  {
    id: "M27",
    name: "Maximum PDF page limit exceeded",
    expectedPassed: false,
    expectedWarning: WORKLOAD_WARNING,
    mutate: (pages) => {
      const page = firstPage(pages);

      while (
        pages.length <=
        PHYSICAL_LINE_CONFIG.maximumPages
      ) {
        pages.push(page);
      }
    },
  },

  {
    id: "M28",
    name: "Maximum physical lines per page exceeded",
    expectedPassed: false,
    expectedWarning: WORKLOAD_WARNING,
    mutate: (pages) => {
      const page = firstPage(pages);
      const line = firstLine(pages);

      page.physicalLines = Array.from(
        {
          length:
            PHYSICAL_LINE_CONFIG.maximumLinesPerPage + 1,
        },
        () => line
      );
    },
  },

  {
    id: "M29",
    name: "Maximum original items per page exceeded",
    expectedPassed: false,
    expectedWarning: WORKLOAD_WARNING,
    mutate: (pages) => {
      const page = firstPage(pages);
      const item = firstItem(pages);

      page.items = Array.from(
        {
          length:
            PHYSICAL_LINE_CONFIG.maximumItemsPerPage + 1,
        },
        () => item
      );
    },
  },

  {
    id: "M30",
    name: "Maximum items per physical line exceeded",
    expectedPassed: false,
    expectedWarning: WORKLOAD_WARNING,
    mutate: (pages) => {
      const line = firstLine(pages);
      const item = firstItem(pages);

      line.items = Array.from(
        {
          length:
            PHYSICAL_LINE_CONFIG.maximumItemsPerLine + 1,
        },
        () => item
      );
    },
  },

  {
    id: "M31",
    name: "Maximum physical items per page exceeded",
    expectedPassed: false,
    expectedWarning: WORKLOAD_WARNING,
    mutate: (pages) => {
      const page = firstPage(pages);
      const line = firstLine(pages);
      const item = firstItem(pages);

      const itemsPerLine =
        PHYSICAL_LINE_CONFIG.maximumItemsPerLine;

      const lineCount =
        Math.floor(
          PHYSICAL_LINE_CONFIG.maximumItemsPerPage /
            itemsPerLine
        ) + 1;

      page.physicalLines = Array.from(
        { length: lineCount },
        () => ({
          ...line,
          items: Array.from(
            { length: itemsPerLine },
            () => item
          ),
        })
      );
    },
  },

  {
    id: "M32",
    name: "Maximum document item limit exceeded",
    expectedPassed: false,
    expectedWarning: WORKLOAD_WARNING,
    mutate: (pages) => {
      const page = firstPage(pages);
      const item = firstItem(pages);

      const itemsPerPage =
        PHYSICAL_LINE_CONFIG.maximumItemsPerPage;

      const pageCount =
        Math.floor(
          PHYSICAL_LINE_CONFIG.maximumItemsPerDocument /
            itemsPerPage
        ) + 1;

      const expandedPages = Array.from(
        { length: pageCount },
        (_, index) => ({
          ...page,
          pageNumber: index + 1,
          items: Array.from(
            { length: itemsPerPage },
            () => item
          ),
        })
      );

      pages.splice(
        0,
        pages.length,
        ...expandedPages
      );
    },
  },

  {
    id: "M33",
    name: "Maximum verification warning limit reached",
    expectedPassed: false,
    expectedWarning: WORKLOAD_WARNING,
    mutate: (pages) => {
      const page = firstPage(pages);
      const line = firstLine(pages);

      page.physicalLines = Array.from(
        {
          length:
            PHYSICAL_LINE_CONFIG.maximumWarnings + 1,
        },
        (_, index) => ({
          ...line,
          lineNumber: index + 1,
          physicalLineNumber: index + 1,
          source: "raw-text" as const,
          text: "",
          items: [],
        })
      );
    },
  },
];

type TestResult = {
  id: string;
  name: string;
  status: "PASS" | "FAIL" | "ERROR";
  expectedPassed: boolean;
  actualPassed: boolean | null;
  warningFound: boolean;
};

// Main mutation test runner.

async function main(): Promise<void> {
  console.log(
    "POSTING GLOBAL - PHYSICAL LINE MUTATION TESTS"
  );

  console.log(
    "Total mutation tests:",
    TESTS.length
  );

  const filePath = path.join(
    process.cwd(),
    "tests",
    "fixtures",
    "resumes",
    "single-column",
    "T01_standard.pdf"
  );

  const buffer = await readFile(filePath);

  const parsed = await extractResumeText(
    buffer,
    path.basename(filePath)
  );

  // Verify the original document before
  // running any mutation tests.

  const baseline = verifyPhysicalLines(
    parsed.pageData
  );

  if (!baseline.passed) {
    console.error(
      "Baseline verification failed."
    );

    console.table(baseline.warnings);

    process.exitCode = 1;

    return;
  }

  console.log(
    "Baseline verification: PASS"
  );

  const results: TestResult[] = [];

  for (const test of TESTS) {
    console.log("\n" + "=".repeat(70));

    console.log(
      `${test.id} - ${test.name}`
    );

    console.log("=".repeat(70));

    try {
      // Clone the entire page collection
      // to preserve shared item references.

      const pages = structuredClone(
        parsed.pageData
      );

      // Apply one independent mutation.

      test.mutate(pages);

      const verification =
        verifyPhysicalLines(pages);

      const resultMatches =
        verification.passed ===
        test.expectedPassed;

      const warningFound =
        test.expectedWarning
          ? verification.warnings.some(
              (warning) =>
                warning.code ===
                test.expectedWarning
            )
          : verification.warnings.length === 0;

      // Verify that the warning cap
      // is never exceeded.

      const warningLimitRespected =
        verification.warnings.length <=
        PHYSICAL_LINE_CONFIG.maximumWarnings;

      // Workload preflight failures
      // must occur before processing pages.

      const isPreflightTest = [
        "M27",
        "M28",
        "M29",
        "M30",
        "M31",
        "M32",
      ].includes(test.id);

      const preflightStopped =
        !isPreflightTest ||
        (
          verification.pagesChecked === 0 &&
          verification.linesChecked === 0 &&
          verification.itemsChecked === 0
        );

      // M33 must stop at the configured
      // warning storage limit.

      const warningCapReached =
        test.id !== "M33" ||
        verification.warnings.length ===
          PHYSICAL_LINE_CONFIG.maximumWarnings;

      const passed =
        resultMatches &&
        warningFound &&
        warningLimitRespected &&
        preflightStopped &&
        warningCapReached;

      console.log({
        expectedPassed:
          test.expectedPassed,

        actualPassed:
          verification.passed,

        expectedWarning:
          test.expectedWarning ?? "None",

        warningFound,

        warnings:
          verification.warnings.length,

        warningLimitRespected,

        preflightStopped,

        warningCapReached,

        pagesChecked:
          verification.pagesChecked,

        linesChecked:
          verification.linesChecked,

        itemsChecked:
          verification.itemsChecked,
      });

      if (
        verification.warnings.length > 0
      ) {
        console.table(
          verification.warnings
        );
      }

      console.log(
        passed
          ? "TEST RESULT: PASS"
          : "TEST RESULT: FAIL"
      );

      results.push({
        id: test.id,
        name: test.name,

        status:
          passed ? "PASS" : "FAIL",

        expectedPassed:
          test.expectedPassed,

        actualPassed:
          verification.passed,

        warningFound,
      });
    } catch (error) {
      console.error(
        "EXECUTION ERROR:",
        error
      );

      results.push({
        id: test.id,
        name: test.name,
        status: "ERROR",
        expectedPassed:
          test.expectedPassed,
        actualPassed: null,
        warningFound: false,
      });
    }
  }

  // Ensure the original document
  // remains valid after every mutation.

  const finalBaseline =
    verifyPhysicalLines(
      parsed.pageData
    );

  const passed = results.filter(
    (result) =>
      result.status === "PASS"
  ).length;

  const failed = results.filter(
    (result) =>
      result.status === "FAIL"
  ).length;

  const errors = results.filter(
    (result) =>
      result.status === "ERROR"
  ).length;

  console.log("\n" + "=".repeat(70));

  console.log(
    "FINAL MUTATION TEST SUMMARY"
  );

  console.log("=".repeat(70));

  console.table(results);

  console.log(
    "Total tests:",
    TESTS.length
  );

  console.log(
    "Passed tests:",
    passed
  );

  console.log(
    "Failed tests:",
    failed
  );

  console.log(
    "Execution errors:",
    errors
  );

  console.log(
    "Original document still valid:",
    finalBaseline.passed
  );

  console.log(
    "Mutation test pass rate:",
    `${(
      (passed / TESTS.length) * 100
    ).toFixed(2)}%`
  );

  if (
    failed > 0 ||
    errors > 0 ||
    !finalBaseline.passed
  ) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
