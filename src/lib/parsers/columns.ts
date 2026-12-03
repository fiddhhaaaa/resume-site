import type {
  ParsedPage,
  ParsedLine,
  ColumnRegion,
  PageLayout,
} from "./types";

// Preliminary detection thresholds.
// These will be calibrated using test resumes.

const COLUMN_CONFIG = {
  minimumLines: 8,
  minimumSupportingRows: 5,
  minimumEvidenceRatio: 0.3,

  minimumGapRatio: 0.035,
  minimumColumnWidthRatio: 0.15,

  minimumSideCharacters: 15,
  minimumSideWords: 3,

  maximumCrossingRatio: 0.2,

  // Spatial detection thresholds.
  minimumSpatialRowsPerSide: 5,
  minimumVerticalOverlapRatio: 0.6,
  minimumSpatialEvidenceRatio: 0.35,
  minimumVerticalSpanRatio: 0.12,

  maximumColumns: 3,
} as const;

type TextRange = {
  left: number;
  right: number;
  text: string;
};

type BoundaryCandidate = {
  x: number;
  supportingRows: number;
  crossingRows: number;
  score: number;
};

type SpatialRow = {
  y: number;
  ranges: TextRange[];
};

// 1. Extract horizontal text ranges.

function getTextRanges(
  line: ParsedLine
): TextRange[] {
  const ranges: TextRange[] = [];

  for (const item of line.items) {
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
      left: item.x,
      right: item.x + item.width,
      text: item.text.trim(),
    });
  }

  return ranges.sort(
    (a, b) => a.left - b.left
  );
}

// 2. Check for substantial content.
//
// Short dates and isolated labels should
// not independently establish a column.

function hasSubstantialContent(
  ranges: TextRange[]
): boolean {
  const text = ranges
    .map((range) => range.text)
    .join(" ")
    .trim();

  const words =
    text.match(/[\p{L}]+/gu) ?? [];

  const characters =
    text.replace(/\s/g, "").length;

  return (
    characters >=
      COLUMN_CONFIG.minimumSideCharacters &&
    words.length >=
      COLUMN_CONFIG.minimumSideWords
  );
}

// 3. Evaluate an aligned column boundary.

function evaluateBoundary(
  rows: TextRange[][],
  boundary: number,
  minimumGap: number
): BoundaryCandidate | null {
  let supportingRows = 0;
  let crossingRows = 0;

  const halfGap = minimumGap / 2;

  for (const ranges of rows) {
    const leftRanges = ranges.filter(
      (range) =>
        range.right <= boundary - halfGap
    );

    const rightRanges = ranges.filter(
      (range) =>
        range.left >= boundary + halfGap
    );

    const crossesBoundary = ranges.some(
      (range) =>
        range.left < boundary + halfGap &&
        range.right > boundary - halfGap
    );

    if (crossesBoundary) {
      crossingRows++;
      continue;
    }

    if (
      hasSubstantialContent(leftRanges) &&
      hasSubstantialContent(rightRanges)
    ) {
      supportingRows++;
    }
  }

  const evidenceRatio =
    supportingRows / rows.length;

  const crossingRatio =
    crossingRows / rows.length;

  if (
    supportingRows <
      COLUMN_CONFIG.minimumSupportingRows ||
    evidenceRatio <
      COLUMN_CONFIG.minimumEvidenceRatio ||
    crossingRatio >
      COLUMN_CONFIG.maximumCrossingRatio
  ) {
    return null;
  }

  return {
    x: boundary,
    supportingRows,
    crossingRows,

    score:
      supportingRows -
      crossingRows * 2,
  };
}

// 4. Find aligned column boundaries.

function findColumnBoundaries(
  rows: TextRange[][],
  pageWidth: number
): BoundaryCandidate[] {
  const candidates: BoundaryCandidate[] = [];

  const minimumGap =
    pageWidth *
    COLUMN_CONFIG.minimumGapRatio;

  const minimumColumnWidth =
    pageWidth *
    COLUMN_CONFIG.minimumColumnWidthRatio;

  const step = Math.max(
    1,
    pageWidth / 300
  );

  for (
    let x = minimumColumnWidth;
    x <= pageWidth - minimumColumnWidth;
    x += step
  ) {
    const candidate = evaluateBoundary(
      rows,
      x,
      minimumGap
    );

    if (candidate) {
      candidates.push(candidate);
    }
  }

  return candidates.sort(
    (a, b) =>
      b.score - a.score ||
      b.supportingRows - a.supportingRows ||
      a.x - b.x
  );
}

