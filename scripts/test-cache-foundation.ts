import assert from "node:assert/strict";

import {
  SCORING_VERSIONS,
  getScoringVersions,
  type ScoringVersions,
} from "../src/config/scoring-versions";

import {
  PARSER_VERSION,
} from "../src/lib/parsers";

import {
  PREPROCESSING_VERSION,
} from "../src/lib/preprocessing";

import {
  QUALITY_CONFIG,
} from "../src/config/quality";

import {
  STRUCTURE_STANDARD,
} from "../src/config/structure";

import {
  sha256,
  isSha256,
  createResumeFingerprint,
  createJobDescriptionFingerprint,
} from "../src/lib/cache/fingerprint";

import {
  createQualityCacheKey,
  createRelevanceCacheKey,
  createScoringCacheKeys,
  isQualityCacheKey,
  isRelevanceCacheKey,
  type RelevanceCacheInput,
} from "../src/lib/cache/keys";

let passed = 0;
let failed = 0;

function test(
  name: string,
  run: () => void
): void {
  try {
    run();

    passed++;

    console.log(`PASS - ${name}`);
  } catch (error) {
    failed++;

    console.error(`FAIL - ${name}`);

    console.error(error);
  }
}

const resumeA = Buffer.from(
  "Synthetic resume file A",
  "utf8"
);

const resumeB = Buffer.from(
  "Synthetic resume file B",
  "utf8"
);

const fingerprintA =
  createResumeFingerprint(resumeA);

const fingerprintB =
  createResumeFingerprint(resumeB);

const base: RelevanceCacheInput = {
  resumeFingerprint: fingerprintA,

  level: "experienced",

  applyingTo: "IN",

  role: "data-analyst",

  jobAd:
    "Python, SQL and Power BI required.",
};

const baseKeys =
  createScoringCacheKeys(base);

function changeVersion(
  key: keyof ScoringVersions
): ScoringVersions {
  return {
    ...SCORING_VERSIONS,

    [key]: `${SCORING_VERSIONS[key]}-test`,
  };
}

console.log(
  "\nPOSTING GLOBAL - CACHE FOUNDATION TESTS\n"
);

// =====================================
// FINGERPRINT TESTS
// =====================================

test(
  "C01 - SHA-256 matches known reference",
  () => {
    assert.equal(
      sha256("abc"),
      "ba7816bf8f01cfea414140de5dae2223" +
        "b00361a396177a9cb410ff61f20015ad"
    );
  }
);

test(
  "C02 - Identical file bytes produce identical fingerprints",
  () => {
    assert.equal(
      createResumeFingerprint(
        Buffer.from(resumeA)
      ),
      fingerprintA
    );
  }
);

test(
  "C03 - Different file bytes produce different fingerprints",
  () => {
    assert.notEqual(
      fingerprintA,
      fingerprintB
    );
  }
);

test(
  "C04 - Fingerprint has valid SHA-256 format",
  () => {
    assert.equal(
      isSha256(fingerprintA),
      true
    );

    assert.equal(
      fingerprintA.length,
      64
    );
  }
);

test(
  "C05 - Empty resume cannot be fingerprinted",
  () => {
    assert.throws(() =>
      createResumeFingerprint(
        Buffer.alloc(0)
      )
    );
  }
);

test(
  "C06 - Invalid SHA-256 strings are rejected",
  () => {
    assert.equal(
      isSha256("invalid"),
      false
    );

    assert.equal(
      isSha256(null),
      false
    );

    assert.equal(
      isSha256("z".repeat(64)),
      false
    );
  }
);

test(
  "C07 - Identical job descriptions produce identical fingerprints",
  () => {
    assert.equal(
      createJobDescriptionFingerprint(
        base.jobAd
      ),

      createJobDescriptionFingerprint(
        base.jobAd
      )
    );
  }
);

test(
  "C08 - Changed job description produces different fingerprint",
  () => {
    assert.notEqual(
      createJobDescriptionFingerprint(
        base.jobAd
      ),

      createJobDescriptionFingerprint(
        "Java and Spring Boot required."
      )
    );
  }
);

test(
  "C09 - Exact job description input is preserved",
  () => {
    assert.notEqual(
      createJobDescriptionFingerprint(
        "Python"
      ),

      createJobDescriptionFingerprint(
        "python"
      )
    );

    assert.notEqual(
      createJobDescriptionFingerprint(
        "Python"
      ),

      createJobDescriptionFingerprint(
        "Python "
      )
    );
  }
);

test(
  "C10 - Empty job description can be fingerprinted",
  () => {
    assert.equal(
      isSha256(
        createJobDescriptionFingerprint("")
      ),
      true
    );
  }
);

// =====================================
// VERSION REGISTRY TESTS
// =====================================

test(
  "C11 - Parser version matches existing parser",
  () => {
    assert.equal(
      SCORING_VERSIONS.parser,
      PARSER_VERSION
    );
  }
);

