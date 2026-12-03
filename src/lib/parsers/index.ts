
import type {
  ParsedResume,
  PageLayoutKind,
} from "./types";

import {
  validateFileBuffer,
  validateFileExtension,
} from "./validation";

import {
  extractPdfContent,
} from "./pdf";

import {
  extractDocxContent,
} from "./docx";

import {
  analyzePdfLayout,
} from "./layout";

import {
  assessParsingReliability,
} from "./reliability";

// Maintain compatibility with existing
// scoring modules and API imports.

export type { ParsedResume } from "./types";

export { ParserError } from "./validation";

// Parser version for report versioning
// and future analysis caching.

export const PARSER_VERSION = "1.0.0";

// Central resume parser entry point.

export async function extractResumeText(
  buffer: Buffer,
  fileName?: string
): Promise<ParsedResume> {
  // Validate the actual file signature.

  const kind = validateFileBuffer(buffer);

  // Verify that the extension matches
  // the actual file type.

  if (fileName !== undefined) {
    validateFileExtension(
      fileName,
      kind
    );
  }

  // Select the appropriate parser.

  if (kind === "pdf") {
    return parsePdf(buffer);
  }

  return parseDocx(buffer);
}

// =====================================
// PDF EXTRACTION PIPELINE
// =====================================

async function parsePdf(
  buffer: Buffer
): Promise<ParsedResume> {
  // Step 1:
  // Extract text, coordinates,
  // physical rows and reading order.

  const extracted =
    await extractPdfContent(buffer);

  // Step 2:
  // Analyze document layout using
  // reconstructed reading-order metadata.

  const layoutAnalysis =
    analyzePdfLayout(
      extracted.pageData,
      extracted.warnings,
      extracted.readingOrderReliable
    );

  // Step 3:
  // Combine extraction and layout warnings.

  const warnings = [
    ...extracted.warnings,
    ...layoutAnalysis.warnings,
  ];

  // Step 4:
  // Assess parsing reliability.

  const reliability =
    assessParsingReliability({
      kind: "pdf",

      text: extracted.text,

      lines: extracted.lines,

      physicalLinesVerified:
        layoutAnalysis.physicalLinesVerified,

      readingOrderReliable:
        layoutAnalysis.readingOrderReliable,

      warnings,
    });

  // Step 5:
  // Return standardized PDF output.

  return {
    kind: "pdf",

    text: extracted.text,

    pages: extracted.pages,

    // Legacy compatibility field.
    // Indicates a multi-column candidate.

    twoColumns:
      layoutAnalysis.twoColumns,

    // Document-level layout metadata.

    layoutKind:
      layoutAnalysis.layoutKind,

    columnCount:
      layoutAnalysis.columnCount,

    // Legacy layout compatibility.
    // Zero does not establish absence
    // when the detailed status is unknown.

    layout: {
      tables:
        layoutAnalysis.detailedLayout
          .tables.count ?? 0,

      textBoxes:
        layoutAnalysis.detailedLayout
          .textBoxes.count ?? 0,

      images:
        layoutAnalysis.detailedLayout
          .images.count ?? 0,
    },

    // Logical reading-order lines.

    lines: extracted.lines,

    // Original physical PDF rows.

    physicalLines:
      extracted.physicalLines,

    // Page-level layout and coordinates.

    pageData:
      extracted.pageData,

    // Detailed layout feature assessment.

    detailedLayout:
      layoutAnalysis.detailedLayout,

    // Extraction reliability.

    reliability,

    parserVersion: PARSER_VERSION,
  };
}

// =====================================
// DOCX EXTRACTION PIPELINE
// =====================================

async function parseDocx(
  buffer: Buffer
): Promise<ParsedResume> {
  // Step 1:
  // Extract Word document content.

  const extracted =
    await extractDocxContent(buffer);

  // Step 2:
  // Identify DOCX extraction risks.
  //
  // Multi-column formatting alone
  // does not establish extraction failure.
  //
  // Tables and text boxes remain
  // conservative extraction risks until
  // content preservation is validated.

  const readingOrderBlockingWarnings =
    new Set([
      "TABLES_DETECTED",
      "TEXT_BOXES_DETECTED",
      "HEADER_CONTENT_PRESENT",
      "FOOTER_CONTENT_PRESENT",
      "DOCX_EXTRACTION_WARNING",
      "NO_READABLE_TEXT",
    ]);

  const readingOrderReliable =
    extracted.lines.length > 0 &&
    !extracted.warnings.some(
      (warning) =>
        readingOrderBlockingWarnings.has(
          warning.code
        )
    );

  // Step 3:
  // Determine DOCX layout candidates.

  const columnFeature =
    extracted.detailedLayout.columns;

  let layoutKind: PageLayoutKind =
    "unknown";

  let columnCount: number | null =
    null;

  if (
    columnFeature.status === "detected" &&
    columnFeature.count !== null &&
    columnFeature.count > 1
  ) {
    layoutKind = "multi-column";

    columnCount = columnFeature.count;
  }

  // Do not confirm single-column
  // physical layout from XML alone.
  //
  // Word tables and text boxes can
  // create visually separate columns.

  // Step 4:
  // Assess DOCX parsing reliability.

  const reliability =
    assessParsingReliability({
      kind: "docx",

      text: extracted.text,

      lines: extracted.lines,

      physicalLinesVerified:
        extracted.physicalLinesVerified,

      readingOrderReliable,

      warnings: extracted.warnings,
    });

  // Step 5:
  // Return standardized DOCX output.

  return {
    kind: "docx",

    text: extracted.text,

    pages: extracted.pages,

    twoColumns:
      extracted.twoColumns,

    layoutKind,

    columnCount,

    layout:
      extracted.layout,

    // Logical document text lines.

    lines:
      extracted.lines,

    // DOCX physical lines are not
    // available without rendering.

    pageData:
      extracted.pageData,

    detailedLayout:
      extracted.detailedLayout,

    reliability,

    parserVersion: PARSER_VERSION,
  };
}
