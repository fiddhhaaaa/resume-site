import type {
  ParsedPage,
  ParsedLine,
  ParsedTextItem,
  PageLayout,
  ParsingWarning,
} from "./types";

import { detectPageColumns } from "./columns";

export type ReadingOrderResult = {
  lines: ParsedLine[];
  physicalLines: ParsedLine[];
  pageLayout: PageLayout;
  readingOrderReliable: boolean;
  warnings: ParsingWarning[];
};

// Normalize reconstructed text.

function normalizeText(text: string): string {
  return text
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

// Check whether an item has usable coordinates.

function hasValidCoordinates(
  item: ParsedTextItem
): boolean {
  return (
    item.x !== null &&
    item.y !== null &&
    item.width !== null &&
    item.height !== null &&
    Number.isFinite(item.x) &&
    Number.isFinite(item.y) &&
    Number.isFinite(item.width) &&
    Number.isFinite(item.height) &&
    item.width > 0 &&
    item.height > 0
  );
}

// Combine text fragments within one region.

function combineItems(
  items: ParsedTextItem[]
): string {
  const sorted = [...items].sort(
    (a, b) => (a.x ?? 0) - (b.x ?? 0)
  );

  let text = "";

  for (let i = 0; i < sorted.length; i++) {
    const current = sorted[i];

    if (i === 0) {
      text = current.text;
      continue;
    }

    const previous = sorted[i - 1];

    const previousEnd =
      (previous.x ?? 0) +
      (previous.width ?? 0);

    const gap =
      (current.x ?? 0) - previousEnd;

    const threshold = Math.max(
      0.8,
      Math.min(
        previous.height ?? 1,
        current.height ?? 1
      ) * 0.12
    );

    const needsSpace =
      gap > threshold ||
      /\s$/.test(previous.text) ||
      /^\s/.test(current.text);

    text +=
      (needsSpace ? " " : "") +
      current.text;
  }

  return normalizeText(text);
}

// Assign a text item to a column.
//
// An item crossing a column boundary
// remains unassigned.

function findItemColumn(
  item: ParsedTextItem,
  layout: PageLayout
): number | null {
  if (!hasValidCoordinates(item)) {
    return null;
  }

  const left = item.x!;
  const right = left + item.width!;

  for (const column of layout.columns) {
    if (
      left >= column.left &&
      right <= column.right
    ) {
      return column.columnIndex;
    }
  }

  return null;
}

// Reconstruct a line from items
// belonging to the same region.

function buildRegionLine(
  originalLine: ParsedLine,
  items: ParsedTextItem[],
  columnIndex: number | null,
  isFullWidth: boolean
): ParsedLine {
  const sorted = [...items].sort(
    (a, b) => (a.x ?? 0) - (b.x ?? 0)
  );

  let left = Infinity;
  let right = -Infinity;
  let height = 0;

  for (const item of sorted) {
    left = Math.min(
      left,
      item.x ?? 0
    );

    right = Math.max(
      right,
      (item.x ?? 0) +
        (item.width ?? 0)
    );

    height = Math.max(
      height,
      item.height ?? 0
    );
  }

  return {
    ...originalLine,

    text: combineItems(sorted),

    x: Number.isFinite(left)
      ? left
      : null,

    width:
      Number.isFinite(left) &&
      Number.isFinite(right)
        ? right - left
        : null,

    height,

    items: sorted,

    columnIndex,

    physicalLineNumber:
      originalLine.physicalLineNumber ??
      originalLine.lineNumber,

    isFullWidth,
  };
}

// Sort lines from top to bottom.

function sortVertically(
  lines: ParsedLine[]
): ParsedLine[] {
  return [...lines].sort(
    (a, b) =>
      (b.y ?? 0) - (a.y ?? 0) ||
      (a.x ?? 0) - (b.x ?? 0)
  );
}

// Assign reading-order positions.

function assignReadingOrder(
  lines: ParsedLine[]
): ParsedLine[] {
  return lines.map((line, index) => ({
    ...line,

    lineNumber: index + 1,

    readingOrderIndex: index,
  }));
}

// Flush a content region in
// left-to-right column order.

function flushColumnRegion(
  columnLines: Map<number, ParsedLine[]>,
  output: ParsedLine[]
): void {
  const columnIndexes = [
    ...columnLines.keys(),
  ].sort((a, b) => a - b);

  for (const columnIndex of columnIndexes) {
    const lines =
      columnLines.get(columnIndex) ?? [];

    for (const line of sortVertically(lines)) {
      output.push(line);
    }
  }

  columnLines.clear();
}

// Shared header detection thresholds.
// Preliminary values for controlled testing.

const SHARED_HEADER_CONFIG = {
  maximumHeaderRows: 8,
  maximumHeaderDepthRatio: 0.25,
  maximumCenteredOffsetRatio: 0.06,
  minimumSpanningWidthRatio: 0.5,
  minimumIndependentColumnRows: 3,
} as const;

// Identify rows containing independent
// content in multiple columns.

function isIndependentColumnRow(
  line: ParsedLine,
  layout: PageLayout
): boolean {
  if (
    line.items.length === 0 ||
    line.items.some(
      (item) => !hasValidCoordinates(item)
    )
  ) {
    return false;
  }

  const columns = new Set<number>();

  for (const item of line.items) {
    const columnIndex = findItemColumn(
      item,
      layout
    );

    if (columnIndex === null) {
      return false;
    }

    columns.add(columnIndex);
  }

  return columns.size >= 2;
}

// Check whether a row contains a
// continuous shared text region.

function isSharedHeaderRow(
  line: ParsedLine,
  pageWidth: number
): boolean {
  if (
    !line.text.trim() ||
    line.items.length === 0 ||
    line.items.some(
      (item) => !hasValidCoordinates(item)
    )
  ) {
    return false;
  }

  const items = [...line.items].sort(
    (a, b) => a.x! - b.x!
  );

  let left = Infinity;
  let right = -Infinity;

  for (const item of items) {
    left = Math.min(left, item.x!);

    right = Math.max(
      right,
      item.x! + item.width!
    );
  }

  if (left < 0 || right > pageWidth) {
    return false;
  }

  // Reject disconnected or overlapping
  // text fragments within a header row.

  for (let i = 1; i < items.length; i++) {
    const previous = items[i - 1];
    const current = items[i];

    const previousEnd =
      previous.x! + previous.width!;

    const gap =
      current.x! - previousEnd;

    const maximumGap = Math.max(
      12,
      Math.max(
        previous.height!,
        current.height!
      ) * 2
    );

    if (
      gap > maximumGap ||
      gap < -1
    ) {
      return false;
    }
  }

  const width = right - left;

  const center = (left + right) / 2;

  const centeredOffset = Math.abs(
    center - pageWidth / 2
  );

  const isCentered =
    centeredOffset <=
    pageWidth *
      SHARED_HEADER_CONFIG
        .maximumCenteredOffsetRatio;

  const isWide =
    width >=
    pageWidth *
      SHARED_HEADER_CONFIG
        .minimumSpanningWidthRatio;

  return isCentered || isWide;
}

// Identify a conservative shared header
// region above independent column content.

function detectSharedHeaderRows(
  page: ParsedPage,
  physicalLines: ParsedLine[],
  layout: PageLayout
): Set<ParsedLine> {
  const sharedRows = new Set<ParsedLine>();

  const { width, height } = page;

  if (
    width === null ||
    height === null ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    layout.kind !== "mixed" ||
    layout.columnCount === null ||
    layout.columnCount < 2
  ) {
    return sharedRows;
  }

  // Require repeated evidence of
  // independent columns.

  const independentRows =
    physicalLines.filter(
      (line) =>
        isIndependentColumnRow(
          line,
          layout
        )
    );

  if (
    independentRows.length <
    SHARED_HEADER_CONFIG
      .minimumIndependentColumnRows
  ) {
    return sharedRows;
  }

  const firstIndependentIndex =
    physicalLines.findIndex(
      (line) =>
        isIndependentColumnRow(
          line,
          layout
        )
    );

  if (firstIndependentIndex <= 0) {
    return sharedRows;
  }

  if (
    firstIndependentIndex >
    SHARED_HEADER_CONFIG
      .maximumHeaderRows
  ) {
    return sharedRows;
  }

  const candidates = physicalLines.slice(
    0,
    firstIndependentIndex
  );

  const top = candidates[0]?.y;

  if (
    top === null ||
    top === undefined ||
    !Number.isFinite(top)
  ) {
    return sharedRows;
  }

  const maximumDepth =
    height *
    SHARED_HEADER_CONFIG
      .maximumHeaderDepthRatio;

  // Every candidate must belong to
  // the same plausible shared region.

  for (const line of candidates) {
    if (
      line.y === null ||
      !Number.isFinite(line.y) ||
      top - line.y > maximumDepth ||
      !isSharedHeaderRow(line, width)
    ) {
      return new Set<ParsedLine>();
    }
  }

  // Require at least one genuine
  // boundary-crossing text item.

  const containsSpanningItem =
    candidates.some((line) =>
      line.items.some(
        (item) =>
          findItemColumn(
            item,
            layout
          ) === null
      )
    );

  if (!containsSpanningItem) {
    return sharedRows;
  }

  for (const line of candidates) {
    sharedRows.add(line);
  }

  return sharedRows;
}

// Main page reading-order reconstruction.

export function reconstructPageReadingOrder(
  page: ParsedPage
): ReadingOrderResult {
  const warnings: ParsingWarning[] = [];

  // Preserve the original physical rows.

  const physicalLines = sortVertically(
    page.physicalLines ?? page.lines
  ).map((line) => ({
    ...line,

    physicalLineNumber:
      line.physicalLineNumber ??
      line.lineNumber,
  }));

  const layout = detectPageColumns({
    ...page,
    physicalLines,
  });

  // Unknown layouts retain original rows.

  if (layout.kind === "unknown") {
    warnings.push({
      code: "COLUMN_LAYOUT_UNCERTAIN",

      message:
        `Page ${page.pageNumber} could not be classified with sufficient confidence.`,
    });

    return {
      lines: assignReadingOrder(
        physicalLines
      ),

      physicalLines,

      pageLayout: layout,

      readingOrderReliable: false,

      warnings,
    };
  }

  // Single-column pages retain
  // their original physical order.

  if (layout.columnCount === 1) {
    const lines = physicalLines.map(
      (line) => ({
        ...line,

        columnIndex: 0,

        isFullWidth: false,
      })
    );

    return {
      lines: assignReadingOrder(lines),

      physicalLines,

      pageLayout: {
        ...layout,

        readingOrderMethod:
          "physical-lines",
      },

      readingOrderReliable:
        layout.confidence === "high",

      warnings,
    };
  }

  // Reconstruct multi-column regions.

  const output: ParsedLine[] = [];

  const columnLines =
    new Map<number, ParsedLine[]>();

  let ambiguousRows = 0;

  // Identify shared content before
  // reconstructing independent columns.

  const sharedHeaderRows =
    detectSharedHeaderRows(
      page,
      physicalLines,
      layout
    );

  for (const line of physicalLines) {
    if (!line.text.trim()) {
      continue;
    }

    // Preserve verified header candidates
    // before independent column content.

    if (sharedHeaderRows.has(line)) {
      flushColumnRegion(
        columnLines,
        output
      );

      output.push(
        buildRegionLine(
          line,
          line.items,
          null,
          true
        )
      );

      continue;
    }

    if (
      line.items.length === 0 ||
      line.items.some(
        (item) => !hasValidCoordinates(item)
      )
    ) {
      ambiguousRows++;

      flushColumnRegion(
        columnLines,
        output
      );

      output.push({
        ...line,

        columnIndex: null,
      });

      continue;
    }

    const assignments = line.items.map(
      (item) => ({
        item,

        columnIndex: findItemColumn(
          item,
          layout
        ),
      })
    );

    const assigned = assignments.filter(
      (entry) => entry.columnIndex !== null
    );

    const unassigned = assignments.filter(
      (entry) => entry.columnIndex === null
    );

    // A row containing boundary-crossing
    // text is preserved as a single row.
    //
    // This may represent a spanning header,
    // but its meaning is not yet verified.

    if (unassigned.length > 0) {
      ambiguousRows++;

      flushColumnRegion(
        columnLines,
        output
      );

      output.push(
        buildRegionLine(
          line,
          line.items,
          null,
          assigned.length === 0
        )
      );

      continue;
    }

    // Separate items by column.

    const groups =
      new Map<number, ParsedTextItem[]>();

    for (const entry of assigned) {
      const columnIndex =
        entry.columnIndex!;

      const items =
        groups.get(columnIndex) ?? [];

      items.push(entry.item);

      groups.set(columnIndex, items);
    }

    // Reconstruct independent column lines.

    for (const [columnIndex, items] of groups) {
      const reconstructed =
        buildRegionLine(
          line,
          items,
          columnIndex,
          false
        );

      if (!reconstructed.text) {
        continue;
      }

      const existing =
        columnLines.get(columnIndex) ?? [];

      existing.push(reconstructed);

      columnLines.set(
        columnIndex,
        existing
      );
    }
  }

  // Flush the final content region.

  flushColumnRegion(
    columnLines,
    output
  );

  if (ambiguousRows > 0) {
    warnings.push({
      code: "AMBIGUOUS_COLUMN_ROWS",

      message:
        `Page ${page.pageNumber} contains ${ambiguousRows} rows requiring additional layout verification.`,
    });
  }

  // Verify that text fragments have not
  // been lost or duplicated.

  const originalItems =
    physicalLines.flatMap(
      (line) => line.items
    );

  const reconstructedItems =
    output.flatMap(
      (line) => line.items
    );

  const itemCounts =
    new Map<ParsedTextItem, number>();

  for (const item of originalItems) {
    itemCounts.set(
      item,
      (itemCounts.get(item) ?? 0) + 1
    );
  }

  for (const item of reconstructedItems) {
    itemCounts.set(
      item,
      (itemCounts.get(item) ?? 0) - 1
    );
  }

  const contentPreserved =
    originalItems.length ===
      reconstructedItems.length &&
    [...itemCounts.values()].every(
      (count) => count === 0
    );

  if (!contentPreserved) {
    warnings.push({
      code: "COLUMN_CONTENT_MISMATCH",

      message:
        `Page ${page.pageNumber} failed text-fragment preservation checks.`,
    });

    return {
      lines: assignReadingOrder(
        physicalLines
      ),

      physicalLines,

      pageLayout: {
        ...layout,

        readingOrderMethod: "unknown",
      },

      readingOrderReliable: false,

      warnings,
    };
  }

  return {
    lines: assignReadingOrder(output),

    physicalLines,

    pageLayout: {
      ...layout,

      readingOrderMethod: "column-aware",
    },

    readingOrderReliable:
      layout.confidence === "high" &&
      ambiguousRows === 0 &&
      contentPreserved,

    warnings,
  };
}