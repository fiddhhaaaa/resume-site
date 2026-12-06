import {
  isApprovedCacheText as isApprovedBaseText,
} from "./approved-text-base";

import {
  isApprovedRelevanceText,
} from "./relevance-text";

// --------------------------------------------------
// UNIFIED APPROVED SCORING CACHE TEXT
// --------------------------------------------------

// Preserve all existing quality, structure,
// identifier and numerical validation rules.
//
// Extend validation only with explicitly controlled
// relevance message templates.
//
// Arbitrary resume and job description text must
// never be accepted.

export function isApprovedCacheText(
  value: unknown
): value is string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 2000
  ) {
    return false;
  }

  return (
    isApprovedBaseText(value) ||
    isApprovedRelevanceText(value)
  );
}