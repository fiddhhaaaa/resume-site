import { getDocumentProxy } from "unpdf";
import {
  reconstructPageReadingOrder,
} from "./reading-order";

import type {
  ParsedLine,
  ParsedPage,
  ParsedTextItem,
  ParsingWarning,
} from "./types";

import {
  ParserError,
  validatePdfPageCount,
  validateExtractedTextSize,
} from "./validation";

type PdfTextItem = {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
};

type PositionedItem = ParsedTextItem & {
  x: number;
  y: number;
  width: number;
  height: number;
};

type LineGroup = {
  y: number;
  height: number;
  items: PositionedItem[];
};

export type PdfExtractionResult = {
  text: string;

  pages: number;

  // Reconstructed reading-order lines.
  lines: ParsedLine[];

  // Original physical rows.
  physicalLines: ParsedLine[];

  pageData: ParsedPage[];

  warnings: ParsingWarning[];

  physicalLinesVerified: boolean;

  readingOrderReliable: boolean;
};

// Identify valid PDF text items.
function isPdfTextItem(
  value: unknown
): value is PdfTextItem {
  if (!value || typeof value !== "object") {
    return false;
  }

  const item = value as Partial<PdfTextItem>;

  return (
    typeof item.str === "string" &&
    Array.isArray(item.transform) &&
    item.transform.length >= 6 &&
    item.transform.every(Number.isFinite) &&
    typeof item.width === "number" &&
    Number.isFinite(item.width) &&
    typeof item.height === "number" &&
    Number.isFinite(item.height) &&
    Number.isFinite(item.width) &&
    Number.isFinite(item.height)
  );
}