// 5. Extract spatial rows.
//
// Spatial detection does not require
// matching text baselines.

function getSpatialRows(
  lines: ParsedLine[]
): SpatialRow[] {
  const rows: SpatialRow[] = [];

  for (const line of lines) {
    if (
      line.y === null ||
      !Number.isFinite(line.y)
    ) {
      continue;
    }

    const ranges = getTextRanges(line);

    if (ranges.length === 0) {
      continue;
    }

    rows.push({
      y: line.y,
      ranges,
    });
  }

  return rows;
}

// 6. Calculate vertical content coverage.

function getVerticalSpan(
  positions: number[]
): {
  top: number;
  bottom: number;
  span: number;
} {
  let top = -Infinity;
  let bottom = Infinity;

  for (const position of positions) {
    top = Math.max(top, position);
    bottom = Math.min(bottom, position);
  }

  return {
    top,
    bottom,
    span: top - bottom,
  };
}

// 7. Evaluate a spatial column boundary.

function evaluateSpatialBoundary(
  rows: SpatialRow[],
  boundary: number,
  minimumGap: number,
  pageHeight: number
): BoundaryCandidate | null {
  const leftPositions: number[] = [];
  const rightPositions: number[] = [];

  let crossingRows = 0;

  const halfGap = minimumGap / 2;

  for (const row of rows) {
    const leftRanges = row.ranges.filter(
      (range) =>
        range.right <= boundary - halfGap
    );

    const rightRanges = row.ranges.filter(
      (range) =>
        range.left >= boundary + halfGap
    );

    const crossesBoundary = row.ranges.some(
      (range) =>
        range.left < boundary + halfGap &&
        range.right > boundary - halfGap
    );

    if (crossesBoundary) {
      crossingRows++;
      continue;
    }

    if (hasSubstantialContent(leftRanges)) {
      leftPositions.push(row.y);
    }

    if (hasSubstantialContent(rightRanges)) {
      rightPositions.push(row.y);
    }
  }

  // Both sides must contain repeated,
  // substantial text content.

  if (
    leftPositions.length <
      COLUMN_CONFIG.minimumSpatialRowsPerSide ||
    rightPositions.length <
      COLUMN_CONFIG.minimumSpatialRowsPerSide
  ) {
    return null;
  }

  const crossingRatio =
    crossingRows / rows.length;

  if (
    crossingRatio >
    COLUMN_CONFIG.maximumCrossingRatio
  ) {
    return null;
  }

  const leftSpan =
    getVerticalSpan(leftPositions);

  const rightSpan =
    getVerticalSpan(rightPositions);

  const minimumVerticalSpan =
    pageHeight *
    COLUMN_CONFIG.minimumVerticalSpanRatio;

  // Reject isolated text clusters.

  if (
    leftSpan.span < minimumVerticalSpan ||
    rightSpan.span < minimumVerticalSpan
  ) {
    return null;
  }

  // Calculate shared vertical coverage.

  const overlapTop = Math.min(
    leftSpan.top,
    rightSpan.top
  );

  const overlapBottom = Math.max(
    leftSpan.bottom,
    rightSpan.bottom
  );

  const overlap = Math.max(
    0,
    overlapTop - overlapBottom
  );

  const shorterSpan = Math.min(
    leftSpan.span,
    rightSpan.span
  );

  const overlapRatio =
    shorterSpan > 0
      ? overlap / shorterSpan
      : 0;

  if (
    overlapRatio <
    COLUMN_CONFIG.minimumVerticalOverlapRatio
  ) {
    return null;
  }

  // Require substantial content on both
  // sides within the shared vertical area.

  const leftSharedPositions =
    leftPositions.filter(
      (y) =>
        y >= overlapBottom &&
        y <= overlapTop
    );

  const rightSharedPositions =
    rightPositions.filter(
      (y) =>
        y >= overlapBottom &&
        y <= overlapTop
    );

  const leftSharedRows =
    leftSharedPositions.length;

  const rightSharedRows =
    rightSharedPositions.length;

  if (
    leftSharedRows <
      COLUMN_CONFIG.minimumSpatialRowsPerSide ||
    rightSharedRows <
      COLUMN_CONFIG.minimumSpatialRowsPerSide
  ) {
    return null;
  }

  const supportingRows =
    leftSharedRows + rightSharedRows;

  // Corrected spatial evidence calculation.
  //
  // Count distinct supporting physical rows.
  // Aligned rows must not be counted twice.
  // Staggered rows must not be penalized
  // for having different vertical positions.

  const sharedSupportingPositions = new Set([
    ...leftSharedPositions,
    ...rightSharedPositions,
  ]);

  const evidenceRatio =
    sharedSupportingPositions.size /
    rows.length;

  if (
    evidenceRatio <
    COLUMN_CONFIG.minimumSpatialEvidenceRatio
  ) {
    return null;
  }

  const balanceRatio =
    Math.min(
      leftSharedRows,
      rightSharedRows
    ) /
    Math.max(
      leftSharedRows,
      rightSharedRows
    );

  return {
    x: boundary,

    supportingRows,

    crossingRows,

    score:
      supportingRows +
      overlapRatio * 5 +
      balanceRatio * 3 -
      crossingRows * 2,
  };
}

