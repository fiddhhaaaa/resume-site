
import type {
  ParsedPage,
  ParsedTextItem,
  DetailedLayout,
  LayoutFeature,
  ParsingWarning,
  PageLayoutKind,
} from "./types";

import { detectPageColumns } from "./columns";

import {
  verifyPhysicalLines,
} from "./physical-lines";

type HorizontalRange = {
  start: number;
  end: number;
};

export type PdfLayoutAnalysis = {
  twoColumns: boolean;

  layoutKind: PageLayoutKind;

  columnCount: number | null;

  detailedLayout: DetailedLayout;

  readingOrderReliable: boolean;

  physicalLinesVerified: boolean;

  physicalLineCandidate: boolean;

  warnings: ParsingWarning[];
};

// Preliminary layout thresholds.

const LAYOUT_CONFIG = {
  minimumOverlapRatio: 0.6,
} as const;

// 1. Standardized layout feature result.

function feature(
  count: number | null
): LayoutFeature {
  if (count === null) {
    return {
      status: "unknown",
      count: null,
    };
  }

  return {
    status:
      count > 0
        ? "detected"
        : "not-detected",

    count,
  };
}

// 2. Convert text fragments into
// horizontal coordinate ranges.

function getHorizontalRanges(
  items: ParsedTextItem[]
): HorizontalRange[] {
  const ranges: HorizontalRange[] = [];

  for (const item of items) {
    if (
      item.x === null ||
      item.width === null ||
      !Number.isFinite(item.x) ||
      !Number.isFinite(item.width) ||
      item.width <= 0 ||
      !item.text.trim()
    ) {
      continue;
    }

    ranges.push({
      start: item.x,

      end: item.x + item.width,
    });
  }

  return ranges.sort(
    (a, b) => a.start - b.start
  );
}

// 3. Detect possible overlapping text.
//
// Always use original physical rows,
// not reconstructed reading-order lines.

export function detectOverlappingText(
  page: ParsedPage
): number {
  let overlaps = 0;

  const physicalLines =
    page.physicalLines ?? page.lines;

  for (const line of physicalLines) {
    const ranges = getHorizontalRanges(
      line.items
    );

    for (
      let i = 1;
      i < ranges.length;
      i++
    ) {
      const previous = ranges[i - 1];
      const current = ranges[i];

      const overlap =
        Math.min(
          previous.end,
          current.end
        ) -
        Math.max(
          previous.start,
          current.start
        );

      if (overlap <= 0) {
        continue;
      }

      const smallerWidth = Math.min(
        previous.end - previous.start,

        current.end - current.start
      );

      if (smallerWidth <= 0) {
        continue;
      }

      const ratio =
        overlap / smallerWidth;

      if (
        ratio >=
        LAYOUT_CONFIG.minimumOverlapRatio
      ) {
        overlaps++;
      }
    }
  }

  return overlaps;
}

// 4. Maintain compatibility with the
// previous column detection function.
//
// Use the new column detection metadata.

export function detectPdfColumns(
  page: ParsedPage
): boolean | null {
  const layout =
    page.pageLayout ??
    detectPageColumns(page);

  if (
    layout.kind === "unknown" ||
    layout.columnCount === null
  ) {
    return null;
  }

  return layout.columnCount > 1;
}

// 5. Physical line verification.
//
// Maintain compatibility with existing
// parser tests and other callers.
//
// Physical verification is independent
// of logical reading order.

export function verifyPdfPhysicalLines(
  pages: ParsedPage[],
  _readingOrderReliable?: boolean
): boolean {
  return verifyPhysicalLines(pages).passed;
}

// 6. Analyze complete PDF layout.

