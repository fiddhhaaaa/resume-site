import type {
  ParsedLine,
} from "../parsers/types";

import type {
  NormalizedLine,
} from "./types";

import {
  normalizeLine,
  normalizeForComparison,
} from "./normalize";

/**
 * Prepare logical lines in the order established
 * by the resume parser.
 *
 * Do not reconstruct or reorder PDF coordinates here.
 */
export function prepareLogicalLines(
  parsedLines: readonly ParsedLine[]
): NormalizedLine[] {
  const result: NormalizedLine[] = [];

  for (const line of parsedLines) {
    const text = normalizeLine(line.text);

    if (!text) {
      continue;
    }

    result.push({
      index: result.length,
      originalText: line.text,
      text,
      comparisonText: normalizeForComparison(text),
      page: line.page,
      columnIndex: line.columnIndex ?? null,
      source: line.source,
      originalLine: line,
    });
  }

  return result;
}

/**
 * Return normalized logical lines as continuous text.
 */
export function joinLogicalLines(
  lines: readonly NormalizedLine[]
): string {
  return lines
    .map((line) => line.text)
    .join("\n");
}