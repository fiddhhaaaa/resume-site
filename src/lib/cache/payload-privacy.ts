// --------------------------------------------------
// SCORING CACHE PAYLOAD PRIVACY
// --------------------------------------------------

// Only explicitly approved scoring fields may be
// included in a cache payload.
//
// Unknown fields are rejected instead of silently
// removing them from the scoring result.

const ALLOWED_FIELDS = new Set([
  "name",
  "version",
  "status",
  "rawScore",
  "finalScore",
  "band",
  "earnedPoints",
  "assessedMax",
  "configuredMax",
  "unassessedMax",
  "coverage",
  "structure",
  "modules",
  "caps",
  "topIssues",
  "warnings",
  "notes",

  "standardName",
  "standardVersion",
  "eligibleForHigherScore",
  "maximumScore",
  "rules",
  "violations",
  "uncertainties",
  "passedRules",
  "failedRules",
  "uncertainRules",
  "notApplicableRules",

  "id",
  "category",
  "message",
  "lineIndices",
  "sectionId",
  "code",
  "label",
  "points",
  "max",
  "criteria",
  "issues",
  "passed",
  "tips",
  "evidence",
  "lost",
  "reason",
  "module",

  "mode",
  "score",
]);

const MAX_DEPTH = 20;
const MAX_ARRAY_LENGTH = 20000;
const MAX_STRING_LENGTH = 2000;
const MAX_OBJECT_FIELDS = 40;
const MAX_NODES = 100000;

// --------------------------------------------------
// PERSONAL INFORMATION SAFEGUARDS
// --------------------------------------------------

const EMAIL_RE =
  /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

const URL_RE =
  /(?:https?:\/\/|www\.|mailto:|linkedin\.com\/|github\.com\/)/i;

const LONG_NUMBER_RE =
  /(?:\+?\d[\s().-]*){8,}/;

const CONTROL_CHARACTER_RE =
  /[\u0000-\u001F\u007F]/;

// --------------------------------------------------
// PLAIN OBJECT VALIDATION
// --------------------------------------------------

function isPlainObject(
  value: unknown
): value is Record<string, unknown> {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return false;
  }

  const prototype =
    Object.getPrototypeOf(value);

  return (
    prototype === Object.prototype ||
    prototype === null
  );
}

// --------------------------------------------------
// STRING SAFETY CHECK
// --------------------------------------------------

function isSafeString(
  value: string
): boolean {
  if (
    value.length === 0 ||
    value.length > MAX_STRING_LENGTH
  ) {
    return false;
  }

  if (
    EMAIL_RE.test(value) ||
    URL_RE.test(value) ||
    LONG_NUMBER_RE.test(value) ||
    CONTROL_CHARACTER_RE.test(value)
  ) {
    return false;
  }

  return true;
}

// --------------------------------------------------
// RECURSIVE PRIVACY CHECK
// --------------------------------------------------

export function passesCachePrivacyCheck(
  payload: unknown
): boolean {
  if (!isPlainObject(payload)) {
    return false;
  }

  let visitedNodes = 0;

  const ancestors =
    new WeakSet<object>();

  function visit(
    value: unknown,
    depth: number
  ): boolean {
    visitedNodes++;

    if (
      depth > MAX_DEPTH ||
      visitedNodes > MAX_NODES
    ) {
      return false;
    }

    if (
      value === null ||
      typeof value === "boolean"
    ) {
      return true;
    }

    if (typeof value === "number") {
      return Number.isFinite(value);
    }

    if (typeof value === "string") {
      return isSafeString(value);
    }

    if (
      typeof value !== "object" ||
      value === null
    ) {
      return false;
    }

    if (ancestors.has(value)) {
      return false;
    }

    ancestors.add(value);

    try {
      if (Array.isArray(value)) {
        if (
          value.length >
          MAX_ARRAY_LENGTH
        ) {
          return false;
        }

        for (const item of value) {
          if (!visit(item, depth + 1)) {
            return false;
          }
        }

        return true;
      }

      if (!isPlainObject(value)) {
        return false;
      }

      const entries =
        Object.entries(value);

      if (
        entries.length >
        MAX_OBJECT_FIELDS
      ) {
        return false;
      }

      for (const [key, item] of entries) {
        if (!ALLOWED_FIELDS.has(key)) {
          return false;
        }

        if (!visit(item, depth + 1)) {
          return false;
        }
      }

      return true;
    } finally {
      ancestors.delete(value);
    }
  }

  return visit(payload, 0);
}