// 8. Search for spatial column boundaries.

function findSpatialColumnBoundaries(
  lines: ParsedLine[],
  pageWidth: number,
  pageHeight: number
): BoundaryCandidate[] {
  const rows = getSpatialRows(lines);

  if (
    rows.length <
    COLUMN_CONFIG.minimumLines
  ) {
    return [];
  }

  const candidates: BoundaryCandidate[] = [];

  const minimumGap =
    pageWidth *
    COLUMN_CONFIG.minimumGapRatio;

  const minimumColumnWidth =
    pageWidth *
    COLUMN_CONFIG.minimumColumnWidthRatio;

  const step = Math.max(
    1,
    pageWidth / 300
  );

  for (
    let x = minimumColumnWidth;
    x <= pageWidth - minimumColumnWidth;
    x += step
  ) {
    const candidate =
      evaluateSpatialBoundary(
        rows,
        x,
        minimumGap,
        pageHeight
      );

    if (candidate) {
      candidates.push(candidate);
    }
  }

  return candidates.sort(
    (a, b) =>
      b.score - a.score ||
      b.supportingRows - a.supportingRows ||
      a.crossingRows - b.crossingRows ||
      Math.abs(a.x - pageWidth / 2) -
        Math.abs(b.x - pageWidth / 2)
  );
}

// 9. Select distinct column boundaries.
//
// Nearby candidates may represent
// the same vertical gutter.

function selectBoundaries(
  candidates: BoundaryCandidate[],
  pageWidth: number
): number[] {
  const selected: number[] = [];

  const minimumDistance =
    pageWidth *
    COLUMN_CONFIG.minimumColumnWidthRatio;

  for (const candidate of candidates) {
    if (
      selected.length >=
      COLUMN_CONFIG.maximumColumns - 1
    ) {
      break;
    }

    const sufficientlySeparated =
      selected.every(
        (boundary) =>
          Math.abs(
            boundary - candidate.x
          ) >= minimumDistance
      );

    if (sufficientlySeparated) {
      selected.push(candidate.x);
    }
  }

  return selected.sort(
    (a, b) => a - b
  );
}

// 10. Build candidate column regions.
//
// These are horizontal page partitions,
// not verified content bounding boxes.

function buildColumnRegions(
  boundaries: number[],
  pageWidth: number,
  pageHeight: number
): ColumnRegion[] {
  const edges = [
    0,
    ...boundaries,
    pageWidth,
  ];

  const columns: ColumnRegion[] = [];

  for (
    let i = 0;
    i < edges.length - 1;
    i++
  ) {
    columns.push({
      columnIndex: i,

      left: edges[i],
      right: edges[i + 1],

      top: pageHeight,
      bottom: 0,
    });
  }

  return columns;
}

