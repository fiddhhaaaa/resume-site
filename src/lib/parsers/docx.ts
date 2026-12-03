
import mammoth from "mammoth";

import type {
  ParsedLine,
  ParsedPage,
  DetailedLayout,
  LayoutFeature,
  ParsingWarning,
} from "./types";

import {
  ParserError,
  validateDocxPackage,
  validateDocumentXml,
  validateExtractedTextSize,
} from "./validation";

export type DocxExtractionResult = {
  text: string;
  pages: null;
  lines: ParsedLine[];
  pageData: ParsedPage[];

  twoColumns: boolean;

  layout: {
    tables: number;
    textBoxes: number;
    images: number;
  };

  detailedLayout: DetailedLayout;

  warnings: ParsingWarning[];

  physicalLinesVerified: boolean;
};

// Normalize whitespace while preserving
// meaningful line breaks and punctuation.

function normalizeDocxText(
  text: string
): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Create structured lines from extracted text.
// These are logical lines, not verified
// physical rendered lines.

export function reconstructDocxLines(
  text: string
): ParsedLine[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => ({
      text: line,

      page: null,
      lineNumber: index + 1,

      x: null,
      y: null,

      width: null,
      height: null,

      items: [],

      source: "raw-text",
    }));
}

// Convert detected feature counts into
// standardized layout information.

function layoutFeature(
  count: number
): LayoutFeature {
  return {
    status:
      count > 0
        ? "detected"
        : "not-detected",

    count,
  };
}

// Count matching XML elements.

function countMatches(
  xml: string,
  pattern: RegExp
): number {
  return (xml.match(pattern) ?? []).length;
}

// Detect explicit multi-column sections.

function detectDocxColumns(
  xml: string
): number {
  const columnElements =
    xml.match(/<w:cols\b[^>]*>/g) ?? [];

  let maximumColumns = 1;

  for (const element of columnElements) {
    const match = element.match(
      /\bw:num\s*=\s*["'](\d+)["']/
    );

    if (!match) continue;

    const columns = Number(match[1]);

    if (
      Number.isInteger(columns) &&
      columns > maximumColumns
    ) {
      maximumColumns = columns;
    }
  }

  return maximumColumns;
}

// Extract and validate DOCX content.

export async function extractDocxContent(
  buffer: Buffer
): Promise<DocxExtractionResult> {
  const warnings: ParsingWarning[] = [];

  // Validate the internal Word package.

  const zip = await validateDocxPackage(
    buffer
  );

  const documentFile = zip.file(
    "word/document.xml"
  );

  if (!documentFile) {
    throw new ParserError(
      "INVALID_DOCX",
      "The Word document does not contain valid document content."
    );
  }

  let xml: string;

  try {
    xml = await documentFile.async(
      "string"
    );
  } catch {
    throw new ParserError(
      "INVALID_DOCX",
      "The internal Word document could not be read."
    );
  }

  validateDocumentXml(xml);

  // Detect document layout features.

  const tables = countMatches(
    xml,
    /<w:tbl(?:\s[^>]*)?>/g
  );

  const textBoxes = countMatches(
    xml,
    /<w:txbxContent(?:\s[^>]*)?>/g
  );

  const images = countMatches(
    xml,
    /<w:drawing(?:\s[^>]*)?>|<w:pict(?:\s[^>]*)?>/g
  );

  const columns = detectDocxColumns(xml);

  const twoColumns = columns > 1;

  // Extract readable text.

  let extractedText: string;

  try {
    const result =
      await mammoth.extractRawText({
        buffer,
      });

    extractedText = result.value;

    for (const message of result.messages) {
      warnings.push({
        code: "DOCX_EXTRACTION_WARNING",
        message: message.message,
      });
    }
  } catch {
    throw new ParserError(
      "INVALID_DOCX",
      "Text could not be extracted from the Word document."
    );
  }

  validateExtractedTextSize(
    extractedText
  );

  const text = normalizeDocxText(
    extractedText
  );

  const lines = reconstructDocxLines(
    text
  );

  // Record layout warnings.

  if (twoColumns) {
    warnings.push({
      code: "MULTI_COLUMN_LAYOUT",
      message:
        "The Word document contains a multi-column section.",
    });
  }

  if (tables > 0) {
    warnings.push({
      code: "TABLES_DETECTED",
      message:
        "The Word document contains tables that may affect reading order.",
    });
  }

  if (textBoxes > 0) {
    warnings.push({
      code: "TEXT_BOXES_DETECTED",
      message:
        "The Word document contains text boxes that may affect extraction.",
    });
  }

  // Detect headers and footers.
  // Raw text extraction may omit their content.

  const internalFiles = Object.keys(
    zip.files
  );

  const hasHeaders = internalFiles.some(
    (path) =>
      /^word\/header\d*\.xml$/i.test(path)
  );

  const hasFooters = internalFiles.some(
    (path) =>
      /^word\/footer\d*\.xml$/i.test(path)
  );

  if (hasHeaders) {
    warnings.push({
      code: "HEADER_CONTENT_PRESENT",
      message:
        "The document contains a header. Important contact information may be missed during extraction.",
    });
  }

  if (hasFooters) {
    warnings.push({
      code: "FOOTER_CONTENT_PRESENT",
      message:
        "The document contains a footer that may not appear in extracted text.",
    });
  }

  if (!text.trim()) {
    warnings.push({
      code: "NO_READABLE_TEXT",
      message:
        "No readable text was extracted from the Word document.",
    });
  }

  // DOCX physical line placement cannot
  // be confirmed without document rendering.

  warnings.push({
    code: "PHYSICAL_LINES_UNVERIFIED",
    message:
      "Physical line placement cannot be verified from raw Word document text alone.",
  });

  const detailedLayout: DetailedLayout = {
    columns: layoutFeature(
      twoColumns ? columns : 0
    ),

    tables: layoutFeature(tables),

    textBoxes: layoutFeature(textBoxes),

    images: layoutFeature(images),
  };

  return {
    text,

    // Word pagination depends on rendering.
    pages: null,

    lines,

    // Do not invent physical page boundaries.
    pageData: [],

    twoColumns,

    layout: {
      tables,
      textBoxes,
      images,
    },

    detailedLayout,

    warnings,

    physicalLinesVerified: false,
  };
}
