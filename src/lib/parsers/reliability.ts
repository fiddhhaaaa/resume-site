
import type {
  ResumeFileKind,
  ParsedLine,
  ParsingWarning,
  ParsingReliability,
  ParsingStatus,
} from "./types";

export type ReliabilityInput = {
  kind: ResumeFileKind;
  text: string;
  lines: ParsedLine[];

  physicalLinesVerified: boolean;
  readingOrderReliable: boolean;

  warnings: ParsingWarning[];
};

// Initial reliability thresholds.
// These will be calibrated during testing.

export const RELIABILITY_CONFIG = {
  minimumReadableCharacters: 40,
  minimumReadableWords: 8,

  minimumReliableCharacters: 100,
  minimumReliableWords: 20,
  minimumReliableLines: 5,

  maximumInvalidCharacterRatio: 0.03,
} as const;

// 1. Count readable characters.

function countCharacters(
  text: string
): number {
  return text.replace(/\s/g, "").length;
}

// 2. Count meaningful word-like tokens.

function countWords(
  text: string
): number {
  return (
    text.match(
      /[\p{L}\p{N}]+(?:[.'’-][\p{L}\p{N}]+)*/gu
    ) ?? []
  ).length;
}

// 3. Count non-empty extracted lines.

function countLines(
  lines: ParsedLine[]
): number {
  return lines.filter(
    (line) => line.text.trim().length > 0
  ).length;
}

// 4. Detect unsupported characters.

function invalidCharacterRatio(
  text: string
): number {
  const characters = Array.from(
    text.replace(/\s/g, "")
  );

  if (characters.length === 0) {
    return 0;
  }

  const invalidCharacters =
    characters.filter((character) =>
      /[\uFFFD\p{Co}\p{Cc}]/u.test(
        character
      )
    ).length;

  return (
    invalidCharacters / characters.length
  );
}

// 5. Remove duplicate warnings.

function uniqueWarnings(
  warnings: ParsingWarning[]
): ParsingWarning[] {
  const seen = new Set<string>();

  return warnings.filter((warning) => {
    const key =
      `${warning.code}:${warning.message}`;

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

// 6. Assess extraction reliability.

export function assessParsingReliability(
  input: ReliabilityInput
): ParsingReliability {
  const warnings = [...input.warnings];

  const text = input.text.trim();

  const characterCount =
    countCharacters(text);

  const wordCount =
    countWords(text);

  const lineCount =
    countLines(input.lines);

  const invalidRatio =
    invalidCharacterRatio(text);

  let status: ParsingStatus = "reliable";

  let readingOrderReliable =
    input.readingOrderReliable;

  let physicalLinesVerified =
    input.physicalLinesVerified;

  // Step 1:
  // Check whether sufficient readable
  // text could be extracted.

  const insufficientReadableText =
    characterCount <
      RELIABILITY_CONFIG
        .minimumReadableCharacters ||
    wordCount <
      RELIABILITY_CONFIG
        .minimumReadableWords;

  if (insufficientReadableText) {
    status = "unreadable";

    readingOrderReliable = false;
    physicalLinesVerified = false;

    warnings.push({
      code: "INSUFFICIENT_READABLE_TEXT",

      message:
        "There is insufficient readable text to analyze this resume. Please upload a text-based PDF or Word document.",
    });
  }

  // Step 2:
  // Check whether enough content exists
  // for a confident extraction assessment.

  const limitedContent =
    characterCount <
      RELIABILITY_CONFIG
        .minimumReliableCharacters ||
    wordCount <
      RELIABILITY_CONFIG
        .minimumReliableWords ||
    lineCount <
      RELIABILITY_CONFIG
        .minimumReliableLines;

  if (
    status !== "unreadable" &&
    limitedContent
  ) {
    status = "uncertain";

    warnings.push({
      code: "LIMITED_EXTRACTED_CONTENT",

      message:
        "The extracted document contains limited content. Reliable analysis may not be possible.",
    });
  }

  // Step 3:
  // Detect possible encoding problems.

  if (
    invalidRatio >
    RELIABILITY_CONFIG
      .maximumInvalidCharacterRatio
  ) {
    if (status !== "unreadable") {
      status = "uncertain";
    }

    readingOrderReliable = false;
    physicalLinesVerified = false;

    warnings.push({
      code: "POSSIBLE_ENCODING_PROBLEM",

      message:
        "The extracted text contains an unusually high proportion of unsupported characters.",
    });
  }

  // Step 4:
  // Check logical reading-order risks.
  //
  // Formatting features alone must not
  // automatically invalidate extraction.

  const readingOrderBlockingWarnings =
    new Set([
      "ROTATED_TEXT",
      "ROTATED_PAGE",
      "PAGE_WITHOUT_TEXT",
      "OVERLAPPING_TEXT",
      "CROSS_LINE_OVERLAP",
      "READING_ORDER_UNCERTAIN",
      "AMBIGUOUS_COLUMN_ROWS",
      "COLUMN_CONTENT_MISMATCH",
      "DOCX_EXTRACTION_WARNING",
      "NO_READABLE_TEXT",

      // Physical extraction failures.

      "PHYSICAL_LINE_CHECK_FAILED",
      "PHYSICAL_LINE_TEXT_MISMATCH",
      "INVALID_PHYSICAL_PAGE_NUMBER",
      "PHYSICAL_LINE_OUT_OF_BOUNDS",
      "PHYSICAL_ITEM_OUT_OF_BOUNDS",

      // Verification workload failure.

      "PHYSICAL_VERIFICATION_LIMIT_EXCEEDED",
    ]);

  // DOCX-specific extraction risks.

  if (input.kind === "docx") {
    readingOrderBlockingWarnings.add(
      "HEADER_CONTENT_PRESENT"
    );

    readingOrderBlockingWarnings.add(
      "FOOTER_CONTENT_PRESENT"
    );
  }

  const hasBlockingWarning =
    warnings.some((warning) =>
      readingOrderBlockingWarnings.has(
        warning.code
      )
    );

  if (hasBlockingWarning) {
    readingOrderReliable = false;
  }

  // Step 5:
  // Verify logical reading order.

  if (!readingOrderReliable) {
    if (status !== "unreadable") {
      status = "uncertain";
    }

    warnings.push({
      code: "RELIABILITY_READING_ORDER",

      message:
        "The extracted reading order could not be verified with sufficient confidence.",
    });
  }

  // Step 6:
  // Independently assess physical
  // line verification.

  const physicalLineBlockingWarnings =
    new Set([
      // General physical verification failures.

      "PHYSICAL_LINE_CHECK_FAILED",
      "PHYSICAL_LINE_TEXT_MISMATCH",
      "PHYSICAL_LINES_UNVERIFIED",

      // Verification workload failure.

      "PHYSICAL_VERIFICATION_LIMIT_EXCEEDED",

      // Page and extraction problems.

      "PHYSICAL_PAGES_MISSING",
      "INVALID_PAGE_DIMENSIONS",
      "INVALID_PHYSICAL_PAGE_NUMBER",
      "PHYSICAL_ITEMS_MISSING",
      "PHYSICAL_LINES_MISSING",
      "PAGE_WITHOUT_TEXT",

      // Physical line validation.

      "INVALID_PHYSICAL_LINE_SOURCE",
      "PHYSICAL_LINE_PAGE_MISMATCH",
      "INVALID_PHYSICAL_LINE_NUMBER",
      "INVALID_PHYSICAL_LINE_COORDINATES",
      "INVALID_PHYSICAL_LINE_ORDER",
      "EMPTY_PHYSICAL_LINE",

      // Text item validation.

      "INVALID_PHYSICAL_ITEM_COORDINATES",
      "PHYSICAL_ITEM_PAGE_MISMATCH",
      "EMPTY_PHYSICAL_ITEM",
      "PHYSICAL_BASELINE_MISMATCH",
      "INVALID_HORIZONTAL_ITEM_ORDER",

      // Page boundary validation.

      "PHYSICAL_LINE_OUT_OF_BOUNDS",
      "PHYSICAL_ITEM_OUT_OF_BOUNDS",

      // Geometry and item preservation.

      "PHYSICAL_LINE_BOUNDS_MISMATCH",
      "PHYSICAL_ITEM_PRESERVATION_FAILED",

      // Same-line and cross-line overlap.

      "OVERLAPPING_TEXT",
      "CROSS_LINE_OVERLAP",

      // Unsupported coordinate orientation.

      "ROTATED_TEXT",
      "ROTATED_PAGE",
    ]);

  const hasPhysicalLineProblem =
    warnings.some(
      (warning) =>
        physicalLineBlockingWarnings.has(
          warning.code
        )
    );

  if (hasPhysicalLineProblem) {
    physicalLinesVerified = false;
  }

  // DOCX documents require rendering
  // to establish exact physical lines.

  if (input.kind === "docx") {
    physicalLinesVerified = false;
  }

  // Step 7:
  // Enforce physical line verification.

  if (!physicalLinesVerified) {
    if (status !== "unreadable") {
      status = "uncertain";
    }

    warnings.push({
      code: "RELIABILITY_PHYSICAL_LINES",

      message:
        input.kind === "docx"
          ? "Exact physical line placement cannot be verified from Word text extraction alone. A PDF export may be required."
          : "Exact physical line placement could not be verified with sufficient confidence.",
    });
  }

  // Step 8:
  // Return standardized reliability assessment.

  return {
    status,

    characterCount,

    wordCount,

    lineCount,

    physicalLinesVerified,

    readingOrderReliable,

    warnings: uniqueWarnings(warnings),
  };
}