export function analyzePdfLayout(
  pages: ParsedPage[],

  extractionWarnings: ParsingWarning[] = [],

  reconstructedReadingOrderReliable = false
): PdfLayoutAnalysis {
  const warnings: ParsingWarning[] = [];

  let maximumColumnCount = 0;

  let unknownColumnLayout = false;

  let hasSingleColumnPage = false;

  let hasMultiColumnPage = false;

  let hasMixedLayout = false;

  let totalOverlaps = 0;

  const detectedColumnCounts =
    new Set<number>();

  // Step 1:
  // Analyze existing page layout metadata.

  for (const page of pages) {
    const pageLayout =
      page.pageLayout ??
      detectPageColumns(page);

    if (
      pageLayout.kind === "unknown" ||
      pageLayout.columnCount === null
    ) {
      unknownColumnLayout = true;
    } else {
      maximumColumnCount = Math.max(
        maximumColumnCount,

        pageLayout.columnCount
      );

      detectedColumnCounts.add(
        pageLayout.columnCount
      );

      if (pageLayout.columnCount === 1) {
        hasSingleColumnPage = true;
      }

      if (pageLayout.columnCount > 1) {
        hasMultiColumnPage = true;

        warnings.push({
          code: "POSSIBLE_MULTI_COLUMN_LAYOUT",

          message:
            `Page ${page.pageNumber} may contain ${pageLayout.columnCount} columns.`,
        });
      }

      if (pageLayout.kind === "mixed") {
        hasMixedLayout = true;
      }
    }

    // Step 2:
    // Detect possible overlapping content.

    const overlaps =
      detectOverlappingText(page);

    totalOverlaps += overlaps;

    if (overlaps > 0) {
      warnings.push({
        code: "OVERLAPPING_TEXT",

        message:
          `Page ${page.pageNumber} contains overlapping text fragments that may affect extraction.`,
      });
    }
  }

  // Step 3:
  // Determine document-level layout.

  let layoutKind: PageLayoutKind =
    "unknown";

  let columnCount: number | null = null;

  if (
    pages.length > 0 &&
    !unknownColumnLayout &&
    maximumColumnCount > 0
  ) {
    columnCount = maximumColumnCount;

    if (
      hasMixedLayout ||
      detectedColumnCounts.size > 1 ||
      (
        hasSingleColumnPage &&
        hasMultiColumnPage
      )
    ) {
      layoutKind = "mixed";
    } else if (hasMultiColumnPage) {
      layoutKind = "multi-column";
    } else if (hasSingleColumnPage) {
      layoutKind = "single-column";
    }
  }

  if (
    unknownColumnLayout ||
    pages.length === 0
  ) {
    warnings.push({
      code: "COLUMN_LAYOUT_UNCERTAIN",

      message:
        "The column layout could not be determined for one or more pages.",
    });
  }

  // Legacy compatibility:
  // true indicates a detected candidate
  // containing two or more columns.

  const twoColumns =
    hasMultiColumnPage;

  // Step 4:
  // Independently verify original
  // physical PDF rows.
  //
  // Use the tested physical verification
  // module instead of the older
  // coordinate-only verification.

  const physicalVerification =
    verifyPhysicalLines(pages);

  const physicalLineCandidate =
    physicalVerification.passed;

  // Preserve detailed verification warnings.

  warnings.push(
    ...physicalVerification.warnings
  );

  // Add a standardized failure warning
  // for the reliability assessment.

  if (!physicalLineCandidate) {
    warnings.push({
      code: "PHYSICAL_LINE_CHECK_FAILED",

      message:
        "The original PDF rows did not pass physical line consistency checks.",
    });
  }

  // Step 5:
  // Identify actual extraction risks.
  //
  // Multi-column formatting alone is
  // not an extraction failure.

  const blockingWarnings = new Set([
    "ROTATED_TEXT",
    "ROTATED_PAGE",
    "PAGE_WITHOUT_TEXT",
    "AMBIGUOUS_COLUMN_ROWS",
    "COLUMN_CONTENT_MISMATCH",
    "OVERLAPPING_TEXT",
  ]);

  const hasExtractionProblems =
    extractionWarnings.some(
      (warning) =>
        blockingWarnings.has(
          warning.code
        )
    );

  // Step 6:
  // Assess reading-order reliability.
  //
  // Do not automatically reject
  // multi-column documents.
  //
  // Physical consistency is necessary
  // but not sufficient to establish
  // reliable logical reading order.

  const readingOrderReliable =
    pages.length > 0 &&
    reconstructedReadingOrderReliable &&
    physicalLineCandidate &&
    !unknownColumnLayout &&
    totalOverlaps === 0 &&
    !hasExtractionProblems;

  if (!readingOrderReliable) {
    warnings.push({
      code: "READING_ORDER_UNCERTAIN",

      message:
        "The document reading order could not be established with sufficient confidence.",
    });
  }

  // Step 7:
  // Return standardized layout features.
  //
  // Low-confidence column candidates
  // must not trigger confirmed penalties.

  const layoutClassificationVerified =
    pages.length > 0 &&
    !unknownColumnLayout &&
    pages.every(
      (page) =>
        page.pageLayout?.confidence === "high"
    );

  const detailedLayout: DetailedLayout = {
    columns:
      !layoutClassificationVerified ||
      columnCount === null
        ? feature(null)
        : feature(
            columnCount > 1
              ? columnCount
              : 0
          ),

    // PDF text coordinates alone cannot
    // establish these features reliably.

    tables: feature(null),

    textBoxes: feature(null),

    images: feature(null),
  };

  // Step 8:
  // Return complete layout analysis.

  return {
    twoColumns,

    layoutKind,

    columnCount,

    detailedLayout,

    readingOrderReliable,

    physicalLineCandidate,

    // Physical consistency verification
    // is now integrated.
    //
    // Production activation remains
    // disabled until the next
    // reliability validation step.
    //
    // Internal coordinate consistency
    // does not independently prove
    // rendered visual accuracy.

    physicalLinesVerified:
        physicalVerification.passed &&
        !hasExtractionProblems,

    warnings,
  };
}
