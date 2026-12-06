import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";

import { db } from "../src/lib/db";
import { extractResumeText } from "../src/lib/parsers";
import { scoreAndSaveReport } from "../src/lib/cache/scoring-service";
import { createResumeFingerprint } from "../src/lib/cache/fingerprint";
import { createScoringCacheKeys } from "../src/lib/cache/keys";

import {
  protectCacheKey,
  decryptCachePayload,
  isCacheEnabled,
} from "../src/lib/cache/security";

import {
  isQualityCachePayload,
  isRelevanceCachePayload,
} from "../src/lib/cache/payload-schema";

import {
  passesCachePrivacyCheck,
} from "../src/lib/cache/payload-privacy";

type ScoreInput = Parameters<typeof scoreAndSaveReport>[0];

const DEVELOPMENT_HOST =
  "ep-lingering-unit-bbs5kwi8-pooler.c-15.us-east-1.aws.neon.tech";

const JOB_AD =
  "Python SQL JavaScript PostgreSQL REST API Git";

const OTHER_JOB_AD = "Python";

const originalFlag =
  process.env.SCORING_CACHE_ENABLED;

const createdClaims = new Set<string>();
const testKeys = new Set<string>();

let passed = 0;
let failed = 0;

function verifyDevelopmentDatabase(): string {
  const url = process.env.DATABASE_URL;

  if (!url) {
    throw new Error("DATABASE_URL is missing.");
  }

  if (new URL(url).hostname !== DEVELOPMENT_HOST) {
    throw new Error(
      "Safety check failed. Only the development database is permitted."
    );
  }

  return url;
}

async function test(
  name: string,
  callback: () => void | Promise<void>
): Promise<void> {
  try {
    await callback();
    passed++;
    console.log(`PASS - ${name}`);
  } catch {
    failed++;
    console.error(`FAIL - ${name}`);
  }
}

function restoreFlag(): void {
  if (originalFlag === undefined) {
    delete process.env.SCORING_CACHE_ENABLED;
  } else {
    process.env.SCORING_CACHE_ENABLED =
      originalFlag;
  }
}

