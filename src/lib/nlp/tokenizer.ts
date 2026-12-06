import {
  NLP_CONFIG,
} from "@/config/nlp";

import {
  normalizeKnowledgeTerm,
} from "@/lib/knowledge/normalize";

import type {
  NLPToken,
  TokenKind,
  TokenizationOptions,
  TokenizationResult,
} from "./types";

interface TokenPattern {
  kind: TokenKind;
  pattern: RegExp;
}

const TOKEN_PATTERNS: readonly TokenPattern[] = [
  {
    kind: "url",
    pattern:
      /(?:https?:\/\/|www\.)[^\s<>"']+/iy,
  },

  {
    kind: "email",
    pattern:
      /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/iy,
  },

  {
    kind: "currency",
    pattern:
      /(?:USD|INR|AED|EUR|GBP|SAR|[$₹€£])\s*\d+(?:,\d{3})*(?:\.\d+)?(?:[KMB])?(?![\p{L}\p{N}])/iuy,
  },

  {
    kind: "percentage",
    pattern:
      /[+-]?\d+(?:,\d{3})*(?:\.\d+)?\s*%/y,
  },

  {
    kind: "duration",
    pattern:
      /\d+(?:\.\d+)?\+?\s*(?:years?|yrs?|months?|mos?|weeks?|days?|hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/iy,
  },

  {
    kind: "date",
    pattern:
      /\d{4}-\d{2}-\d{2}(?!\d)/y,
  },

  {
    kind: "date",
    pattern:
      /\d{1,2}[/-]\d{1,2}[/-]\d{4}(?!\d)/y,
  },

  {
    kind: "technical",
    pattern:
      /(?:C\+\+|C#|F#|\.NET|\.NETCore)(?![\p{L}\p{N}_+#])/iuy,
  },

  {
    kind: "technical",
    pattern:
      /(?:CI\/CD|TCP\/IP|UI\/UX|I\/O|A\/B|R&D)(?![\p{L}\p{N}_])/iuy,
  },

  {
    kind: "technical",
    pattern:
      /[\p{L}][\p{L}\p{N}_]*(?:\.[\p{L}][\p{L}\p{N}_]*)+/uy,
  },

  {
    kind: "technical",
    pattern:
      /[\p{L}][\p{L}\p{N}_]*\d+(?![\p{L}\p{N}_])/uy,
  },

  {
    kind: "number",
    pattern:
      /[+-]?\d+(?:,\d{3})*(?:\.\d+)?(?:\+|[KMB])?(?![\p{L}\p{N}])/iuy,
  },

  {
    kind: "word",
    pattern:
      /[\p{L}\p{M}\p{N}]+(?:[-'’][\p{L}\p{M}\p{N}]+)*/uy,
  },

  {
    kind: "punctuation",
    pattern: /\p{P}/uy,
  },

  {
    kind: "symbol",
    pattern: /[^\s]/uy,
  },
];

const WHITESPACE = /\s+/uy;

function normalizeToken(
  text: string,
  kind: TokenKind
): string {
  const normalized =
    normalizeKnowledgeTerm(text);

  if (
    kind === "percentage" ||
    kind === "currency"
  ) {
    return normalized.replace(
      /\s+/gu,
      ""
    );
  }

  return normalized;
}

function trimUrlEnding(
  text: string
): string {
  return text.replace(
    /[.,;:!?]+$/u,
    ""
  );
}

function matchToken(
  text: string,
  offset: number
): {
  text: string;
  kind: TokenKind;
} | null {
  for (const entry of TOKEN_PATTERNS) {
    entry.pattern.lastIndex = offset;

    const match =
      entry.pattern.exec(text);

    if (
      !match ||
      match.index !== offset ||
      !match[0]
    ) {
      continue;
    }

    const value =
      entry.kind === "url"
        ? trimUrlEnding(match[0])
        : match[0];

    if (!value) {
      continue;
    }

    return {
      text: value,
      kind: entry.kind,
    };
  }

  return null;
}

function advancePosition(
  value: string,
  position: {
    line: number;
    column: number;
  }
): void {
  for (
    let index = 0;
    index < value.length;
    index++
  ) {
    const character = value[index];

    if (character === "\r") {
      if (value[index + 1] === "\n") {
        index++;
      }

      position.line++;
      position.column = 1;

      continue;
    }

    if (
      character === "\n" ||
      character === "\u2028" ||
      character === "\u2029"
    ) {
      position.line++;
      position.column = 1;

      continue;
    }

    position.column++;
  }
}

export function tokenizeResumeText(
  text: string,
  options: TokenizationOptions = {}
): TokenizationResult {
  if (typeof text !== "string") {
    throw new TypeError(
      "NLP input must be a string."
    );
  }

  if (
    text.length >
    NLP_CONFIG.limits.maximumTextLength
  ) {
    throw new Error(
      "NLP input exceeds maximum text length."
    );
  }

  const section =
    options.section ?? "unknown";

  if (
    !NLP_CONFIG.supportedSections
      .includes(section)
  ) {
    throw new Error(
      "Unsupported NLP section."
    );
  }

  const tokens: NLPToken[] = [];

  const position = {
    line: 1,
    column: 1,
  };

  let offset = 0;

  while (offset < text.length) {
    WHITESPACE.lastIndex = offset;

    const whitespace =
      WHITESPACE.exec(text);

    if (
      whitespace &&
      whitespace.index === offset
    ) {
      advancePosition(
        whitespace[0],
        position
      );

      offset += whitespace[0].length;

      continue;
    }

    const matched = matchToken(
      text,
      offset
    );

    if (!matched) {
      throw new Error(
        `Unable to tokenize text at offset ${offset}.`
      );
    }

    if (
      tokens.length >=
      NLP_CONFIG.limits.maximumTokens
    ) {
      throw new Error(
        "NLP token limit exceeded."
      );
    }

    const start = offset;

    const end =
      start + matched.text.length;

    tokens.push({
      index: tokens.length,

      text: matched.text,

      normalized: normalizeToken(
        matched.text,
        matched.kind
      ),

      kind: matched.kind,

      start,
      end,

      line: position.line,
      column: position.column,

      section,
    });

    advancePosition(
      matched.text,
      position
    );

    offset = end;
  }

  return {
    version: NLP_CONFIG.version,

    tokens,

    textLength: text.length,
    tokenCount: tokens.length,
    lineCount: position.line,
  };
}

export function isLexicalToken(
  token: NLPToken
): boolean {
  return (
    token.kind === "word" ||
    token.kind === "technical"
  );
}

export function isNumericToken(
  token: NLPToken
): boolean {
  return (
    token.kind === "number" ||
    token.kind === "percentage" ||
    token.kind === "currency" ||
    token.kind === "duration"
  );
}

export function isContactToken(
  token: NLPToken
): boolean {
  return (
    token.kind === "email" ||
    token.kind === "url"
  );
}

export function getLexicalTokens(
  tokens: readonly NLPToken[]
): NLPToken[] {
  return tokens.filter(
    isLexicalToken
  );
}

export function getNumericTokens(
  tokens: readonly NLPToken[]
): NLPToken[] {
  return tokens.filter(
    isNumericToken
  );
}
