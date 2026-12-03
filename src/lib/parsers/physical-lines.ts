
import type {
  ParsedPage,
  ParsedLine,
  ParsedTextItem,
  ParsingWarning,
} from "./types";

// Physical verification configuration.

export const PHYSICAL_LINE_CONFIG = {
  maximumBaselineDifference: 3,
  coordinateTolerance: 0.5,
  minimumOverlapRatio: 0.6,
  pageBoundaryTolerance: 1,

  // Cross-line overlap thresholds.
  minimumCrossLineHorizontalOverlapRatio: 0.6,
  minimumCrossLineVerticalOverlapRatio: 0.6,

  // Verification workload safeguards.
  maximumPages: 20,
  maximumLinesPerPage: 1000,
  maximumItemsPerPage: 5000,
  maximumItemsPerDocument: 25000,
  maximumItemsPerLine: 500,
  maximumOverlapComparisons: 1000000,
  maximumWarnings: 100,
} as const;

export type PhysicalLineVerification = {
  passed: boolean;
  pagesChecked: number;
  linesChecked: number;
  itemsChecked: number;
  warnings: ParsingWarning[];
};

type PositionedItem = ParsedTextItem & {
  x: number;
  y: number;
  width: number;
  height: number;
};

const WORKLOAD_WARNING =
  "PHYSICAL_VERIFICATION_LIMIT_EXCEEDED";

class PhysicalVerificationLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PhysicalVerificationLimitError";
  }
}

type ComparisonBudget = {
  comparisons: number;
};

// 1. Enforce the shared comparison budget.

function consumeComparison(
  budget: ComparisonBudget
): void {
  if (
    budget.comparisons >=
    PHYSICAL_LINE_CONFIG.maximumOverlapComparisons
  ) {
    throw new PhysicalVerificationLimitError(
      "The document exceeds the permitted overlap verification workload."
    );
  }

  budget.comparisons++;
}

// 2. Validate workload before expensive operations.

function validateVerificationWorkload(
  pages: ParsedPage[]
): void {
  const config = PHYSICAL_LINE_CONFIG;

  if (pages.length > config.maximumPages) {
    throw new PhysicalVerificationLimitError(
      "The document exceeds the permitted number of PDF pages."
    );
  }

  let totalOriginalItems = 0;
  let totalPhysicalItems = 0;

  for (const page of pages) {
    const originalCount =
      page.items?.length ?? 0;

    const lines = page.physicalLines ?? [];

    if (
      originalCount >
      config.maximumItemsPerPage
    ) {
      throw new PhysicalVerificationLimitError(
        "A PDF page exceeds the permitted number of original text items."
      );
    }

    if (
      lines.length >
      config.maximumLinesPerPage
    ) {
      throw new PhysicalVerificationLimitError(
        "A PDF page exceeds the permitted number of physical lines."
      );
    }

    totalOriginalItems += originalCount;

    if (
      totalOriginalItems >
      config.maximumItemsPerDocument
    ) {
      throw new PhysicalVerificationLimitError(
        "The document exceeds the permitted number of original text items."
      );
    }

    let pagePhysicalItems = 0;

    for (const line of lines) {
      const itemCount = line.items.length;

      if (
        itemCount >
        config.maximumItemsPerLine
      ) {
        throw new PhysicalVerificationLimitError(
          "A physical line exceeds the permitted number of text fragments."
        );
      }

      pagePhysicalItems += itemCount;
      totalPhysicalItems += itemCount;

      if (
        pagePhysicalItems >
        config.maximumItemsPerPage
      ) {
        throw new PhysicalVerificationLimitError(
          "A PDF page exceeds the permitted number of physical text items."
        );
      }

      if (
        totalPhysicalItems >
        config.maximumItemsPerDocument
      ) {
        throw new PhysicalVerificationLimitError(
          "The document exceeds the permitted number of physical text items."
        );
      }
    }
  }
}

// 3. Validate numeric coordinates.

function isFiniteNumber(
  value: unknown
): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value)
  );
}

// 4. Validate page dimensions.

function hasValidPageDimensions(
  page: ParsedPage
): boolean {
  return (
    isFiniteNumber(page.width) &&
    isFiniteNumber(page.height) &&
    page.width > 0 &&
    page.height > 0
  );
}

// 5. Validate sequential page numbering.

function hasValidPageNumber(
  page: ParsedPage,
  expectedPageNumber: number
): boolean {
  return (
    Number.isInteger(page.pageNumber) &&
    page.pageNumber > 0 &&
    page.pageNumber === expectedPageNumber
  );
}