// Normalize spaces without removing
// meaningful characters or punctuation.
function normalizeText(text: string): string {
  return text
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

// Determine whether text fragments
// belong to the same physical line.
function sameLine(
  group: LineGroup,
  item: PositionedItem
): boolean {
  const tolerance = Math.max(
    1.5,
    Math.min(
      3,
      Math.min(group.height, item.height) * 0.25
    )
  );

  return Math.abs(group.y - item.y) <= tolerance;
}

// Combine text fragments from left to right.
function combineLineItems(
  items: PositionedItem[]
): string {
  const sorted = [...items].sort(
    (a, b) => a.x - b.x
  );

  let result = "";

  for (let i = 0; i < sorted.length; i++) {
    const current = sorted[i];

    if (i === 0) {
      result = current.text;
      continue;
    }

    const previous = sorted[i - 1];

    const previousEnd =
      previous.x + previous.width;

    const gap = current.x - previousEnd;

    const spaceThreshold = Math.max(
      0.8,
      Math.min(
        previous.height,
        current.height
      ) * 0.12
    );

    const needsSpace =
      gap > spaceThreshold ||
      /\s$/.test(previous.text) ||
      /^\s/.test(current.text);

    result +=
      (needsSpace ? " " : "") +
      current.text;
  }

  return normalizeText(result);
}

// Reconstruct physical lines using
// vertical and horizontal coordinates.
export function reconstructPdfLines(
  items: PositionedItem[],
  pageNumber: number
): ParsedLine[] {
  const sorted = [...items].sort(
    (a, b) => {
      const verticalDifference = b.y - a.y;

      if (verticalDifference !== 0) {
        return verticalDifference;
      }

      return a.x - b.x;
    }
  );

  const groups: LineGroup[] = [];

  for (const item of sorted) {
    const lastGroup =
      groups[groups.length - 1];

    if (
      lastGroup &&
      sameLine(lastGroup, item)
    ) {
      lastGroup.items.push(item);
    } else {
      groups.push({
        y: item.y,
        height: item.height,
        items: [item],
      });
    }
  }

  const lines: ParsedLine[] = [];

  for (const group of groups) {
    const lineItems = [...group.items].sort(
      (a, b) => a.x - b.x
    );

    const text = combineLineItems(lineItems);

    if (!text) continue;

    const left = Math.min(
      ...lineItems.map((item) => item.x)
    );

    const right = Math.max(
      ...lineItems.map(
        (item) => item.x + item.width
      )
    );

    const height = Math.max(
      ...lineItems.map((item) => item.height)
    );

    lines.push({
      text,
      page: pageNumber,
      lineNumber: lines.length + 1,
      x: left,
      y: group.y,
      width: right - left,
      height,
      items: lineItems,
      source: "pdf-coordinates",
    });
  }

  return lines;
}

// Extract text and coordinate information
// from every PDF page.
export async function extractPdfContent(
  buffer: Buffer
): Promise<PdfExtractionResult> {
  const warnings: ParsingWarning[] = [];

  let pdf: Awaited<
    ReturnType<typeof getDocumentProxy>
  >;

  try {
    pdf = await getDocumentProxy(
      new Uint8Array(buffer)
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "";

    if (/password|encrypted/i.test(message)) {
      throw new ParserError(
        "ENCRYPTED_FILE",
        "Please remove the PDF password and upload it again."
      );
    }

    throw new ParserError(
      "INVALID_PDF",
      "The PDF could not be opened. Please export it again."
    );
  }

  try {
    const totalPages = pdf.numPages;

    validatePdfPageCount(totalPages);

    const pageData: ParsedPage[] = [];

    const allLines: ParsedLine[] = [];

    const allPhysicalLines: ParsedLine[] = [];

    let readingOrderReliable = true;

    let extractedCharacters = 0;

    for (
      let pageNumber = 1;
      pageNumber <= totalPages;
      pageNumber++
    ) {
      const page = await pdf.getPage(
        pageNumber
      );

      const viewport = page.getViewport({
        scale: 1,
      });

      const content =
        await page.getTextContent();

      const items: PositionedItem[] = [];

      let unsupportedOrientation = false;

      for (const rawItem of content.items) {
        if (!isPdfTextItem(rawItem)) {
          continue;
        }

        const text = rawItem.str;

        if (!text.trim()) continue;

        extractedCharacters += text.length;

        if (extractedCharacters > 200_000) {
          throw new ParserError(
            "DOCUMENT_TOO_COMPLEX",
            "The PDF contains too much text to process."
          );
        }

        const [a, b, c, d, x, y] =
          rawItem.transform;

        // Rotated or vertically oriented text
        // requires additional layout analysis.
        if (
          Math.abs(b) > 0.1 ||
          Math.abs(c) > 0.1 ||
          a <= 0 ||
          d <= 0
        ) {
          unsupportedOrientation = true;
        }

        items.push({
          text,
          page: pageNumber,
          x,
          y,
          width: Math.abs(rawItem.width),
          height: Math.max(
            1,
            Math.abs(rawItem.height)
          ),
        });
      }

      if (unsupportedOrientation) {
        warnings.push({
          code: "ROTATED_TEXT",
          message:
            `Page ${pageNumber} contains text with an unsupported orientation.`,
        });
      }

      if (page.rotate !== 0) {
        warnings.push({
          code: "ROTATED_PAGE",
          message:
            `Page ${pageNumber} has a rotated page layout.`,
        });
      }

      // Step 1: Reconstruct original physical rows.
      const physicalLines = reconstructPdfLines(
        items,
        pageNumber
      );

      // Step 2: Preserve the original page content.
      const physicalText = physicalLines
        .map((line) => line.text)
        .join("\n");

      // Step 3: Prepare the page for layout analysis.
      const originalPage: ParsedPage = {
        pageNumber,
        width: viewport.width,
        height: viewport.height,
        text: physicalText,
        lines: physicalLines,
        physicalLines,
        items,
      };

      // Step 4: Detect columns and reconstruct reading order.
      const reconstructed =
        reconstructPageReadingOrder(
          originalPage
        );

      // Step 5: Collect reconstruction warnings.
      for (const warning of reconstructed.warnings) {
        warnings.push(warning);
      }

      // Step 6: Track document-level reading reliability.
      if (!reconstructed.readingOrderReliable) {
        readingOrderReliable = false;
      }

      // Step 7: Generate text in reconstructed reading order.
      const pageText = reconstructed.lines
        .map((line) => line.text)
        .join("\n");

      // Step 8: Detect pages without readable content.
      if (!pageText.trim()) {
        warnings.push({
          code: "PAGE_WITHOUT_TEXT",
          message:
            `No readable text was extracted from page ${pageNumber}.`,
        });

        readingOrderReliable = false;
      }

      // Step 9: Store physical and logical representations.
      pageData.push({
        pageNumber,
        width: viewport.width,
        height: viewport.height,
        text: pageText,
        lines: reconstructed.lines,
        physicalLines:
          reconstructed.physicalLines,
        items,
        pageLayout:
          reconstructed.pageLayout,
      });

      // Step 10: Collect reading-order lines.
      for (const line of reconstructed.lines) {
        allLines.push(line);
      }

      // Step 11: Collect original physical rows.
      for (
        const line of reconstructed.physicalLines
      ) {
        allPhysicalLines.push(line);
      }
    }

    const text = pageData
      .map((page) => page.text)
      .join("\n\n");

    validateExtractedTextSize(text);

    const originalPhysicalText =
      allPhysicalLines
        .map((line) => line.text)
        .join("\n");

    validateExtractedTextSize(
      originalPhysicalText
    );

    return {
      text,
      pages: totalPages,
      lines: allLines,
      physicalLines: allPhysicalLines,
      pageData,
      warnings,
      readingOrderReliable,

      // Physical verification remains disabled
      // until coordinate and layout tests pass.
      physicalLinesVerified: false,
    };
  } finally {
    await pdf.cleanup();
  }
}