async function main(): Promise<void> {
  const databaseUrl =
    verifyDevelopmentDatabase();

  process.env.SCORING_CACHE_ENABLED = "true";

  assert.equal(
    isCacheEnabled(),
    true,
    "Valid cache configuration is required."
  );

  const sql = db();

  const secondary = postgres(databaseUrl, {
    ssl: "require",
    prepare: false,
    max: 1,
  });

  try {
    console.log(
      "\nPOSTING GLOBAL - LIVE CACHE INTEGRATION TESTS\n"
    );

    console.log(
      "Development database safety check passed."
    );

    const original = await readFile(
      path.join(
        process.cwd(),
        "tests",
        "fixtures",
        "resumes",
        "single-column",
        "T01_standard.pdf"
      )
    );

    // Unique test bytes prevent interference with
    // existing website cache entries.
    const buffer = Buffer.concat([
      original,
      Buffer.from(
        `\n% cache-integration-${randomUUID()}\n`
      ),
    ]);

    const parsed = await extractResumeText(
      buffer,
      "T01_standard.pdf"
    );

    const input: ScoreInput = {
      parsed,
      level: "experienced",
      applyingTo: "IN",
      role: null,
      jobAd: JOB_AD,
    };

    function getKeys(jobAd: string) {
      const keys = createScoringCacheKeys({
        resumeFingerprint:
          createResumeFingerprint(buffer),
        level: input.level,
        applyingTo: input.applyingTo,
        role: input.role,
        jobAd,
      });

      const quality =
        protectCacheKey(keys.quality);

      const relevance = keys.relevance
        ? protectCacheKey(keys.relevance)
        : null;

      testKeys.add(quality);

      if (relevance) {
        testKeys.add(relevance);
      }

      return { quality, relevance };
    }

    const keys = getKeys(JOB_AD);
    const otherKeys = getKeys(OTHER_JOB_AD);

    assert.ok(keys.relevance);
    assert.ok(otherKeys.relevance);

    const qualityKey = keys.quality;
    const relevanceKey = keys.relevance;
    const otherRelevanceKey =
      otherKeys.relevance;

    async function submit(jobAd = JOB_AD) {
      const saved = await scoreAndSaveReport(
        { ...input, jobAd },
        buffer
      );

      createdClaims.add(saved.claimId);

      return saved;
    }

    async function cacheRow(key: string) {
      const rows = await sql`
        SELECT
          cache_key,
          cache_kind,
          payload,
          created_at,
          expires_at
        FROM public.scoring_cache
        WHERE cache_key = ${key}
      `;

      return rows[0] ?? null;
    }

    async function reportRow(claimId: string) {
      const rows = await sql`
        SELECT id, claim_id, token, result
        FROM public.reports
        WHERE claim_id = ${claimId}
      `;

      assert.equal(rows.length, 1);

      return rows[0];
    }

    async function associationCount(
      key: string
    ): Promise<number> {
      const rows = await sql`
        SELECT count(*)::int AS count
        FROM public.scoring_cache_reports
        WHERE cache_key = ${key}
      `;

      return Number(rows[0].count);
    }

    // -----------------------------------------
    // INITIAL CACHE MISS
    // -----------------------------------------

    const first = await submit();

    await test(
      "L01 - Initial quality cache miss",
      () => {
        assert.equal(
          first.cache.quality,
          "miss"
        );
      }
    );

    await test(
      "L02 - Initial relevance cache miss",
      () => {
        assert.equal(
          first.cache.relevance,
          "miss"
        );
      }
    );

    await test(
      "L03 - Expected scores preserved",
      () => {
        assert.equal(first.result.total, 96);
        assert.equal(
          first.result.relevance?.score,
          48
        );
      }
    );

    const initialQuality =
      await cacheRow(qualityKey);

    const initialRelevance =
      await cacheRow(relevanceKey);

    await test(
      "L04 - Both cache entries stored",
      () => {
        assert.ok(initialQuality);
        assert.ok(initialRelevance);
      }
    );

    assert.ok(initialQuality);
    assert.ok(initialRelevance);

    // -----------------------------------------
    // CACHE REUSE
    // -----------------------------------------

    const second = await submit();

    await test(
      "L05 - Actual quality cache hit",
      () => {
        assert.equal(
          second.cache.quality,
          "hit"
        );
      }
    );

    await test(
      "L06 - Actual relevance cache hit",
      () => {
        assert.equal(
          second.cache.relevance,
          "hit"
        );
      }
    );

    await test(
      "L07 - Cached and fresh results identical",
      () => {
        assert.deepEqual(
          second.result,
          first.result
        );
      }
    );

    const firstReport =
      await reportRow(first.claimId);

    const secondReport =
      await reportRow(second.claimId);

    await test(
      "L08 - Independent report credentials",
      () => {
        assert.notEqual(
          firstReport.id,
          secondReport.id
        );

        assert.notEqual(
          firstReport.claim_id,
          secondReport.claim_id
        );

        assert.notEqual(
          firstReport.token,
          secondReport.token
        );
      }
    );

    await test(
      "L09 - Quality expiration unchanged",
      async () => {
        const row = await cacheRow(qualityKey);

        assert.ok(row);

        assert.deepEqual(
          row.expires_at,
          initialQuality.expires_at
        );

        assert.deepEqual(
          row.created_at,
          initialQuality.created_at
        );
      }
    );

    await test(
      "L10 - Relevance expiration unchanged",
      async () => {
        const row =
          await cacheRow(relevanceKey);

        assert.ok(row);

        assert.deepEqual(
          row.expires_at,
          initialRelevance.expires_at
        );
      }
    );

    await test(
      "L11 - Both reports linked independently",
      async () => {
        assert.equal(
          await associationCount(qualityKey),
          2
        );

        assert.equal(
          await associationCount(relevanceKey),
          2
        );
      }
    );

    // -----------------------------------------
    // ENCRYPTION AND PRIVACY
    // -----------------------------------------

    await test(
      "L12 - Quality payload encrypted",
      () => {
        const payload =
          initialQuality.payload;

        assert.equal(payload.version, 1);
        assert.equal(
          typeof payload.ciphertext,
          "string"
        );

        assert.deepEqual(
          Object.keys(payload).sort(),
          ["ciphertext", "iv", "tag", "version"]
        );
      }
    );

    await test(
      "L13 - Relevance payload encrypted",
      () => {
        const payload =
          initialRelevance.payload;

        assert.equal(payload.version, 1);

        assert.deepEqual(
          Object.keys(payload).sort(),
          ["ciphertext", "iv", "tag", "version"]
        );
      }
    );

    await test(
      "L14 - Decrypted quality passes validation",
      () => {
        const payload = decryptCachePayload(
          initialQuality.payload,
          qualityKey
        );

        assert.equal(
          passesCachePrivacyCheck(payload),
          true
        );

        assert.equal(
          isQualityCachePayload(payload),
          true
        );
      }
    );

    await test(
      "L15 - Decrypted relevance passes validation",
      () => {
        const payload = decryptCachePayload(
          initialRelevance.payload,
          relevanceKey
        );

        assert.equal(
          passesCachePrivacyCheck(payload),
          true
        );

        assert.equal(
          isRelevanceCachePayload(payload),
          true
        );
      }
    );

    await test(
      "L16 - Raw job description not stored in cache",
      () => {
        const payload = decryptCachePayload(
          initialRelevance.payload,
          relevanceKey
        );

        assert.equal(
          JSON.stringify(payload).includes(JOB_AD),
          false
        );
      }
    );

    // -----------------------------------------
    // INDEPENDENT CACHE KEYS
    // -----------------------------------------

    const changed = await submit(OTHER_JOB_AD);

    await test(
      "L17 - Changed JD reuses quality",
      () => {
        assert.equal(
          changed.cache.quality,
          "hit"
        );

        assert.equal(changed.result.total, 96);
      }
    );

    await test(
      "L18 - Changed JD creates separate relevance",
      () => {
        assert.equal(
          changed.cache.relevance,
          "miss"
        );

        assert.equal(
          changed.result.relevance?.status,
          "insufficient-data"
        );

        assert.notEqual(
          relevanceKey,
          otherRelevanceKey
        );
      }
    );

    const withoutJD = await submit("");

    await test(
      "L19 - Empty JD needs no relevance cache",
      () => {
        assert.equal(
          withoutJD.cache.quality,
          "hit"
        );

        assert.equal(
          withoutJD.cache.relevance,
          "not-requested"
        );
      }
    );

    // -----------------------------------------
    // EXPIRATION
    // -----------------------------------------

    await sql`
      UPDATE public.scoring_cache
      SET
        created_at = now() - interval '25 hours',
        expires_at = now() - interval '1 hour'
      WHERE cache_key = ${qualityKey}
    `;

    const expired = await submit();

    await test(
      "L20 - Expired quality cache not reused",
      () => {
        assert.equal(
          expired.cache.quality,
          "miss"
        );

        assert.equal(
          expired.result.total,
          96
        );
      }
    );

    await test(
      "L21 - Expired entry replaced",
      async () => {
        const row = await cacheRow(qualityKey);

        assert.ok(row);

        assert.ok(
          new Date(row.expires_at).getTime() >
            Date.now()
        );
      }
    );

    await test(
      "L22 - Quality expiry does not invalidate relevance",
      () => {
        assert.equal(
          expired.cache.relevance,
          "hit"
        );
      }
    );

    // -----------------------------------------
    // INVALID PAYLOAD RECOVERY
    // -----------------------------------------

    await sql`
      UPDATE public.scoring_cache
      SET payload = '{"invalid":true}'::jsonb
      WHERE cache_key = ${relevanceKey}
    `;

    const recovered = await submit();

    await test(
      "L23 - Invalid payload safely recomputed",
      () => {
        assert.equal(
          recovered.cache.relevance,
          "miss"
        );

        assert.equal(
          recovered.result.relevance?.score,
          48
        );
      }
    );

    await test(
      "L24 - Invalid payload replaced",
      async () => {
        const row =
          await cacheRow(relevanceKey);

        assert.ok(row);

        const payload = decryptCachePayload(
          row.payload,
          relevanceKey
        );

        assert.equal(
          isRelevanceCachePayload(payload),
          true
        );
      }
    );

    // -----------------------------------------
    // REPORT DELETION AND INVALIDATION
    // -----------------------------------------

    await sql`
      DELETE FROM public.reports
      WHERE claim_id = ${recovered.claimId}
    `;

    await test(
      "L25 - Report deletion invalidates quality",
      async () => {
        assert.equal(
          await cacheRow(qualityKey),
          null
        );
      }
    );

    await test(
      "L26 - Report deletion invalidates relevance",
      async () => {
        assert.equal(
          await cacheRow(relevanceKey),
          null
        );
      }
    );

    await test(
      "L27 - Invalidated cache associations removed",
      async () => {
        assert.equal(
          await associationCount(qualityKey),
          0
        );

        assert.equal(
          await associationCount(relevanceKey),
          0
        );
      }
    );

    // -----------------------------------------
    // CONCURRENT SUBMISSIONS
    // -----------------------------------------

    const concurrent =
      await Promise.allSettled([
        submit(),
        submit(),
        submit(),
      ]);

    await test(
      "L28 - Concurrent submissions succeed",
      () => {
        assert.ok(
          concurrent.every(
            (item) =>
              item.status === "fulfilled"
          )
        );
      }
    );

    const completed = concurrent.flatMap(
      (item) =>
        item.status === "fulfilled"
          ? [item.value]
          : []
    );

    await test(
      "L29 - Concurrent results consistent",
      () => {
        assert.equal(completed.length, 3);

        for (const item of completed) {
          assert.deepEqual(
            item.result,
            first.result
          );
        }
      }
    );

    await test(
      "L30 - Concurrent claims remain unique",
      () => {
        assert.equal(
          new Set(
            completed.map(
              (item) => item.claimId
            )
          ).size,
          3
        );
      }
    );

    await test(
      "L31 - Concurrent cache associations correct",
      async () => {
        assert.equal(
          await associationCount(qualityKey),
          3
        );

        assert.equal(
          await associationCount(relevanceKey),
          3
        );
      }
    );

    // -----------------------------------------
    // FAILURE FALLBACK
    // -----------------------------------------

    let releaseLock!: () => void;

    const releasePromise =
      new Promise<void>((resolve) => {
        releaseLock = resolve;
      });

    let signalLocked!: () => void;

    const lockedPromise =
      new Promise<void>((resolve) => {
        signalLocked = resolve;
      });

    const lockTask = secondary.begin(
      async (tx) => {
        await tx`
          SELECT cache_key
          FROM public.scoring_cache
          WHERE cache_key = ${qualityKey}
          FOR UPDATE
        `;

        signalLocked();

        await releasePromise;
      }
    );

    try {
      await Promise.race([
        lockedPromise,
        lockTask.then(() => {
          throw new Error(
            "Cache lock ended unexpectedly."
          );
        }),
      ]);

      const fallback = await submit();

      await test(
        "L32 - Cache lock failure uses fallback",
        () => {
          assert.equal(
            fallback.cache.quality,
            "bypassed"
          );

          assert.equal(
            fallback.cache.relevance,
            "bypassed"
          );
        }
      );

      await test(
        "L33 - Fallback preserves correct scores",
        () => {
          assert.equal(
            fallback.result.total,
            96
          );

          assert.equal(
            fallback.result.relevance?.score,
            48
          );
        }
      );

      await test(
        "L34 - Fallback report saved without cache links",
        async () => {
          const report =
            await reportRow(fallback.claimId);

          const rows = await sql`
            SELECT count(*)::int AS count
            FROM public.scoring_cache_reports
            WHERE report_id = ${report.id}::uuid
          `;

          assert.equal(
            Number(rows[0].count),
            0
          );
        }
      );
    } finally {
      releaseLock();
      await lockTask;
    }

    // -----------------------------------------
    // FEATURE FLAG
    // -----------------------------------------

    process.env.SCORING_CACHE_ENABLED =
      "false";

    const disabled = await submit();

    await test(
      "L35 - Disabled cache bypasses scoring cache",
      () => {
        assert.equal(
          disabled.cache.quality,
          "bypassed"
        );

        assert.equal(
          disabled.cache.relevance,
          "bypassed"
        );
      }
    );

    await test(
      "L36 - Disabled cache preserves results",
      () => {
        assert.deepEqual(
          disabled.result,
          first.result
        );
      }
    );

    await test(
      "L37 - Disabled cache creates no associations",
      async () => {
        const report =
          await reportRow(disabled.claimId);

        const rows = await sql`
          SELECT count(*)::int AS count
          FROM public.scoring_cache_reports
          WHERE report_id = ${report.id}::uuid
        `;

        assert.equal(
          Number(rows[0].count),
          0
        );
      }
    );

    // -----------------------------------------
    // UNRELIABLE DOCUMENT PROTECTION
    // -----------------------------------------

    process.env.SCORING_CACHE_ENABLED =
      "true";

    await test(
      "L38 - Unreliable document rejected",
      async () => {
        const unreliable = {
          ...parsed,
          reliability: {
            ...parsed.reliability,
            status: "uncertain" as const,
            readingOrderReliable: false,
          },
        };

        await assert.rejects(async () => {
          const saved =
            await scoreAndSaveReport(
              {
                ...input,
                parsed: unreliable,
              },
              buffer
            );

          createdClaims.add(saved.claimId);
        });
      }
    );
  } finally {
    // Delete only reports and cache entries
    // belonging to this isolated test execution.
    try {
      for (const claimId of createdClaims) {
        await sql`
          DELETE FROM public.reports
          WHERE claim_id = ${claimId}
        `;
      }

      for (const key of testKeys) {
        await sql`
          DELETE FROM public.scoring_cache
          WHERE cache_key = ${key}
        `;
      }

      console.log(
        "\nTest-generated database records cleaned up."
      );
    } finally {
      restoreFlag();

      await Promise.all([
        sql.end(),
        secondary.end(),
      ]);
    }
  }

  console.log(
    "\n========================================"
  );

  console.log(
    "FINAL LIVE CACHE INTEGRATION TEST SUMMARY"
  );

  console.log(`Total: ${passed + failed}`);
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);

  console.log(
    "========================================"
  );

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch(() => {
  restoreFlag();

  console.error(
    "Live cache integration execution failed."
  );

  process.exitCode = 1;
});