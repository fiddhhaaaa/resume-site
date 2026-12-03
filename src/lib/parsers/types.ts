
export type ResumeFileKind = "pdf" | "docx";

export type ParsingStatus =
  | "reliable"
  | "uncertain"
  | "unreadable";

export type LayoutStatus =
  | "detected"
  | "not-detected"
  | "unknown";

// Page layout classification.

export type PageLayoutKind =
  | "single-column"
  | "multi-column"
  | "mixed"
  | "unknown";

export type LayoutConfidence =
  | "high"
  | "medium"
  | "low";

export type ReadingOrderMethod =
  | "physical-lines"
  | "column-aware"
  | "document-order"
  | "unknown";

// Column coordinate boundaries.

export type ColumnRegion = {
  columnIndex: number;

  left: number;
  right: number;

  top: number;
  bottom: number;
};

// Page layout information.

export type PageLayout = {
  kind: PageLayoutKind;

  columnCount: number | null;

  confidence: LayoutConfidence;

  columns: ColumnRegion[];

  readingOrderMethod: ReadingOrderMethod;
};

// Extracted text fragment.

export type ParsedTextItem = {
  text: string;
  page: number;

  x: number | null;
  y: number | null;

  width: number | null;
  height: number | null;
};

// Reconstructed text line.

export type ParsedLine = {
  text: string;

  page: number | null;
  lineNumber: number;

  x: number | null;
  y: number | null;

  width: number | null;
  height: number | null;

  items: ParsedTextItem[];

  source:
    | "pdf-coordinates"
    | "docx-paragraph"
    | "raw-text";

  columnIndex?: number | null;

  physicalLineNumber?: number;

  readingOrderIndex?: number;

  isFullWidth?: boolean;
};

// Individual parsed page.

export type ParsedPage = {
  pageNumber: number;

  width: number | null;
  height: number | null;

  text: string;

  lines: ParsedLine[];

  physicalLines?: ParsedLine[];

  items?: ParsedTextItem[];

  pageLayout?: PageLayout;
};

// Layout feature.

export type LayoutFeature = {
  status: LayoutStatus;
  count: number | null;
};

// Detailed document layout.

export type DetailedLayout = {
  columns: LayoutFeature;
  tables: LayoutFeature;
  textBoxes: LayoutFeature;
  images: LayoutFeature;
};

// Parser warning.

export type ParsingWarning = {
  code: string;
  message: string;
};

// Parsing reliability.

export type ParsingReliability = {
  status: ParsingStatus;

  characterCount: number;
  wordCount: number;
  lineCount: number;

  physicalLinesVerified: boolean;
  readingOrderReliable: boolean;

  warnings: ParsingWarning[];
};

// Standardized parser output.

export type ParsedResume = {
  kind: ResumeFileKind;

  text: string;
  pages: number | null;

  twoColumns: boolean;

  layout: {
    tables: number;
    textBoxes: number;
    images: number;
  };

  lines: ParsedLine[];

  physicalLines?: ParsedLine[];

  pageData: ParsedPage[];

  layoutKind?: PageLayoutKind;

  columnCount?: number | null;

  detailedLayout: DetailedLayout;

  reliability: ParsingReliability;

  parserVersion: string;
};
