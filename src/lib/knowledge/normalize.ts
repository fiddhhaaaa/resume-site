import {
  KNOWLEDGE_CONFIG,
} from "@/config/knowledge";

export function normalizeKnowledgeTerm(
  value: string
): string {
  if (typeof value !== "string") {
    return "";
  }

  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\u00df/g, "ss")
    .replace(/\u03c2/g, "\u03c3")
    .replace(/\u2019/g, "'")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/gu, " ")
    .trim();
}

export function prepareLookupTerm(
  value: string
): string {
  const normalized =
    normalizeKnowledgeTerm(value);

  if (
    normalized.length >
    KNOWLEDGE_CONFIG.lookup.maximumQueryLength
  ) {
    throw new Error(
      "Knowledge lookup term is too long."
    );
  }

  return normalized;
}

export function resolveLookupLimit(
  value?: number
): number {
  if (value === undefined) {
    return KNOWLEDGE_CONFIG.lookup.defaultLimit;
  }

  if (
    !Number.isSafeInteger(value) ||
    value < 1
  ) {
    throw new Error(
      "Invalid knowledge lookup limit."
    );
  }

  return Math.min(
    value,
    KNOWLEDGE_CONFIG.lookup.maximumLimit
  );
}

export function prepareLookupTerms(
  values: readonly string[]
): string[] {
  if (
    values.length >
    KNOWLEDGE_CONFIG.lookup.maximumBatchTerms
  ) {
    throw new Error(
      "Too many knowledge lookup terms."
    );
  }

  return [
    ...new Set(
      values
        .map(prepareLookupTerm)
        .filter(Boolean)
    ),
  ];
}