test(
  "C12 - Preprocessing version matches existing engine",
  () => {
    assert.equal(
      SCORING_VERSIONS.preprocessing,
      PREPROCESSING_VERSION
    );
  }
);

test(
  "C13 - Structure version matches existing standard",
  () => {
    assert.equal(
      SCORING_VERSIONS.structure,
      STRUCTURE_STANDARD.version
    );
  }
);

test(
  "C14 - Quality version matches existing configuration",
  () => {
    assert.equal(
      SCORING_VERSIONS.quality,
      QUALITY_CONFIG.version
    );
  }
);

test(
  "C15 - Version registry is immutable",
  () => {
    assert.equal(
      Object.isFrozen(
        SCORING_VERSIONS
      ),
      true
    );
  }
);

test(
  "C16 - Version snapshot is a separate object",
  () => {
    const snapshot =
      getScoringVersions();

    assert.deepEqual(
      snapshot,
      SCORING_VERSIONS
    );

    assert.notEqual(
      snapshot,
      SCORING_VERSIONS
    );
  }
);

// =====================================
// CACHE KEY TESTS
// =====================================

test(
  "C17 - Quality key is deterministic",
  () => {
    assert.equal(
      createQualityCacheKey(base),
      baseKeys.quality
    );
  }
);

test(
  "C18 - Relevance key is deterministic",
  () => {
    assert.equal(
      createRelevanceCacheKey(base),
      baseKeys.relevance
    );
  }
);

test(
  "C19 - Different resume invalidates both keys",
  () => {
    const keys = createScoringCacheKeys({
      ...base,

      resumeFingerprint:
        fingerprintB,
    });

    assert.notEqual(
      keys.quality,
      baseKeys.quality
    );

    assert.notEqual(
      keys.relevance,
      baseKeys.relevance
    );
  }
);

test(
  "C20 - Career level invalidates both keys",
  () => {
    const keys = createScoringCacheKeys({
      ...base,

      level: "fresher",
    });

    assert.notEqual(
      keys.quality,
      baseKeys.quality
    );

    assert.notEqual(
      keys.relevance,
      baseKeys.relevance
    );
  }
);

test(
  "C21 - Target country invalidates both keys",
  () => {
    const keys = createScoringCacheKeys({
      ...base,

      applyingTo: "AE",
    });

    assert.notEqual(
      keys.quality,
      baseKeys.quality
    );

    assert.notEqual(
      keys.relevance,
      baseKeys.relevance
    );
  }
);

test(
  "C22 - Changed role preserves quality key",
  () => {
    const keys = createScoringCacheKeys({
      ...base,

      role: "software-developer",
    });

    assert.equal(
      keys.quality,
      baseKeys.quality
    );

    assert.notEqual(
      keys.relevance,
      baseKeys.relevance
    );
  }
);

test(
  "C23 - Changed job description preserves quality key",
  () => {
    const keys = createScoringCacheKeys({
      ...base,

      jobAd:
        "Java and Spring Boot required.",
    });

    assert.equal(
      keys.quality,
      baseKeys.quality
    );

    assert.notEqual(
      keys.relevance,
      baseKeys.relevance
    );
  }
);

test(
  "C24 - No role or job description requires no relevance cache",
  () => {
    const keys = createScoringCacheKeys({
      ...base,

      role: null,

      jobAd: "",
    });

    assert.equal(
      keys.quality,
      baseKeys.quality
    );

    assert.equal(
      keys.relevance,
      null
    );
  }
);

test(
  "C25 - Whitespace-only job description requires no relevance cache",
  () => {
    assert.equal(
      createRelevanceCacheKey({
        ...base,

        role: null,

        jobAd: "   \n\t ",
      }),

      null
    );
  }
);

test(
  "C26 - Role-only relevance receives a cache key",
  () => {
    assert.equal(
      isRelevanceCacheKey(
        createRelevanceCacheKey({
          ...base,

          jobAd: "",
        })
      ),

      true
    );
  }
);

test(
  "C27 - Job-description-only relevance receives a cache key",
  () => {
    assert.equal(
      isRelevanceCacheKey(
        createRelevanceCacheKey({
          ...base,

          role: null,
        })
      ),

      true
    );
  }
);

// =====================================
// VERSION INVALIDATION TESTS
// =====================================

test(
  "C28 - Parser version invalidates both keys",
  () => {
    const keys = createScoringCacheKeys(
      base,

      changeVersion("parser")
    );

    assert.notEqual(
      keys.quality,
      baseKeys.quality
    );

    assert.notEqual(
      keys.relevance,
      baseKeys.relevance
    );
  }
);

test(
  "C29 - Preprocessing version invalidates both keys",
  () => {
    const keys = createScoringCacheKeys(
      base,

      changeVersion("preprocessing")
    );

    assert.notEqual(
      keys.quality,
      baseKeys.quality
    );

    assert.notEqual(
      keys.relevance,
      baseKeys.relevance
    );
  }
);

