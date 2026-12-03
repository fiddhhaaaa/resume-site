import type {
  ParsedResume,
} from "../parsers/types";

import type {
  PreparedResume,
  PreprocessingWarning,
} from "./types";

import {
  prepareLogicalLines,
  joinLogicalLines,
} from "./lines";

import {
  countWords,
} from "./normalize";

import {
  extractSections,
} from "./sections";

import {
  extractHeader,
} from "./header";

import {
  extractDates,
} from "./dates";

export const PREPROCESSING_VERSION =
  "1.0.0";

export function preprocessResume(
  parsed: ParsedResume
): PreparedResume {
  const warnings: PreprocessingWarning[] =
    [];

  const lines = prepareLogicalLines(
    parsed.lines
  );

  const normalizedText =
    joinLogicalLines(lines);

  const sections = extractSections(lines);

  const header = extractHeader(
    lines,
    sections
  );

  const dates = extractDates(
    lines,
    sections
  );

  if (lines.length === 0) {
    warnings.push({
      code: "NO_PREPARED_LINES",
      message:
        "No usable logical lines were available for preprocessing.",
    });
  }

  if (
    parsed.reliability.status !== "reliable"
  ) {
    warnings.push({
      code: "SOURCE_EXTRACTION_UNRELIABLE",
      message:
        "The source document has not passed all parsing reliability checks.",
    });
  }

  if (
    !parsed.reliability.readingOrderReliable
  ) {
    warnings.push({
      code:
        "SOURCE_READING_ORDER_UNVERIFIED",
      message:
        "The source document reading order could not be verified.",
    });
  }

  if (
    !parsed.reliability.physicalLinesVerified
  ) {
    warnings.push({
      code:
        "SOURCE_PHYSICAL_LINES_UNVERIFIED",
      message:
        "The source document physical lines could not be verified.",
    });
  }

  if (sections.length === 0) {
    warnings.push({
      code: "NO_RECOGNIZED_SECTIONS",
      message:
        "No recognized standalone section headings were identified.",
    });
  }

  if (!header.name) {
    warnings.push({
      code: "HEADER_NAME_UNIDENTIFIED",
      message:
        "A candidate name could not be identified confidently in the header.",
    });
  }

  for (const range of dates.ranges) {
    if (range.chronological === false) {
      warnings.push({
        code: "REVERSED_DATE_RANGE",
        message:
          `A date range on logical line ` +
          `${range.lineIndex + 1} ` +
          `appears to have reversed chronology.`,
      });
    }
  }

  return {
    original: parsed,
    originalText: parsed.text,
    normalizedText,
    lines,
    lineCount: lines.length,
    wordCount: countWords(normalizedText),
    header,
    sections,
    dates,
    warnings,
    preprocessingVersion:
      PREPROCESSING_VERSION,
  };
}

export type {
  PreparedResume,
  NormalizedLine,
  PreprocessingWarning,
  SectionId,
  PreparedSection,
  HeaderField,
  PreparedHeader,
  ResumeDate,
  DateRange,
  DateOccurrence,
  PreparedDates,
} from "./types";

export {
  normalizeLine,
  normalizeText,
  normalizeForComparison,
  normalizeHeading,
  countWords,
} from "./normalize";

export {
  prepareLogicalLines,
  joinLogicalLines,
} from "./lines";

export {
  identifySectionHeading,
  extractSections,
  getSectionsById,
  getSectionForLine,
} from "./sections";

export {
  extractHeader,
} from "./header";

export {
  extractDates,
} from "./dates";