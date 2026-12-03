
import { readFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

import { extractResumeText } from "../src/lib/parsers";

import {
  verifyPhysicalLines,
  PHYSICAL_LINE_CONFIG,
} from "../src/lib/parsers/physical-lines";

import {
  assessParsingReliability,
} from "../src/lib/parsers/reliability";

import type {
  ParsedPage,
  ParsedLine,
  ParsedTextItem,
  ParsedResume,
} from "../src/lib/parsers/types";

const CONFIG = PHYSICAL_LINE_CONFIG;

const WORKLOAD_WARNING =
  "PHYSICAL_VERIFICATION_LIMIT_EXCEEDED";

type TestCase = {
  id: string;
  name: string;
  run: () => void;
};

type TestResult = {
  id: string;
  name: string;
  status: "PASS" | "FAIL";
  error?: string;
};

// =====================================================
// 1. GENERAL TEST HELPERS
// =====================================================

function expectWarning(
  pages: ParsedPage[],
  code: string,
  messagePart?: string
): void {
  const result = verifyPhysicalLines(pages);

  assert.equal(
    result.passed,
    false,
    "Invalid document must not pass verification."
  );

  assert.ok(
    result.warnings.some(
      (warning) =>
        warning.code === code &&
        (
          messagePart === undefined ||
          warning.message.includes(messagePart)
        )
    ),
    `Expected warning ${code}. Received: ${
      result.warnings
        .map((warning) => warning.code)
        .join(", ")
    }`
  );

  assert.ok(
    result.warnings.length <= CONFIG.maximumWarnings,
    "Maximum warning count exceeded."
  );
}

function expectValid(
  pages: ParsedPage[]
): void {
  const result = verifyPhysicalLines(pages);

  assert.equal(
    result.passed,
    true,
    JSON.stringify(result.warnings)
  );

  assert.equal(result.warnings.length, 0);

  assert.equal(
    result.pagesChecked,
    pages.length
  );

  assert.equal(
    result.linesChecked,
    pages.reduce(
      (total, page) =>
        total + (page.physicalLines?.length ?? 0),
      0
    )
  );

  assert.equal(
    result.itemsChecked,
    pages.reduce(
      (total, page) =>
        total + (page.items?.length ?? 0),
      0
    )
  );
}

function expectPreflightFailure(
  pages: ParsedPage[],
  messagePart: string
): void {
  const result = verifyPhysicalLines(pages);

  assert.equal(result.passed, false);

  assert.equal(result.pagesChecked, 0);
  assert.equal(result.linesChecked, 0);
  assert.equal(result.itemsChecked, 0);

  assert.equal(result.warnings.length, 1);

  assert.equal(
    result.warnings[0].code,
    WORKLOAD_WARNING
  );

  assert.ok(
    result.warnings[0].message.includes(messagePart),
    result.warnings[0].message
  );
}

function getFirstLine(
  pages: ParsedPage[]
): ParsedLine {
  const line = pages[0]?.physicalLines?.[0];

  assert.ok(line, "First physical line is missing.");

  return line;
}

function getFirstItem(
  pages: ParsedPage[]
): ParsedTextItem {
  const item = getFirstLine(pages).items[0];

  assert.ok(item, "First text item is missing.");

  return item;
}

// =====================================================
// 2. SYNTHETIC PHYSICAL PAGE GENERATOR
// =====================================================
//
// Generate controlled coordinate data independently
// of the PDF extraction pipeline.
//
// Original items and physical line items deliberately
// share object references, matching the parser contract.
//
// Large synthetic pages are used only for testing
// verification workload boundaries.

type SyntheticPageOptions = {
  pageNumber?: number;
  lineCount?: number;
  itemsPerLine?: number;
  pageWidth?: number;
  pageHeight?: number;
  itemWidth?: number;
  itemHeight?: number;
  horizontalGap?: number;
  verticalGap?: number;
};

function createSyntheticPage(
  options: SyntheticPageOptions = {}
): ParsedPage {
  const {
    pageNumber = 1,
    lineCount = 1,
    itemsPerLine = 1,
    pageWidth = 10000,
    pageHeight = 30000,
    itemWidth = 4,
    itemHeight = 10,
    horizontalGap = 4,
    verticalGap = 20,
  } = options;

  const items: ParsedTextItem[] = [];
  const lines: ParsedLine[] = [];

  for (
    let lineIndex = 0;
    lineIndex < lineCount;
    lineIndex++
  ) {
    const y =
      pageHeight - 20 - lineIndex * verticalGap;

    const lineItems: ParsedTextItem[] = [];

    for (
      let itemIndex = 0;
      itemIndex < itemsPerLine;
      itemIndex++
    ) {
      const item: ParsedTextItem = {
        text: "Word",

        page: pageNumber,

        x:
          10 +
          itemIndex * (itemWidth + horizontalGap),

        y,

        width: itemWidth,

        height: itemHeight,
      };

      lineItems.push(item);
      items.push(item);
    }

    const first = lineItems[0];

    const last =
      lineItems[lineItems.length - 1];

    const line: ParsedLine = {
      text: lineItems
        .map((item) => item.text)
        .join(" "),

      page: pageNumber,

      lineNumber: lineIndex + 1,

      physicalLineNumber: lineIndex + 1,

      x: first.x,

      y,

      width:
        last.x! +
        last.width! -
        first.x!,

      height: itemHeight,

      items: lineItems,

      source: "pdf-coordinates",
    };

    lines.push(line);
  }

  return {
    pageNumber,

    width: pageWidth,

    height: pageHeight,

    text: lines
      .map((line) => line.text)
      .join("\n"),

    lines,

    physicalLines: lines,

    items,
  };
}

// =====================================================
// 3. CREATE A CONTROLLED TWO-LINE DOCUMENT
// =====================================================

function createTwoLinePage(
  horizontalOffset: number,
  baselineDifference: number
): ParsedPage {
  const page = createSyntheticPage({
    lineCount: 2,
    itemsPerLine: 1,
    itemWidth: 100,
    itemHeight: 10,
    verticalGap: baselineDifference,
  });

  const second = page.physicalLines![1];

  second.x = 10 + horizontalOffset;

  second.items[0].x = second.x;

  return page;
}

// =====================================================
// 4. CREATE DOCUMENTS WITH SPECIFIC ITEM COUNTS
// =====================================================

function createItemCountPage(
  pageNumber: number,
  itemCount: number
): ParsedPage {
  const page = createSyntheticPage({
    pageNumber,
    lineCount: itemCount,
    itemsPerLine: 1,
    pageHeight: itemCount * 20 + 100,
  });

  return page;
}

// Create multiple valid pages while respecting
// individual page and line limits.

function createDocumentWithItems(
  totalItems: number
): ParsedPage[] {
  const pages: ParsedPage[] = [];

  let remaining = totalItems;

  while (remaining > 0) {
    const pageItemCount = Math.min(
      remaining,
      CONFIG.maximumItemsPerPage
    );

    const itemsPerLine = Math.min(
      10,
      CONFIG.maximumItemsPerLine
    );

    const fullLines = Math.floor(
      pageItemCount / itemsPerLine
    );

    const remainder =
      pageItemCount % itemsPerLine;

    const pageNumber = pages.length + 1;

    const page =
      fullLines > 0
        ? createSyntheticPage({
            pageNumber,
            lineCount: fullLines,
            itemsPerLine,
          })
        : createSyntheticPage({
            pageNumber,
            lineCount: 1,
            itemsPerLine: remainder,
          });

    if (fullLines > 0 && remainder > 0) {
      const extra = createSyntheticPage({
        pageNumber,
        lineCount: 1,
        itemsPerLine: remainder,
      });

      const extraLine = extra.physicalLines![0];

      const previous =
        page.physicalLines![
          page.physicalLines!.length - 1
        ];

      extraLine.y = previous.y! - 20;

      extraLine.lineNumber = fullLines + 1;

      extraLine.physicalLineNumber =
        fullLines + 1;

      for (const item of extraLine.items) {
        item.y = extraLine.y;
      }

      page.physicalLines!.push(extraLine);

      page.items!.push(...extraLine.items);
    }

    page.text = page.physicalLines!
      .map((line) => line.text)
      .join("\n");

    pages.push(page);

    remaining -= pageItemCount;
  }

  return pages;
}

// =====================================================
// 5. RELIABILITY WARNING PROPAGATION
// =====================================================

function expectReliabilityBlocked(
  parsed: ParsedResume,
  code: string
): void {
  const result = assessParsingReliability({
    kind: "pdf",

    text: parsed.text,

    lines: parsed.lines,

    // Deliberately provide positive flags.
    // The blocking warning must override them.

    physicalLinesVerified: true,

    readingOrderReliable: true,

    warnings: [
      {
        code,
        message: "Synthetic verification failure.",
      },
    ],
  });

  assert.equal(
    result.status,
    "uncertain"
  );

  assert.equal(
    result.physicalLinesVerified,
    false
  );

  assert.equal(
    result.readingOrderReliable,
    false
  );

  assert.ok(
    result.warnings.some(
      (warning) => warning.code === code
    )
  );

  assert.ok(
    result.warnings.some(
      (warning) =>
        warning.code === "RELIABILITY_PHYSICAL_LINES"
    )
  );

  assert.ok(
    result.warnings.some(
      (warning) =>
        warning.code === "RELIABILITY_READING_ORDER"
    )
  );
}

// =====================================================
// 6. DEFINE EXTENDED SAFEGUARD TESTS
// =====================================================

function createTests(
  parsed: ParsedResume
): TestCase[] {
  const clone = () =>
    structuredClone(parsed.pageData);

  return [
    // ---------------------------------------------
    // PAGE NUMBER VALIDATION
    // ---------------------------------------------

    {
      id: "S01",
      name: "Original PDF remains valid",
      run: () => expectValid(clone()),
    },

    {
      id: "S02",
      name: "Zero page number rejected",
      run: () => {
        const pages = clone();

        pages[0].pageNumber = 0;

        expectWarning(
          pages,
          "INVALID_PHYSICAL_PAGE_NUMBER"
        );
      },
    },

    {
      id: "S03",
      name: "Negative page number rejected",
      run: () => {
        const pages = clone();

        pages[0].pageNumber = -1;

        expectWarning(
          pages,
          "INVALID_PHYSICAL_PAGE_NUMBER"
        );
      },
    },

    {
      id: "S04",
      name: "Fractional page number rejected",
      run: () => {
        const pages = clone();

        pages[0].pageNumber = 1.5;

        expectWarning(
          pages,
          "INVALID_PHYSICAL_PAGE_NUMBER"
        );
      },
    },

    {
      id: "S05",
      name: "Non-finite page number rejected",
      run: () => {
        const pages = clone();

        pages[0].pageNumber = Number.NaN;

        expectWarning(
          pages,
          "INVALID_PHYSICAL_PAGE_NUMBER"
        );
      },
    },

    {
      id: "S06",
      name: "Duplicate page numbers rejected",
      run: () => {
        expectWarning(
          [
            createSyntheticPage({ pageNumber: 1 }),
            createSyntheticPage({ pageNumber: 1 }),
          ],
          "INVALID_PHYSICAL_PAGE_NUMBER"
        );
      },
    },

    {
      id: "S07",
      name: "Out-of-order pages rejected",
      run: () => {
        expectWarning(
          [
            createSyntheticPage({ pageNumber: 2 }),
            createSyntheticPage({ pageNumber: 1 }),
          ],
          "INVALID_PHYSICAL_PAGE_NUMBER"
        );
      },
    },

    {
      id: "S08",
      name: "Missing intermediate page number rejected",
      run: () => {
        expectWarning(
          [
            createSyntheticPage({ pageNumber: 1 }),
            createSyntheticPage({ pageNumber: 3 }),
          ],
          "INVALID_PHYSICAL_PAGE_NUMBER"
        );
      },
    },

    {
      id: "S09",
      name: "Correct sequential pages accepted",
      run: () => {
        expectValid([
          createSyntheticPage({ pageNumber: 1 }),
          createSyntheticPage({ pageNumber: 2 }),
          createSyntheticPage({ pageNumber: 3 }),
        ]);
      },
    },

    // ---------------------------------------------
    // PAGE BOUNDARY VALIDATION
    // ---------------------------------------------

    {
      id: "S10",
      name: "Line outside left page boundary",
      run: () => {
        const pages = clone();

        getFirstLine(pages).x =
          -CONFIG.pageBoundaryTolerance - 1;

        expectWarning(
          pages,
          "PHYSICAL_LINE_OUT_OF_BOUNDS"
        );
      },
    },

    {
      id: "S11",
      name: "Line outside right page boundary",
      run: () => {
        const pages = clone();

        getFirstLine(pages).x =
          pages[0].width! +
          CONFIG.pageBoundaryTolerance +
          1;

        expectWarning(
          pages,
          "PHYSICAL_LINE_OUT_OF_BOUNDS"
        );
      },
    },

    {
      id: "S12",
      name: "Line baseline below page",
      run: () => {
        const pages = clone();

        getFirstLine(pages).y =
          -CONFIG.pageBoundaryTolerance - 1;

        expectWarning(
          pages,
          "PHYSICAL_LINE_OUT_OF_BOUNDS"
        );
      },
    },

    {
      id: "S13",
      name: "Line baseline above page",
      run: () => {
        const pages = clone();

        getFirstLine(pages).y =
          pages[0].height! +
          CONFIG.pageBoundaryTolerance +
          1;

        expectWarning(
          pages,
          "PHYSICAL_LINE_OUT_OF_BOUNDS"
        );
      },
    },

    {
      id: "S14",
      name: "Item outside left page boundary",
      run: () => {
        const pages = clone();

        getFirstItem(pages).x =
          -CONFIG.pageBoundaryTolerance - 1;

        expectWarning(
          pages,
          "PHYSICAL_ITEM_OUT_OF_BOUNDS"
        );
      },
    },

    {
      id: "S15",
      name: "Item right edge exceeds page",
      run: () => {
        const pages = clone();

        const item = getFirstItem(pages);

        item.x = pages[0].width!;

        item.width =
          CONFIG.pageBoundaryTolerance + 10;

        expectWarning(
          pages,
          "PHYSICAL_ITEM_OUT_OF_BOUNDS"
        );
      },
    },

    {
      id: "S16",
      name: "Item baseline below page",
      run: () => {
        const pages = clone();

        getFirstItem(pages).y =
          -CONFIG.pageBoundaryTolerance - 1;

        expectWarning(
          pages,
          "PHYSICAL_ITEM_OUT_OF_BOUNDS"
        );
      },
    },

    {
      id: "S17",
      name: "Item baseline above page",
      run: () => {
        const pages = clone();

        getFirstItem(pages).y =
          pages[0].height! +
          CONFIG.pageBoundaryTolerance +
          1;

        expectWarning(
          pages,
          "PHYSICAL_ITEM_OUT_OF_BOUNDS"
        );
      },
    },

    {
      id: "S18",
      name: "Exact left boundary tolerance accepted",
      run: () => {
        const page = createSyntheticPage();

        const line = page.physicalLines![0];

        line.x = -CONFIG.pageBoundaryTolerance;

        line.items[0].x = line.x;

        expectValid([page]);
      },
    },

    {
      id: "S19",
      name: "Exact right boundary tolerance accepted",
      run: () => {
        const page = createSyntheticPage();

        const line = page.physicalLines![0];

        line.x =
          page.width! +
          CONFIG.pageBoundaryTolerance -
          line.width!;

        line.items[0].x = line.x;

        expectValid([page]);
      },
    },

    // ---------------------------------------------
    // RECONSTRUCTED TEXT CONSISTENCY
    // ---------------------------------------------

    {
      id: "S20",
      name: "Fabricated line text rejected",
      run: () => {
        const pages = clone();

        getFirstLine(pages).text +=
          " Fabricated qualification";

        expectWarning(
          pages,
          "PHYSICAL_LINE_TEXT_MISMATCH"
        );
      },
    },

    {
      id: "S21",
      name: "Truncated line text rejected",
      run: () => {
        const pages = clone();

        const line = getFirstLine(pages);

        line.text = line.text.slice(0, -1);

        expectWarning(
          pages,
          "PHYSICAL_LINE_TEXT_MISMATCH"
        );
      },
    },

    {
      id: "S22",
      name: "Changed capitalization rejected",
      run: () => {
        const page = createSyntheticPage();

        page.physicalLines![0].text = "WORD";

        expectWarning(
          [page],
          "PHYSICAL_LINE_TEXT_MISMATCH"
        );
      },
    },

    {
      id: "S23",
      name: "Changed punctuation rejected",
      run: () => {
        const page = createSyntheticPage();

        page.physicalLines![0].text += "!";

        expectWarning(
          [page],
          "PHYSICAL_LINE_TEXT_MISMATCH"
        );
      },
    },

    {
      id: "S24",
      name: "Missing word boundary rejected",
      run: () => {
        const page = createSyntheticPage({
          itemsPerLine: 2,
        });

        page.physicalLines![0].text =
          "WordWord";

        expectWarning(
          [page],
          "PHYSICAL_LINE_TEXT_MISMATCH"
        );
      },
    },

    {
      id: "S25",
      name: "Equivalent horizontal whitespace accepted",
      run: () => {
        const page = createSyntheticPage({
          itemsPerLine: 2,
        });

        page.physicalLines![0].text =
          "Word \t  Word";

        expectValid([page]);
      },
    },

    {
      id: "S26",
      name: "Inserted internal newline rejected",
      run: () => {
        const page = createSyntheticPage({
          itemsPerLine: 2,
        });

        page.physicalLines![0].text =
          "Word\nWord";

        expectWarning(
          [page],
          "PHYSICAL_LINE_TEXT_MISMATCH"
        );
      },
    },

    // ---------------------------------------------
    // CROSS-LINE OVERLAP VALIDATION
    // ---------------------------------------------

    {
      id: "S27",
      name: "Substantial cross-line overlap rejected",
      run: () => {
        expectWarning(
          [createTwoLinePage(0, 3)],
          "CROSS_LINE_OVERLAP"
        );
      },
    },

    {
      id: "S28",
      name: "Normally spaced lines accepted",
      run: () => {
        expectValid([
          createTwoLinePage(0, 15),
        ]);
      },
    },

    {
      id: "S29",
      name: "Close lines below vertical threshold accepted",
      run: () => {
        expectValid([
          createTwoLinePage(0, 5),
        ]);
      },
    },

    {
      id: "S30",
      name: "Staggered separate columns accepted",
      run: () => {
        expectValid([
          createTwoLinePage(150, 3),
        ]);
      },
    },

    {
      id: "S31",
      name: "Horizontal overlap below threshold accepted",
      run: () => {
        expectValid([
          createTwoLinePage(50, 3),
        ]);
      },
    },

    {
      id: "S32",
      name: "Exact horizontal overlap threshold rejected",
      run: () => {
        const offset =
          100 *
          (
            1 -
            CONFIG.minimumCrossLineHorizontalOverlapRatio
          );

        expectWarning(
          [createTwoLinePage(offset, 3)],
          "CROSS_LINE_OVERLAP"
        );
      },
    },

    {
      id: "S33",
      name: "Exact vertical overlap threshold rejected",
      run: () => {
        const difference =
          10 *
          (
            1 -
            CONFIG.minimumCrossLineVerticalOverlapRatio
          );

        expectWarning(
          [createTwoLinePage(0, difference)],
          "CROSS_LINE_OVERLAP"
        );
      },
    },

    {
      id: "S34",
      name: "Identical coordinates on separate pages accepted",
      run: () => {
        expectValid([
          createSyntheticPage({ pageNumber: 1 }),
          createSyntheticPage({ pageNumber: 2 }),
        ]);
      },
    },

    // ---------------------------------------------
    // EXACT WORKLOAD BOUNDARIES
    // ---------------------------------------------

    {
      id: "S35",
      name: "Exact maximum page count accepted",
      run: () => {
        const pages = Array.from(
          { length: CONFIG.maximumPages },
          (_, index) =>
            createSyntheticPage({
              pageNumber: index + 1,
            })
        );

        expectValid(pages);
      },
    },

    {
      id: "S36",
      name: "Maximum page count plus one rejected",
      run: () => {
        const pages = Array.from(
          { length: CONFIG.maximumPages + 1 },
          (_, index) =>
            createSyntheticPage({
              pageNumber: index + 1,
            })
        );

        expectPreflightFailure(
          pages,
          "number of PDF pages"
        );
      },
    },

    {
      id: "S37",
      name: "Exact maximum physical lines accepted",
      run: () => {
        expectValid([
          createItemCountPage(
            1,
            CONFIG.maximumLinesPerPage
          ),
        ]);
      },
    },

    {
      id: "S38",
      name: "Physical line limit plus one rejected",
      run: () => {
        expectPreflightFailure(
          [
            createItemCountPage(
              1,
              CONFIG.maximumLinesPerPage + 1
            ),
          ],
          "number of physical lines"
        );
      },
    },

    {
      id: "S39",
      name: "Exact maximum items per line accepted",
      run: () => {
        expectValid([
          createSyntheticPage({
            itemsPerLine:
              CONFIG.maximumItemsPerLine,
          }),
        ]);
      },
    },

    {
      id: "S40",
      name: "Items per line limit plus one rejected",
      run: () => {
        expectPreflightFailure(
          [
            createSyntheticPage({
              itemsPerLine:
                CONFIG.maximumItemsPerLine + 1,
            }),
          ],
          "number of text fragments"
        );
      },
    },

    {
      id: "S41",
      name: "Exact maximum items per page accepted",
      run: () => {
        expectValid(
          createDocumentWithItems(
            CONFIG.maximumItemsPerPage
          )
        );
      },
    },

    {
      id: "S42",
      name: "Original page item limit plus one rejected",
      run: () => {
        const page =
          createDocumentWithItems(
            CONFIG.maximumItemsPerPage
          )[0];

        page.items!.push({
          ...page.items![0],
        });

        expectPreflightFailure(
          [page],
          "number of original text items"
        );
      },
    },

    {
      id: "S43",
      name: "Physical page item limit plus one rejected",
      run: () => {
        const page =
          createDocumentWithItems(
            CONFIG.maximumItemsPerPage
          )[0];

        page.physicalLines![0].items.push({
          ...page.items![0],
        });

        expectPreflightFailure(
          [page],
          "number of physical text items"
        );
      },
    },

    // ---------------------------------------------
    // CUMULATIVE DOCUMENT LIMITS
    // ---------------------------------------------

    {
      id: "S44",
      name: "Exact maximum document items accepted",
      run: () => {
        expectValid(
          createDocumentWithItems(
            CONFIG.maximumItemsPerDocument
          )
        );
      },
    },

    {
      id: "S45",
      name: "Cumulative original item limit exceeded",
      run: () => {
        const pages =
          createDocumentWithItems(
            CONFIG.maximumItemsPerDocument + 1
          );

        expectPreflightFailure(
          pages,
          "document exceeds the permitted number of original text items"
        );
      },
    },

    {
      id: "S46",
      name: "Cumulative physical item limit exceeded",
      run: () => {
        const pages =
          createDocumentWithItems(
            CONFIG.maximumItemsPerDocument + 1
          );

        const last = pages[pages.length - 1];

        // Reduce only the original item collection.
        // Physical items remain above the limit.

        last.items!.pop();

        expectPreflightFailure(
          pages,
          "document exceeds the permitted number of physical text items"
        );
      },
    },

    // ---------------------------------------------
    // COMPARISON BUDGET
    // ---------------------------------------------

    {
      id: "S47",
      name: "Dense valid geometry below budget accepted",
      run: () => {
        expectValid([
          createSyntheticPage({
            itemsPerLine: 500,
          }),
        ]);
      },
    },

    {
      id: "S48",
      name: "Overlap comparison budget exhaustion rejected",
      run: () => {
        const page = createSyntheticPage({
          lineCount: 5,
          itemsPerLine: 500,
          itemWidth: 4,
          itemHeight: 10,
          horizontalGap: 4,
          verticalGap: 0,
        });

        // Keep all baselines identical so that
        // cross-line comparison cannot exit early.
        //
        // Separate rows horizontally to prevent
        // actual overlapping text.

        for (
          let index = 0;
          index < page.physicalLines!.length;
          index++
        ) {
          const line =
            page.physicalLines![index];

          const offset = index * 5000;

          line.x = line.x! + offset;

          for (const item of line.items) {
            item.x = item.x! + offset;
          }
        }

        page.width = 30000;

        const result =
          verifyPhysicalLines([page]);

        assert.equal(result.passed, false);

        assert.equal(result.pagesChecked, 1);

        assert.ok(
          result.warnings.some(
            (warning) =>
              warning.code === WORKLOAD_WARNING &&
              warning.message.includes(
                "overlap verification workload"
              )
          ),
          JSON.stringify(result.warnings)
        );

        assert.ok(
          result.warnings.length <=
            CONFIG.maximumWarnings
        );
      },
    },

    // ---------------------------------------------
    // WARNING STORAGE LIMIT
    // ---------------------------------------------

    {
      id: "S49",
      name: "Warning storage remains bounded",
      run: () => {
        const page = createSyntheticPage({
          lineCount: CONFIG.maximumWarnings + 1,
        });

        for (const line of page.physicalLines!) {
          line.source = "raw-text";
          line.text = "";
          line.items = [];
        }

        const result =
          verifyPhysicalLines([page]);

        assert.equal(result.passed, false);

        assert.equal(
          result.warnings.length,
          CONFIG.maximumWarnings
        );

        assert.equal(
          result.warnings[
            result.warnings.length - 1
          ].code,
          WORKLOAD_WARNING
        );
      },
    },

    // ---------------------------------------------
    // RELIABILITY WARNING PROPAGATION
    // ---------------------------------------------

    {
      id: "S50",
      name: "Invalid page number blocks reliability",
      run: () => {
        expectReliabilityBlocked(
          parsed,
          "INVALID_PHYSICAL_PAGE_NUMBER"
        );
      },
    },

    {
      id: "S51",
      name: "Invalid line boundary blocks reliability",
      run: () => {
        expectReliabilityBlocked(
          parsed,
          "PHYSICAL_LINE_OUT_OF_BOUNDS"
        );
      },
    },

    {
      id: "S52",
      name: "Invalid item boundary blocks reliability",
      run: () => {
        expectReliabilityBlocked(
          parsed,
          "PHYSICAL_ITEM_OUT_OF_BOUNDS"
        );
      },
    },

    {
      id: "S53",
      name: "Text inconsistency blocks reliability",
      run: () => {
        expectReliabilityBlocked(
          parsed,
          "PHYSICAL_LINE_TEXT_MISMATCH"
        );
      },
    },

    {
      id: "S54",
      name: "Cross-line overlap blocks reliability",
      run: () => {
        expectReliabilityBlocked(
          parsed,
          "CROSS_LINE_OVERLAP"
        );
      },
    },

    {
      id: "S55",
      name: "Workload failure blocks reliability",
      run: () => {
        expectReliabilityBlocked(
          parsed,
          WORKLOAD_WARNING
        );
      },
    },

    {
      id: "S56",
      name: "General physical failure blocks reliability",
      run: () => {
        expectReliabilityBlocked(
          parsed,
          "PHYSICAL_LINE_CHECK_FAILED"
        );
      },
    },

    {
      id: "S57",
      name: "Duplicate reliability warnings removed",
      run: () => {
        const warning = {
          code: WORKLOAD_WARNING,
          message: "Repeated workload warning.",
        };

        const result = assessParsingReliability({
          kind: "pdf",

          text: parsed.text,

          lines: parsed.lines,

          physicalLinesVerified: true,

          readingOrderReliable: true,

          warnings: [
            warning,
            { ...warning },
            { ...warning },
          ],
        });

        assert.equal(
          result.warnings.filter(
            (item) =>
              item.code === WORKLOAD_WARNING &&
              item.message === warning.message
          ).length,
          1
        );

        assert.equal(result.status, "uncertain");
      },
    },

    {
      id: "S58",
      name: "Unreadable status cannot become uncertain",
      run: () => {
        const result = assessParsingReliability({
          kind: "pdf",

          text: "",

          lines: [],

          physicalLinesVerified: true,

          readingOrderReliable: true,

          warnings: [
            {
              code: WORKLOAD_WARNING,
              message: "Workload exceeded.",
            },
          ],
        });

        assert.equal(
          result.status,
          "unreadable"
        );

        assert.equal(
          result.physicalLinesVerified,
          false
        );

        assert.equal(
          result.readingOrderReliable,
          false
        );
      },
    },

    {
      id: "S59",
      name: "Reading-order failure preserves physical flag",
      run: () => {
        const result = assessParsingReliability({
          kind: "pdf",

          text: parsed.text,

          lines: parsed.lines,

          physicalLinesVerified: true,

          readingOrderReliable: true,

          warnings: [
            {
              code: "READING_ORDER_UNCERTAIN",
              message: "Logical order is uncertain.",
            },
          ],
        });

        assert.equal(
          result.status,
          "uncertain"
        );

        assert.equal(
          result.readingOrderReliable,
          false
        );

        assert.equal(
          result.physicalLinesVerified,
          true
        );
      },
    },

    {
      id: "S60",
      name: "DOCX physical verification remains disabled",
      run: () => {
        const result = assessParsingReliability({
          kind: "docx",

          text: parsed.text,

          lines: parsed.lines,

          physicalLinesVerified: true,

          readingOrderReliable: true,

          warnings: [],
        });

        assert.equal(
          result.physicalLinesVerified,
          false
        );

        assert.equal(
          result.status,
          "uncertain"
        );
      },
    },

    {
      id: "S61",
      name: "Clean reliability input accepts positive flags",
      run: () => {
        const result = assessParsingReliability({
          kind: "pdf",

          text: parsed.text,

          lines: parsed.lines,

          physicalLinesVerified: true,

          readingOrderReliable: true,

          warnings: [],
        });

        assert.equal(
          result.status,
          "reliable"
        );

        assert.equal(
          result.physicalLinesVerified,
          true
        );

        assert.equal(
          result.readingOrderReliable,
          true
        );
      },
    },

    // ---------------------------------------------
    // PRODUCTION ACTIVATION SAFETY
    // ---------------------------------------------

    {
      id: "S62",
      name: "Production physical verification enabled",
      run: () => {
        assert.equal(
          parsed.reliability.physicalLinesVerified,
          true
        );
      },
    },

    {
      id: "S63",
      name: "Production reading-order verification enabled",
      run: () => {
        assert.equal(
          parsed.reliability.readingOrderReliable,
          true
        );
      },
    },
  ];
}

// =====================================================
// 7. MAIN TEST RUNNER
// =====================================================

async function main(): Promise<void> {
  console.log(
    "POSTING GLOBAL - EXTENDED PHYSICAL SAFEGUARD TESTS"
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

  const originalSnapshot =
    structuredClone(parsed);

  expectValid(parsed.pageData);

  console.log("Baseline verification: PASS");

  const tests = createTests(parsed);

  const results: TestResult[] = [];

  console.log(
    "Total safeguard tests:",
    tests.length
  );

  console.log(
    "\nVerification configuration:"
  );

  console.table(CONFIG);

  for (const test of tests) {
    console.log("\n" + "=".repeat(70));

    console.log(
      `${test.id} - ${test.name}`
    );

    console.log("=".repeat(70));

    try {
      test.run();

      results.push({
        id: test.id,
        name: test.name,
        status: "PASS",
      });

      console.log("TEST RESULT: PASS");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : String(error);

      results.push({
        id: test.id,
        name: test.name,
        status: "FAIL",
        error: message,
      });

      console.error(
        "TEST RESULT: FAIL"
      );

      console.error(message);
    }
  }

  // ---------------------------------------------
  // Ensure original parsed document is unchanged.
  // ---------------------------------------------

  let originalUnchanged = false;

  try {
    assert.deepStrictEqual(
      parsed,
      originalSnapshot
    );

    expectValid(parsed.pageData);

    originalUnchanged = true;
  } catch (error) {
    console.error(
      "Original document preservation failed:",
      error
    );
  }

  const passed = results.filter(
    (result) => result.status === "PASS"
  ).length;

  const failed = results.filter(
    (result) => result.status === "FAIL"
  ).length;

  console.log("\n" + "=".repeat(70));

  console.log(
    "FINAL EXTENDED SAFEGUARD TEST SUMMARY"
  );

  console.log("=".repeat(70));

  console.table(results);

  console.log(
    "Total tests:",
    tests.length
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
    "Original document unchanged:",
    originalUnchanged
  );

  console.log(
    "Safeguard test pass rate:",
    `${(
      (passed / tests.length) *
      100
    ).toFixed(2)}%`
  );

  if (
    failed > 0 ||
    !originalUnchanged
  ) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(
    "FATAL TEST EXECUTION ERROR:",
    error
  );

  process.exitCode = 1;
});