// 11. Return an unknown layout when
// insufficient evidence is available.

function unknownLayout(): PageLayout {
  return {
    kind: "unknown",

    columnCount: null,

    confidence: "low",

    columns: [],

    readingOrderMethod: "unknown",
  };
}

// 12. Assess the strength of the column evidence.

function assessColumnConfidence(
  rows: TextRange[][],
  boundaries: number[],
  pageWidth: number
): PageLayout["confidence"] {
  if (rows.length < COLUMN_CONFIG.minimumLines) {
    return "low";
  }

  // Single-column evidence.
  if (boundaries.length === 0) {
    const substantialRows = rows.filter(
      (ranges) => hasSubstantialContent(ranges)
    );

    if (substantialRows.length < 5) {
      return "low";
    }

    const starts = substantialRows.map(
      (ranges) => ranges[0].left
    );

    const tolerance = pageWidth * 0.05;

    const maximumAlignedRows = Math.max(
      ...starts.map(
        (start) =>
          starts.filter(
            (other) =>
              Math.abs(start - other) <= tolerance
          ).length
      )
    );

    const alignmentRatio =
      maximumAlignedRows / substantialRows.length;

    return alignmentRatio >= 0.75
      ? "high"
      : "medium";
  }

  // Independent content evidence in each column.
  const edges = [0, ...boundaries, pageWidth];

  for (let i = 0; i < edges.length - 1; i++) {
    const left = edges[i];
    const right = edges[i + 1];

    const supportingRows = rows.filter((ranges) => {
      const contained = ranges.filter(
        (range) =>
          range.left >= left &&
          range.right <= right
      );

      return hasSubstantialContent(contained);
    }).length;

    if (
      supportingRows <
      COLUMN_CONFIG.minimumSupportingRows
    ) {
      return "medium";
    }
  }

  return "high";
}

// 12. Main page column detection function.

export function detectPageColumns(
  page: ParsedPage
): PageLayout {
  const { width, height } = page;

  if (
    width === null ||
    height === null ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return unknownLayout();
  }

  const physicalLines =
    page.physicalLines ?? page.lines;

  const rows = physicalLines
    .map(getTextRanges)
    .filter((ranges) => ranges.length > 0);

  if (
    rows.length <
    COLUMN_CONFIG.minimumLines
  ) {
    return unknownLayout();
  }

  // Method A: Aligned column detection.

  const candidates =
    findColumnBoundaries(rows, width);

  let boundaries =
    selectBoundaries(candidates, width);

  // Method B: Spatial column detection.
  //
  // Used when aligned column evidence
  // is insufficient.

  if (boundaries.length === 0) {
    const spatialCandidates =
      findSpatialColumnBoundaries(
        physicalLines,
        width,
        height
      );

    if (spatialCandidates.length > 0) {
      boundaries = [
        spatialCandidates[0].x,
      ];
    }
  }

  // No repeated column boundary found.
  //
  // This is a preliminary classification,
  // not proof of a single-column layout.

  if (boundaries.length === 0) {
    return {
      kind: "single-column",

      columnCount: 1,

      confidence: assessColumnConfidence(
        rows,
        [],
        width
      ),

      columns: buildColumnRegions(
        [],
        width,
        height
      ),

      readingOrderMethod: "unknown",
    };
  }

  const columns = buildColumnRegions(
    boundaries,
    width,
    height
  );

  // Identify possible spanning content,
  // such as full-width headers.

  const hasSpanningContent = rows.some(
    (ranges) =>
      ranges.some(
        (range) =>
          boundaries.some(
            (boundary) =>
              range.left < boundary &&
              range.right > boundary
          )
      )
  );

  return {
    kind: hasSpanningContent
      ? "mixed"
      : "multi-column",

    columnCount: columns.length,

    // Confidence remains preliminary
    // until fixture-based validation.

    confidence: assessColumnConfidence(
      rows,
      boundaries,
      width
    ),

    columns,

    // Column-aware reconstruction is
    // performed by reading-order.ts.

    readingOrderMethod: "unknown",
  };
}