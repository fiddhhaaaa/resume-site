import {
  MANIPULATION_CONFIG,
} from "@/config/manipulation";

import type {
  ManipulationToken,
  ManipulationTokenizationResult,
} from "./types";

// --------------------------------------------------
// TEXT NORMALIZATION
// --------------------------------------------------

export function normalizeManipulationText(
  value: string
): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/gu, " ")
    .trim();
}

// --------------------------------------------------
// TOKEN NORMALIZATION
// --------------------------------------------------

export function normalizeManipulationToken(
  value: string
): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .trim();
}

// --------------------------------------------------
// BOUNDED TOKENIZATION
// --------------------------------------------------

export function tokenizeManipulationText(
  text: string
): ManipulationTokenizationResult {
  const inputCharacters =
    text.length;

  const boundedText =
    text.slice(
      0,

      MANIPULATION_CONFIG.limits
        .maximumInputCharacters
    );

  const tokens: ManipulationToken[] = [];

  let truncated =
    boundedText.length <
    inputCharacters;

  // Preserve common technical tokens such as
  // C++, C#, Node.js and .NET.

  const pattern =
    /(?:\.[\p{L}\p{N}]+|[\p{L}\p{N}]+)(?:[.'_-][\p{L}\p{N}]+)*(?:\+\+|#)?/gu;

  for (
    const match of boundedText.matchAll(
      pattern
    )
  ) {
    if (
      tokens.length >=
      MANIPULATION_CONFIG.limits
        .maximumTokens
    ) {
      truncated = true;

      break;
    }

    const value = match[0];

    const normalized =
      normalizeManipulationToken(
        value
      );

    const start =
      match.index ?? 0;

    if (!normalized) {
      continue;
    }

    tokens.push({
      value,

      normalized,

      start,

      end:
        start + value.length,
    });
  }

  return {
    tokens,

    inputCharacters,

    analyzedCharacters:
      boundedText.length,

    truncated,
  };
}

// --------------------------------------------------
// LINE NORMALIZATION
// --------------------------------------------------

export function normalizeManipulationLine(
  value: string
): string {
  return normalizeManipulationText(
    value
  )
    .replace(
      /^[\s•●▪◦‣–—*-]+/u,

      ""
    )
    .replace(
      /\s+/gu,

      " "
    )
    .trim();
}