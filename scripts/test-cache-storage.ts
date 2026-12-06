import assert from "node:assert/strict";

import {
  randomBytes,
} from "node:crypto";

import {
  isCacheEnabled,
  getCacheKind,
  protectCacheKey,
  encryptCachePayload,
  decryptCachePayload,
  isPlainObject,
} from "../src/lib/cache/security";

import {
  RETENTION,
} from "../src/config/retention";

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

const previousSecret =
  process.env.SCORING_CACHE_SECRET;

const previousEnabled =
  process.env.SCORING_CACHE_ENABLED;

const secret =
  randomBytes(32).toString("hex");

process.env.SCORING_CACHE_SECRET =
  secret;

process.env.SCORING_CACHE_ENABLED =
  "true";

const qualityKey =
  `quality:${"a".repeat(64)}`;

const relevanceKey =
  `relevance:${"b".repeat(64)}`;

const payload = {
  score: 96,

  band: "good",

  modules: [
    {
      id: "structure",
      points: 10,
      max: 10,
    },
  ],
};

console.log(
  "\nPOSTING GLOBAL - CACHE STORAGE SECURITY TESTS\n"
);

try {
  test(
    "S01 - Cache enabled with valid configuration",
    () => {
      assert.equal(
        isCacheEnabled(),
        true
      );
    }
  );

  test(
    "S02 - Cache disabled by feature flag",
    () => {
      process.env.SCORING_CACHE_ENABLED =
        "false";

      try {
        assert.equal(
          isCacheEnabled(),
          false
        );

      } finally {
        process.env.SCORING_CACHE_ENABLED =
          "true";
      }
    }
  );

  test(
    "S03 - Missing secret disables cache",
    () => {
      delete process.env.SCORING_CACHE_SECRET;

      try {
        assert.equal(
          isCacheEnabled(),
          false
        );

      } finally {
        process.env.SCORING_CACHE_SECRET =
          secret;
      }
    }
  );

  test(
    "S04 - Invalid secret rejected",
    () => {
      process.env.SCORING_CACHE_SECRET =
        "invalid-secret";

      try {
        assert.equal(
          isCacheEnabled(),
          false
        );

        assert.throws(
          () => protectCacheKey(qualityKey)
        );

      } finally {
        process.env.SCORING_CACHE_SECRET =
          secret;
      }
    }
  );

  test(
    "S05 - Quality namespace recognized",
    () => {
      assert.equal(
        getCacheKind(qualityKey),
        "quality"
      );
    }
  );

  test(
    "S06 - Relevance namespace recognized",
    () => {
      assert.equal(
        getCacheKind(relevanceKey),
        "relevance"
      );
    }
  );

  test(
    "S07 - Invalid namespace rejected",
    () => {
      assert.throws(
        () => getCacheKind("invalid:key")
      );
    }
  );

  test(
    "S08 - Protected key deterministic",
    () => {
      assert.equal(
        protectCacheKey(qualityKey),
        protectCacheKey(qualityKey)
      );
    }
  );

  test(
    "S09 - Protected key differs from original",
    () => {
      assert.notEqual(
        protectCacheKey(qualityKey),
        qualityKey
      );
    }
  );

  test(
    "S10 - Protected quality key has valid format",
    () => {
      assert.match(
        protectCacheKey(qualityKey),

        /^quality:[a-f0-9]{64}$/
      );
    }
  );

  test(
    "S11 - Protected relevance key has valid format",
    () => {
      assert.match(
        protectCacheKey(relevanceKey),

        /^relevance:[a-f0-9]{64}$/
      );
    }
  );

  test(
    "S12 - Separate namespaces remain independent",
    () => {
      assert.notEqual(
        protectCacheKey(qualityKey),
        protectCacheKey(relevanceKey)
      );
    }
  );

  test(
    "S13 - Secret rotation changes protected keys",
    () => {
      const original =
        protectCacheKey(qualityKey);

      process.env.SCORING_CACHE_SECRET =
        randomBytes(32).toString("hex");

      try {
        assert.notEqual(
          protectCacheKey(qualityKey),
          original
        );

      } finally {
        process.env.SCORING_CACHE_SECRET =
          secret;
      }
    }
  );

  test(
    "S14 - Encryption round trip preserves payload",
    () => {
      const key =
        protectCacheKey(qualityKey);

      const encrypted =
        encryptCachePayload(
          payload,
          key
        );

      const decrypted =
        decryptCachePayload(
          encrypted,
          key
        );

      assert.deepEqual(
        decrypted,
        payload
      );
    }
  );

  test(
    "S15 - Encryption uses unique initialization vectors",
    () => {
      const key =
        protectCacheKey(qualityKey);

      const first =
        encryptCachePayload(
          payload,
          key
        );

      const second =
        encryptCachePayload(
          payload,
          key
        );

      assert.notEqual(
        first.iv,
        second.iv
      );

      assert.notEqual(
        first.ciphertext,
        second.ciphertext
      );
    }
  );

  test(
    "S16 - Encrypted payload contains no plaintext score fields",
    () => {
      const key =
        protectCacheKey(qualityKey);

      const encrypted =
        encryptCachePayload(
          payload,
          key
        );

      assert.equal(
        Object.hasOwn(
          encrypted,
          "score"
        ),
        false
      );

      assert.equal(
        Object.hasOwn(
          encrypted,
          "modules"
        ),
        false
      );
    }
  );

  test(
    "S17 - Wrong cache key prevents decryption",
    () => {
      const encrypted =
        encryptCachePayload(
          payload,

          protectCacheKey(qualityKey)
        );

      assert.throws(
        () =>
          decryptCachePayload(
            encrypted,

            protectCacheKey(relevanceKey)
          )
      );
    }
  );

  test(
    "S18 - Modified authentication tag rejected",
    () => {
      const key =
        protectCacheKey(qualityKey);

      const encrypted =
        encryptCachePayload(
          payload,
          key
        );

      const tag =
        Buffer.from(
          encrypted.tag,
          "hex"
        );

      tag[0] ^= 1;

      assert.throws(
        () =>
          decryptCachePayload(
            {
              ...encrypted,

              tag: tag.toString("hex"),
            },
            key
          )
      );
    }
  );

  test(
    "S19 - Modified ciphertext rejected",
    () => {
      const key =
        protectCacheKey(qualityKey);

      const encrypted =
        encryptCachePayload(
          payload,
          key
        );

      const bytes =
        Buffer.from(
          encrypted.ciphertext,
          "base64"
        );

      bytes[0] ^= 1;

      assert.throws(
        () =>
          decryptCachePayload(
            {
              ...encrypted,

              ciphertext:
                bytes.toString("base64"),
            },
            key
          )
      );
    }
  );

  test(
    "S20 - Wrong encryption secret rejected",
    () => {
      const key =
        protectCacheKey(qualityKey);

      const encrypted =
        encryptCachePayload(
          payload,
          key
        );

      process.env.SCORING_CACHE_SECRET =
        randomBytes(32).toString("hex");

      try {
        assert.throws(
          () =>
            decryptCachePayload(
              encrypted,
              key
            )
        );

      } finally {
        process.env.SCORING_CACHE_SECRET =
          secret;
      }
    }
  );

  test(
    "S21 - Invalid encrypted format rejected",
    () => {
      assert.throws(
        () =>
          decryptCachePayload(
            { invalid: true },

            protectCacheKey(qualityKey)
          )
      );
    }
  );

  test(
    "S22 - Array payload rejected",
    () => {
      assert.throws(
        () =>
          encryptCachePayload(
            [1, 2, 3],

            protectCacheKey(qualityKey)
          )
      );
    }
  );

  test(
    "S23 - Null payload rejected",
    () => {
      assert.throws(
        () =>
          encryptCachePayload(
            null,

            protectCacheKey(qualityKey)
          )
      );
    }
  );

  test(
    "S24 - Primitive payload rejected",
    () => {
      assert.throws(
        () =>
          encryptCachePayload(
            "invalid",

            protectCacheKey(qualityKey)
          )
      );
    }
  );

  test(
    "S25 - Oversized payload rejected",
    () => {
      assert.throws(
        () =>
          encryptCachePayload(
            {
              data: "a".repeat(
                513 * 1024
              ),
            },

            protectCacheKey(qualityKey)
          )
      );
    }
  );

  test(
    "S26 - Plain object validation",
    () => {
      assert.equal(
        isPlainObject({ score: 96 }),
        true
      );

      assert.equal(
        isPlainObject([]),
        false
      );

      assert.equal(
        isPlainObject(null),
        false
      );

      assert.equal(
        isPlainObject(new Date()),
        false
      );
    }
  );

  test(
    "S27 - Cache lifetime is 24 hours",
    () => {
      assert.equal(
        RETENTION.scoringCacheHours,
        24
      );
    }
  );

  test(
    "S28 - Existing retention values unchanged",
    () => {
      assert.equal(
        RETENTION.filesAfterDeliveryDays,
        90
      );

      assert.equal(
        RETENTION.unpaidOrderDays,
        7
      );

      assert.equal(
        RETENTION.unclaimedReportDays,
        7
      );

      assert.equal(
        RETENTION.emailedReportDays,
        30
      );
    }
  );

} finally {
  if (previousSecret === undefined) {
    delete process.env.SCORING_CACHE_SECRET;

  } else {
    process.env.SCORING_CACHE_SECRET =
      previousSecret;
  }

  if (previousEnabled === undefined) {
    delete process.env.SCORING_CACHE_ENABLED;

  } else {
    process.env.SCORING_CACHE_ENABLED =
      previousEnabled;
  }
}

const total = passed + failed;

console.log(
  "\n========================================"
);

console.log(
  "FINAL CACHE STORAGE SECURITY TEST SUMMARY"
);

console.log(`Total: ${total}`);

console.log(`Passed: ${passed}`);

console.log(`Failed: ${failed}`);

console.log(
  `Pass rate: ${
    ((passed / total) * 100).toFixed(2)
  }%`
);

console.log(
  "========================================"
);

if (failed > 0) {
  process.exitCode = 1;
}