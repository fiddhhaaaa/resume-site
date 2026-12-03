/**
 * Normalize extracted resume text without destroying
 * meaningful punctuation or technical terminology.
 */

export function normalizeLine(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[\u00A0\u2007\u202F]/g, " ")
    .replace(/\uFB00/g, "ff")
    .replace(/\uFB01/g, "fi")
    .replace(/\uFB02/g, "fl")
    .replace(/\uFB03/g, "ffi")
    .replace(/\uFB04/g, "ffl")
    .replace(/\uFEFF/g, "")
    .replace(/\u00AD/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export function normalizeText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(normalizeLine)
    .filter((line) => line.length > 0)
    .join("\n");
}

/**
 * Used for case-insensitive comparisons.
 * Original capitalization remains available separately.
 */
export function normalizeForComparison(
  text: string
): string {
  return normalizeLine(text).toLowerCase();
}

/**
 * Normalize heading punctuation without applying
 * these transformations to general resume content.
 */
export function normalizeHeading(
  text: string
): string {
  return normalizeForComparison(text)
    .replace(/&/g, " and ")
    .replace(/[:;]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Basic whitespace-based word count.
 * Not an NLP token count.
 */
export function countWords(text: string): number {
  const normalized = normalizeText(text);

  if (!normalized) {
    return 0;
  }

  return normalized
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word))
    .length;
}