test(
  "C30 - Structure version invalidates quality only",
  () => {
    const keys = createScoringCacheKeys(
      base,

      changeVersion("structure")
    );

    assert.notEqual(
      keys.quality,
      baseKeys.quality
    );

    assert.equal(
      keys.relevance,
      baseKeys.relevance
    );
  }
);

test(
  "C31 - Quality version invalidates quality only",
  () => {
    const keys = createScoringCacheKeys(
      base,

      changeVersion("quality")
    );

    assert.notEqual(
      keys.quality,
      baseKeys.quality
    );

    assert.equal(
      keys.relevance,
      baseKeys.relevance
    );
  }
);

test(
  "C32 - Relevance version invalidates relevance only",
  () => {
    const keys = createScoringCacheKeys(
      base,

      changeVersion("relevance")
    );

    assert.equal(
      keys.quality,
      baseKeys.quality
    );

    assert.notEqual(
      keys.relevance,
      baseKeys.relevance
    );
  }
);

test(
  "C33 - Knowledge base version invalidates relevance only",
  () => {
    const keys = createScoringCacheKeys(
      base,

      changeVersion("knowledgeBase")
    );

    assert.equal(
      keys.quality,
      baseKeys.quality
    );

    assert.notEqual(
      keys.relevance,
      baseKeys.relevance
    );
  }
);

test(
  "C34 - Scoring engine version invalidates both keys",
  () => {
    const keys = createScoringCacheKeys(
      base,

      changeVersion("scoringEngine")
    );

    assert.notEqual(
      keys.quality,
      baseKeys.quality
    );

    assert.notEqual(
      keys.relevance,
      baseKeys.relevance
    );
  }
);

test(
  "C35 - Cache schema version invalidates both keys",
  () => {
    const keys = createScoringCacheKeys(
      base,

      changeVersion("cacheSchema")
    );

    assert.notEqual(
      keys.quality,
      baseKeys.quality
    );

    assert.notEqual(
      keys.relevance,
      baseKeys.relevance
    );
  }
);

// =====================================
// VALIDATION AND PRIVACY TESTS
// =====================================

test(
  "C36 - Invalid resume fingerprint is rejected",
  () => {
    assert.throws(() =>
      createQualityCacheKey({
        ...base,

        resumeFingerprint:
          "invalid-fingerprint",
      })
    );
  }
);

test(
  "C37 - Invalid career level and market are rejected",
  () => {
    assert.throws(() =>
      createQualityCacheKey({
        ...base,

        level:
          "invalid" as RelevanceCacheInput["level"],
      })
    );

    assert.throws(() =>
      createQualityCacheKey({
        ...base,

        applyingTo:
          "invalid" as RelevanceCacheInput["applyingTo"],
      })
    );
  }
);

test(
  "C38 - Invalid version definitions are rejected",
  () => {
    assert.throws(() =>
      createQualityCacheKey(
        base,

        {
          ...SCORING_VERSIONS,

          parser: "",
        }
      )
    );
  }
);

test(
  "C39 - Cache keys use separate namespaces",
  () => {
    assert.equal(
      isQualityCacheKey(
        baseKeys.quality
      ),
      true
    );

    assert.equal(
      isRelevanceCacheKey(
        baseKeys.relevance
      ),
      true
    );

    assert.equal(
      isQualityCacheKey(
        baseKeys.relevance
      ),
      false
    );

    assert.equal(
      isRelevanceCacheKey(
        baseKeys.quality
      ),
      false
    );
  }
);

test(
  "C40 - Cache keys contain no readable resume or job description content",
  () => {
    const privateInput = {
      ...base,

      jobAd:
        "Private candidate email: test@example.com",

      role:
        "private-target-role",
    };

    const keys =
      createScoringCacheKeys(
        privateInput
      );

    const serialized =
      JSON.stringify(keys);

    assert.equal(
      serialized.includes(
        "test@example.com"
      ),
      false
    );

    assert.equal(
      serialized.includes(
        privateInput.jobAd
      ),
      false
    );

    assert.equal(
      serialized.includes(
        privateInput.role
      ),
      false
    );

    assert.equal(
      serialized.includes(
        fingerprintA
      ),
      false
    );

    assert.equal(
      serialized.includes(
        resumeA.toString("utf8")
      ),
      false
    );
  }
);

// =====================================
// FINAL TEST SUMMARY
// =====================================

const total = passed + failed;

const passRate =
  total === 0
    ? 0
    : (passed / total) * 100;

console.log(
  "\n========================================"
);

console.log(
  "FINAL CACHE FOUNDATION TEST SUMMARY"
);

console.log(`Total: ${total}`);

console.log(`Passed: ${passed}`);

console.log(`Failed: ${failed}`);

console.log(
  `Pass rate: ${passRate.toFixed(2)}%`
);

console.log(
  "========================================"
);

if (failed > 0) {
  process.exitCode = 1;
}