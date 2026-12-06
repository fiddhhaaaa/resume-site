import type { QualityResult } from "@/lib/quality";
import type { RelevanceResult } from "@/lib/scoring/types";

import { isApprovedCacheText } from "./approved-text";

type Validator = (value: unknown) => boolean;
type Schema = Record<string, Validator>;

function isObject(
  value: unknown
): value is Record<string, unknown> {
  if (
    value === null ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return (
    prototype === Object.prototype ||
    prototype === null
  );
}

function object(
  required: Schema,
  optional: Schema = {}
): Validator {
  return (value) => {
    if (!isObject(value)) {
      return false;
    }

    for (const key of Object.keys(value)) {
      if (
        !Object.prototype.hasOwnProperty.call(required, key) &&
        !Object.prototype.hasOwnProperty.call(optional, key)
      ) {
        return false;
      }
    }

    for (const [key, validate] of Object.entries(required)) {
      if (
        !Object.prototype.hasOwnProperty.call(value, key) ||
        !validate(value[key])
      ) {
        return false;
      }
    }

    for (const [key, validate] of Object.entries(optional)) {
      if (
        Object.prototype.hasOwnProperty.call(value, key) &&
        !validate(value[key])
      ) {
        return false;
      }
    }

    return true;
  };
}

function array(
  validate: Validator,
  maximum = 1000
): Validator {
  return (value) => {
    if (
      !Array.isArray(value) ||
      value.length > maximum
    ) {
      return false;
    }

    for (let index = 0; index < value.length; index++) {
      if (
        !Object.prototype.hasOwnProperty.call(value, index) ||
        !validate(value[index])
      ) {
        return false;
      }
    }

    return true;
  };
}

function oneOf(
  ...allowed: readonly string[]
): Validator {
  return (value) =>
    typeof value === "string" &&
    allowed.includes(value);
}

function nullable(
  validate: Validator
): Validator {
  return (value) =>
    value === null || validate(value);
}

function numberBetween(
  minimum: number,
  maximum: number
): Validator {
  return (value) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= minimum &&
    value <= maximum;
}

function integerBetween(
  minimum: number,
  maximum: number
): Validator {
  return (value) =>
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= minimum &&
    value <= maximum;
}

const booleanValue: Validator = (value) =>
  typeof value === "boolean";

const approvedText: Validator = isApprovedCacheText;

const score = numberBetween(0, 100);
const integerScore = integerBetween(0, 100);
const count = integerBetween(0, 200000);

const textArray = array(approvedText, 200);
const lineIndices = array(count, 20000);

// --------------------------------------------------
// SECTION IDENTIFIERS
// --------------------------------------------------

const sectionId = oneOf(
  "summary",
  "skills",
  "experience",
  "internships",
  "education",
  "projects",
  "certifications",
  "training",
  "achievements",
  "languages",
  "volunteering",
  "publications",
  "references",
  "interests",
  "personal-details",
  "other"
);

// --------------------------------------------------
// STRUCTURE VALIDATION
// --------------------------------------------------

const structureCategory = oneOf(
  "layout",
  "header",
  "contact",
  "section-presence",
  "section-order",
  "section-content"
);

const structureRule = object(
  {
    id: approvedText,
    category: structureCategory,

    status: oneOf(
      "pass",
      "fail",
      "uncertain",
      "not-applicable"
    ),

    message: approvedText,
    lineIndices,
  },
  {
    sectionId,
  }
);

const structureViolation = object(
  {
    code: approvedText,
    category: structureCategory,
    message: approvedText,
    lineIndices,
  },
  {
    sectionId,
  }
);

const structureResult = object({
  standardName: oneOf(
    "Posting Global Resume Structure Standard"
  ),

  standardVersion: oneOf("1.0.0"),

  status: oneOf(
    "pass",
    "fail",
    "uncertain"
  ),

  eligibleForHigherScore: booleanValue,
  maximumScore: nullable(integerScore),

  rules: array(structureRule, 100),

  violations: array(
    structureViolation,
    100
  ),

  uncertainties: array(
    structureViolation,
    100
  ),

  passedRules: count,
  failedRules: count,
  uncertainRules: count,
  notApplicableRules: count,
});

// --------------------------------------------------
// QUALITY EVIDENCE
// --------------------------------------------------

const evidence = object(
  {
    lineIndices,
  },
  {
    sectionId,
  }
);

// --------------------------------------------------
// QUALITY CRITERIA
// --------------------------------------------------

const qualityCriterion = object({
  id: approvedText,
  label: approvedText,

  status: oneOf(
    "pass",
    "partial",
    "fail",
    "unassessed"
  ),

  points: nullable(score),
  max: score,
  message: approvedText,
  evidence,
});

// --------------------------------------------------
// QUALITY ISSUES
// --------------------------------------------------

const qualityIssueFields: Schema = {
  code: approvedText,
  message: approvedText,
  lost: score,
  evidence,
};

const qualityIssue = object(
  qualityIssueFields
);

const qualityTopIssue = object({
  ...qualityIssueFields,
  module: approvedText,
});

// --------------------------------------------------
// QUALITY MODULES
// --------------------------------------------------

const qualityModule = object({
  id: oneOf(
    "structure",
    "readability",
    "contact",
    "sections",
    "summary",
    "skills",
    "achievements"
  ),

  label: approvedText,

  points: score,
  max: score,
  assessedMax: score,
  unassessedMax: score,
  coverage: score,

  criteria: array(
    qualityCriterion,
    30
  ),

  issues: array(
    qualityIssue,
    30
  ),

  passed: textArray,
  tips: textArray,
});

// --------------------------------------------------
// QUALITY CAPS
// --------------------------------------------------

const qualityCap = object({
  code: oneOf(
    "NON_SINGLE_COLUMN",
    "MANDATORY_STRUCTURE"
  ),

  max: integerScore,
  reason: approvedText,
});

// --------------------------------------------------
// COMPLETE QUALITY RESULT
// --------------------------------------------------

const qualitySchema = object({
  name: oneOf(
    "Posting Global Resume Quality Score"
  ),

  version: oneOf("1.0.0"),

  status: oneOf(
    "scored",
    "provisional"
  ),

  rawScore: integerScore,
  finalScore: integerScore,

  band: oneOf(
    "good",
    "fair",
    "poor"
  ),

  earnedPoints: score,
  assessedMax: score,

  configuredMax: (value) =>
    value === 100,

  unassessedMax: score,
  coverage: score,

  structure: structureResult,

  modules: array(
    qualityModule,
    7
  ),

  caps: array(
    qualityCap,
    10
  ),

  topIssues: array(
    qualityTopIssue,
    100
  ),

  warnings: textArray,
  notes: textArray,
});

// --------------------------------------------------
// QUALITY CONSISTENCY CHECKS
// --------------------------------------------------

function approximatelyEqual(
  first: number,
  second: number
): boolean {
  return Math.abs(first - second) < 0.011;
}

export function isQualityCachePayload(
  value: unknown
): value is QualityResult {
  if (!qualitySchema(value)) {
    return false;
  }

  const result = value as QualityResult;

  if (
    result.rawScore === null ||
    result.finalScore === null ||
    result.band === null ||
    result.structure.maximumScore === null
  ) {
    return false;
  }

  if (
    result.modules.length !== 7 ||
    new Set(
      result.modules.map(
        (module) => module.id
      )
    ).size !== 7
  ) {
    return false;
  }

  if (
    result.assessedMax < 70 ||
    result.earnedPoints > result.assessedMax ||
    !approximatelyEqual(
      result.assessedMax +
        result.unassessedMax,
      100
    )
  ) {
    return false;
  }

  if (
    result.structure.status === "uncertain" ||
    result.finalScore > result.rawScore ||
    result.finalScore >
      result.structure.maximumScore
  ) {
    return false;
  }

  if (
    result.structure.status === "fail" &&
    result.structure.maximumScore !== 79
  ) {
    return false;
  }

  if (
    result.structure.status === "pass" &&
    result.structure.maximumScore !== 100
  ) {
    return false;
  }

  if (
    result.structure.eligibleForHigherScore !==
    (result.structure.status === "pass")
  ) {
    return false;
  }

  if (
    result.status !==
    (
      result.unassessedMax > 0
        ? "provisional"
        : "scored"
    )
  ) {
    return false;
  }

  for (const module of result.modules) {
    if (
      module.points > module.assessedMax ||
      !approximatelyEqual(
        module.assessedMax +
          module.unassessedMax,
        module.max
      )
    ) {
      return false;
    }

    const criterionIds = new Set(
      module.criteria.map(
        (criterion) => criterion.id
      )
    );

    if (
      criterionIds.size !==
      module.criteria.length
    ) {
      return false;
    }

    let earned = 0;
    let assessed = 0;
    let configured = 0;

    for (const criterion of module.criteria) {
      if (criterion.max <= 0) {
        return false;
      }

      configured += criterion.max;

      if (criterion.points === null) {
        if (
          criterion.status !== "unassessed"
        ) {
          return false;
        }

        continue;
      }

      if (
        criterion.points > criterion.max
      ) {
        return false;
      }

      const expectedStatus =
        criterion.points === 0
          ? "fail"
          : criterion.points === criterion.max
            ? "pass"
            : "partial";

      if (
        criterion.status !== expectedStatus
      ) {
        return false;
      }

      earned += criterion.points;
      assessed += criterion.max;
    }

    if (
      !approximatelyEqual(
        earned,
        module.points
      ) ||
      !approximatelyEqual(
        assessed,
        module.assessedMax
      ) ||
      !approximatelyEqual(
        configured,
        module.max
      )
    ) {
      return false;
    }
  }

  const totalEarned = result.modules.reduce(
    (sum, module) => sum + module.points,
    0
  );

  const totalAssessed = result.modules.reduce(
    (sum, module) => sum + module.assessedMax,
    0
  );

  const totalConfigured = result.modules.reduce(
    (sum, module) => sum + module.max,
    0
  );

  if (
    !approximatelyEqual(
      totalEarned,
      result.earnedPoints
    ) ||
    !approximatelyEqual(
      totalAssessed,
      result.assessedMax
    ) ||
    !approximatelyEqual(
      totalConfigured,
      100
    )
  ) {
    return false;
  }

  const expectedRaw = Math.round(
    Math.round(
      (
        result.earnedPoints /
        result.assessedMax
      ) * 10000
    ) / 100
  );

  const expectedFinal = Math.min(
    expectedRaw,
    result.structure.maximumScore,
    ...result.caps.map(
      (cap) => cap.max
    )
  );

  const expectedBand =
    expectedFinal >= 80
      ? "good"
      : expectedFinal >= 60
        ? "fair"
        : "poor";

  return (
    result.rawScore === expectedRaw &&
    result.finalScore === expectedFinal &&
    result.band === expectedBand
  );
}

// --------------------------------------------------
// RELEVANCE RESULT
// --------------------------------------------------

const relevanceIssue = object({
  message: approvedText,
  lost: score,
});

const relevanceModule = object({
  id: oneOf("keywords"),

  label: oneOf(
    "Keywords and skills"
  ),

  points: numberBetween(0, 25),

  max: (value) => value === 25,

  issues: array(
    relevanceIssue,
    100
  ),

  passed: textArray,
  tips: textArray,
});

const relevanceSchema = object(
  {
    status: oneOf(
      "available",
      "not-requested",
      "insufficient-data"
    ),

    mode: oneOf(
      "job-description",
      "target-role",
      "none"
    ),

    score: nullable(integerScore),

    version: oneOf(
      "legacy-keywords-1.0.0"
    ),

    notes: textArray,
  },
  {
    module: relevanceModule,
  }
);

export function isRelevanceCachePayload(
  value: unknown
): value is RelevanceResult {
  if (!relevanceSchema(value)) {
    return false;
  }

  const result = value as RelevanceResult;

  if (result.status === "not-requested") {
    return (
      result.mode === "none" &&
      result.score === null &&
      result.module === undefined
    );
  }

  if (result.mode === "none") {
    return false;
  }

  if (result.status === "insufficient-data") {
    return (
      result.score === null &&
      result.module === undefined
    );
  }

  if (
    result.score === null ||
    !result.module
  ) {
    return false;
  }

  return (
    result.score ===
    Math.round(
      (
        result.module.points /
        result.module.max
      ) * 100
    )
  );
}