// 6. Validate text item coordinates.

function hasValidItemCoordinates(
  item: ParsedTextItem
): item is PositionedItem {
  return (
    isFiniteNumber(item.x) &&
    isFiniteNumber(item.y) &&
    isFiniteNumber(item.width) &&
    isFiniteNumber(item.height) &&
    item.width > 0 &&
    item.height > 0
  );
}

// 7. Validate physical line coordinates.

function hasValidLineCoordinates(
  line: ParsedLine
): boolean {
  return (
    isFiniteNumber(line.x) &&
    isFiniteNumber(line.y) &&
    isFiniteNumber(line.width) &&
    isFiniteNumber(line.height) &&
    line.width > 0 &&
    line.height > 0
  );
}

// 8. Validate page boundaries.
//
// PDF text coordinates represent baselines,
// not exact rendered glyph boundaries.

function isWithinPageBoundaries(
  x: number,
  y: number,
  width: number,
  height: number,
  page: ParsedPage
): boolean {
  if (!hasValidPageDimensions(page)) {
    return false;
  }

  if (
    !isFiniteNumber(x) ||
    !isFiniteNumber(y) ||
    !isFiniteNumber(width) ||
    !isFiniteNumber(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return false;
  }

  const pageWidth = page.width!;
  const pageHeight = page.height!;

  const tolerance =
    PHYSICAL_LINE_CONFIG.pageBoundaryTolerance;

  const right = x + width;

  if (!Number.isFinite(right)) {
    return false;
  }

  const horizontalValid =
    x >= -tolerance &&
    x <= pageWidth + tolerance &&
    right <= pageWidth + tolerance;

  const verticalValid =
    y >= -tolerance &&
    y <= pageHeight + tolerance;

  const heightValid =
    height <= pageHeight + tolerance;

  return (
    horizontalValid &&
    verticalValid &&
    heightValid
  );
}

// 9. Validate individual item boundaries.

function verifyItemPageBoundaries(
  item: PositionedItem,
  page: ParsedPage
): boolean {
  return isWithinPageBoundaries(
    item.x,
    item.y,
    item.width,
    item.height,
    page
  );
}

// 10. Validate physical line boundaries.

function verifyLinePageBoundaries(
  line: ParsedLine,
  page: ParsedPage
): boolean {
  if (!hasValidLineCoordinates(line)) {
    return false;
  }

  return isWithinPageBoundaries(
    line.x!,
    line.y!,
    line.width!,
    line.height!,
    page
  );
}

// 11. Compare coordinate values.

function approximatelyEqual(
  first: number,
  second: number
): boolean {
  return (
    Math.abs(first - second) <=
    PHYSICAL_LINE_CONFIG.coordinateTolerance
  );
}

// 12. Validate original text item preservation.

function verifyItemPreservation(
  originalItems: ParsedTextItem[],
  physicalItems: ParsedTextItem[]
): boolean {
  if (
    originalItems.length !==
    physicalItems.length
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

  for (const item of physicalItems) {
    counts.set(
      item,
      (counts.get(item) ?? 0) - 1
    );
  }

  return [...counts.values()].every(
    (count) => count === 0
  );
}

// 13. Validate horizontal item ordering.

function verifyHorizontalOrder(
  items: PositionedItem[]
): boolean {
  for (let i = 1; i < items.length; i++) {
    const previous = items[i - 1];
    const current = items[i];

    if (
      current.x <
      previous.x -
        PHYSICAL_LINE_CONFIG.coordinateTolerance
    ) {
      return false;
    }
  }

  return true;
}

// 14. Normalize horizontal whitespace.
//
// Preserve meaningful characters,
// punctuation, capitalization and
// word boundaries.

function normalizeLineText(
  text: string
): string {
  return text
    .replace(/[^\S\r\n\u2028\u2029]+/g, " ")
    .trim();
}

// 15. Verify reconstructed line text.

function verifyLineText(
  line: ParsedLine,
  items: PositionedItem[]
): boolean {
  if (
    items.length === 0 ||
    items.length !== line.items.length
  ) {
    return false;
  }

  const sorted = [...items].sort(
    (a, b) => a.x - b.x
  );

  let expected = sorted[0].text;

  for (let i = 1; i < sorted.length; i++) {
    const previous = sorted[i - 1];
    const current = sorted[i];

    const gap =
      current.x -
      (previous.x + previous.width);

    const threshold = Math.max(
      0.8,
      Math.min(
        previous.height,
        current.height
      ) * 0.12
    );

    const needsSpace =
      gap > threshold ||
      /\s$/.test(previous.text) ||
      /^\s/.test(current.text);

    expected +=
      (needsSpace ? " " : "") +
      current.text;
  }

  return (
    normalizeLineText(line.text) ===
    normalizeLineText(expected)
  );
}

// 16. Detect same-line overlap.
//
// Every inner-loop iteration consumes
// the shared document comparison budget.

function hasOverlappingItems(
  items: PositionedItem[],
  budget: ComparisonBudget
): boolean {
  const sorted = [...items].sort(
    (a, b) => a.x - b.x
  );

  for (let i = 0; i < sorted.length; i++) {
    const first = sorted[i];

    const firstRight =
      first.x + first.width;

    for (
      let j = i + 1;
      j < sorted.length;
      j++
    ) {
      consumeComparison(budget);

      const second = sorted[j];

      if (second.x >= firstRight) {
        break;
      }

      const secondRight =
        second.x + second.width;

      const overlap =
        Math.min(
          firstRight,
          secondRight
        ) -
        Math.max(
          first.x,
          second.x
        );

      if (overlap <= 0) {
        continue;
      }

      const smallerWidth = Math.min(
        first.width,
        second.width
      );

      const overlapRatio =
        overlap / smallerWidth;

      if (
        overlapRatio >=
        PHYSICAL_LINE_CONFIG.minimumOverlapRatio
      ) {
        return true;
      }
    }
  }

  return false;
}

// 17. Detect cross-line overlap.
//
// PDF text heights are approximate.
// This detects suspicious geometry,
// not exact rendered glyph collisions.

function hasCrossLineOverlap(
  lines: ParsedLine[],
  budget: ComparisonBudget
): boolean {
  const positionedItems: {
    item: PositionedItem;
    lineIndex: number;
  }[] = [];

  for (
    let lineIndex = 0;
    lineIndex < lines.length;
    lineIndex++
  ) {
    for (const item of lines[lineIndex].items) {
      if (hasValidItemCoordinates(item)) {
        positionedItems.push({
          item,
          lineIndex,
        });
      }
    }
  }

  positionedItems.sort(
    (a, b) => a.item.y - b.item.y
  );

  for (
    let i = 0;
    i < positionedItems.length;
    i++
  ) {
    const first = positionedItems[i];

    const firstTop =
      first.item.y + first.item.height;

    const firstRight =
      first.item.x + first.item.width;

    for (
      let j = i + 1;
      j < positionedItems.length;
      j++
    ) {
      consumeComparison(budget);

      const second = positionedItems[j];

      if (second.item.y >= firstTop) {
        break;
      }

      // Same-line overlap is checked separately.

      if (
        first.lineIndex === second.lineIndex
      ) {
        continue;
      }

      const secondTop =
        second.item.y + second.item.height;

      const secondRight =
        second.item.x + second.item.width;

      const horizontalOverlap =
        Math.min(
          firstRight,
          secondRight
        ) -
        Math.max(
          first.item.x,
          second.item.x
        );

      if (horizontalOverlap <= 0) {
        continue;
      }

      const horizontalRatio =
        horizontalOverlap /
        Math.min(
          first.item.width,
          second.item.width
        );

      if (
        horizontalRatio <
        PHYSICAL_LINE_CONFIG
          .minimumCrossLineHorizontalOverlapRatio
      ) {
        continue;
      }

      const verticalOverlap =
        Math.min(
          firstTop,
          secondTop
        ) -
        Math.max(
          first.item.y,
          second.item.y
        );

      if (verticalOverlap <= 0) {
        continue;
      }

      const verticalRatio =
        verticalOverlap /
        Math.min(
          first.item.height,
          second.item.height
        );

      if (
        verticalRatio >=
        PHYSICAL_LINE_CONFIG
          .minimumCrossLineVerticalOverlapRatio
      ) {
        return true;
      }
    }
  }

  return false;
}

// 18. Validate line bounding boxes.

function verifyLineBounds(
  line: ParsedLine,
  items: PositionedItem[]
): boolean {
  if (
    !hasValidLineCoordinates(line) ||
    items.length === 0
  ) {
    return false;
  }

  let left = Infinity;
  let right = -Infinity;
  let maximumHeight = 0;
  let maximumY = -Infinity;

  for (const item of items) {
    left = Math.min(
      left,
      item.x
    );

    right = Math.max(
      right,
      item.x + item.width
    );

    maximumHeight = Math.max(
      maximumHeight,
      item.height
    );

    maximumY = Math.max(
      maximumY,
      item.y
    );
  }

  return (
    approximatelyEqual(
      line.x!,
      left
    ) &&
    approximatelyEqual(
      line.width!,
      right - left
    ) &&
    approximatelyEqual(
      line.height!,
      maximumHeight
    ) &&
    approximatelyEqual(
      line.y!,
      maximumY
    )
  );
}

// 19. Main physical line verification.
//
// Workload limits are enforced before
// expensive verification operations.
//
// This verifies extraction and coordinate
// consistency, not rendered visual accuracy.

export function verifyPhysicalLines(
  pages: ParsedPage[]
): PhysicalLineVerification {
  const warnings: ParsingWarning[] = [];

  let pagesChecked = 0;
  let linesChecked = 0;
  let itemsChecked = 0;

  // One shared comparison budget
  // for the entire document.

  const budget: ComparisonBudget = {
    comparisons: 0,
  };

  function warn(
    code: string,
    message: string
  ): void {
    // Reserve the final warning slot
    // for the workload limit warning.

    if (
      warnings.length >=
      PHYSICAL_LINE_CONFIG.maximumWarnings - 1
    ) {
      throw new PhysicalVerificationLimitError(
        "The document contains too many physical verification problems."
      );
    }

    warnings.push({
      code,
      message,
    });
  }

  try {
    // Reject excessive workloads before
    // beginning physical verification.

    validateVerificationWorkload(pages);

    if (pages.length === 0) {
      warn(
        "PHYSICAL_PAGES_MISSING",
        "No PDF pages were available for physical line verification."
      );
    }

    for (
      let pageIndex = 0;
      pageIndex < pages.length;
      pageIndex++
    ) {
      const page = pages[pageIndex];

      pagesChecked++;

      const expectedPageNumber =
        pageIndex + 1;

      const pageLabel =
        `Page ${expectedPageNumber}`;

      // Validate page numbering.

      if (
        !hasValidPageNumber(
          page,
          expectedPageNumber
        )
      ) {
        warn(
          "INVALID_PHYSICAL_PAGE_NUMBER",
          `${pageLabel} has invalid or inconsistent page numbering. Expected ${expectedPageNumber}, received ${page.pageNumber}.`
        );
      }

      // Validate page dimensions.

      if (!hasValidPageDimensions(page)) {
        warn(
          "INVALID_PAGE_DIMENSIONS",
          `${pageLabel} has invalid page dimensions.`
        );

        continue;
      }

      // Require original extracted items.

      if (
        !page.items ||
        page.items.length === 0
      ) {
        warn(
          "PHYSICAL_ITEMS_MISSING",
          `${pageLabel} has no original extracted text items.`
        );

        continue;
      }

      // Require preserved physical rows.

      const physicalLines =
        page.physicalLines;

      if (
        !physicalLines ||
        physicalLines.length === 0
      ) {
        warn(
          "PHYSICAL_LINES_MISSING",
          `${pageLabel} has no preserved physical text rows.`
        );

        continue;
      }

      const physicalItems: ParsedTextItem[] = [];

      let previousY = Infinity;

      for (
        let index = 0;
        index < physicalLines.length;
        index++
      ) {
        const line = physicalLines[index];

        linesChecked++;

        const lineLabel =
          `${pageLabel}, line ${index + 1}`;

        // Validate line source.

        if (line.source !== "pdf-coordinates") {
          warn(
            "INVALID_PHYSICAL_LINE_SOURCE",
            `${lineLabel} does not originate from PDF coordinates.`
          );
        }

        // Validate page association.

        if (line.page !== page.pageNumber) {
          warn(
            "PHYSICAL_LINE_PAGE_MISMATCH",
            `${lineLabel} has an incorrect page association.`
          );
        }

        // Validate sequential line numbering.

        if (
          line.lineNumber !== index + 1 ||
          (
            line.physicalLineNumber !== undefined &&
            line.physicalLineNumber !== index + 1
          )
        ) {
          warn(
            "INVALID_PHYSICAL_LINE_NUMBER",
            `${lineLabel} has inconsistent physical line numbering.`
          );
        }

        // Validate line coordinates.

        if (!hasValidLineCoordinates(line)) {
          warn(
            "INVALID_PHYSICAL_LINE_COORDINATES",
            `${lineLabel} contains invalid coordinates.`
          );
        } else if (
          !verifyLinePageBoundaries(
            line,
            page
          )
        ) {
          warn(
            "PHYSICAL_LINE_OUT_OF_BOUNDS",
            `${lineLabel} has coordinates outside the permitted page boundaries.`
          );
        }

        // Validate vertical ordering.

        if (isFiniteNumber(line.y)) {
          if (
            line.y >
            previousY +
              PHYSICAL_LINE_CONFIG.coordinateTolerance
          ) {
            warn(
              "INVALID_PHYSICAL_LINE_ORDER",
              `${lineLabel} is not in top-to-bottom order.`
            );
          }

          previousY = line.y;
        }

        // Validate line content.

        if (
          !line.text.trim() ||
          line.items.length === 0
        ) {
          warn(
            "EMPTY_PHYSICAL_LINE",
            `${lineLabel} contains no usable text.`
          );
        }

        const validItems: PositionedItem[] = [];

        for (const item of line.items) {
          itemsChecked++;

          physicalItems.push(item);

          // Validate item coordinates.

          if (!hasValidItemCoordinates(item)) {
            warn(
              "INVALID_PHYSICAL_ITEM_COORDINATES",
              `${lineLabel} contains a text item with invalid coordinates.`
            );

            continue;
          }

          validItems.push(item);

          // Validate item page boundaries.

          if (
            !verifyItemPageBoundaries(
              item,
              page
            )
          ) {
            warn(
              "PHYSICAL_ITEM_OUT_OF_BOUNDS",
              `${lineLabel} contains a text item outside the permitted page boundaries.`
            );
          }

          // Validate item page association.

          if (item.page !== page.pageNumber) {
            warn(
              "PHYSICAL_ITEM_PAGE_MISMATCH",
              `${lineLabel} contains an item from an incorrect page.`
            );
          }

          // Validate item content.

          if (!item.text.trim()) {
            warn(
              "EMPTY_PHYSICAL_ITEM",
              `${lineLabel} contains an empty text item.`
            );
          }

          // Validate baseline consistency.

          if (
            isFiniteNumber(line.y) &&
            Math.abs(item.y - line.y) >
              PHYSICAL_LINE_CONFIG.maximumBaselineDifference
          ) {
            warn(
              "PHYSICAL_BASELINE_MISMATCH",
              `${lineLabel} contains text items with inconsistent baselines.`
            );
          }
        }

        // Validate horizontal ordering.

        if (!verifyHorizontalOrder(validItems)) {
          warn(
            "INVALID_HORIZONTAL_ITEM_ORDER",
            `${lineLabel} contains incorrectly ordered text fragments.`
          );
        }

        // Validate reconstructed text.

        if (
          !verifyLineText(
            line,
            validItems
          )
        ) {
          warn(
            "PHYSICAL_LINE_TEXT_MISMATCH",
            `${lineLabel} contains reconstructed text inconsistent with its original text items.`
          );
        }

        // Validate line bounding box.

        if (
          !verifyLineBounds(
            line,
            validItems
          )
        ) {
          warn(
            "PHYSICAL_LINE_BOUNDS_MISMATCH",
            `${lineLabel} has an inconsistent bounding box.`
          );
        }

        // Detect same-line overlap using
        // the shared comparison budget.

        if (
          hasOverlappingItems(
            validItems,
            budget
          )
        ) {
          warn(
            "OVERLAPPING_TEXT",
            `${lineLabel} contains substantially overlapping text fragments.`
          );
        }
      }

      // Detect cross-line overlap using
      // the same document comparison budget.

      if (
        hasCrossLineOverlap(
          physicalLines,
          budget
        )
      ) {
        warn(
          "CROSS_LINE_OVERLAP",
          `${pageLabel} contains substantial overlap between text fragments on different physical lines.`
        );
      }

      // Verify original text item preservation.

      if (
        !verifyItemPreservation(
          page.items,
          physicalItems
        )
      ) {
        warn(
          "PHYSICAL_ITEM_PRESERVATION_FAILED",
          `${pageLabel} contains missing or duplicated physical text items.`
        );
      }
    }
  } catch (error) {
    // Only handle known workload limit errors.
    // Unexpected errors must not be hidden.

    if (
      !(error instanceof PhysicalVerificationLimitError)
    ) {
      throw error;
    }

    warnings.push({
      code: WORKLOAD_WARNING,
      message: error.message,
    });

    // Never report successful verification
    // when the workload was interrupted.

    return {
      passed: false,
      pagesChecked,
      linesChecked,
      itemsChecked,
      warnings,
    };
  }

  return {
    passed:
      pagesChecked > 0 &&
      linesChecked > 0 &&
      itemsChecked > 0 &&
      warnings.length === 0,

    pagesChecked,
    linesChecked,
    itemsChecked,
    warnings,
  };
}
