import type postgres from "postgres";

import { db } from "@/lib/db";
import {
  randomHexToken,
  randomToken,
} from "@/lib/tokens";
import { RETENTION } from "@/config/retention";
import {
  createReportPublicReference,
} from "@/lib/report-reference";

import {
  prepareScoringInput,
  calculateQuality,
  calculateRelevance,
  assembleScoringResult,
  runScoring,
} from "@/lib/scoring";

import type {
  ScoreInput,
  CheckResult,
  RelevanceResult,
} from "@/lib/scoring/types";

import type {
  QualityResult,
} from "@/lib/quality";

import {
  createResumeFingerprint,
} from "./fingerprint";

import {
  createScoringCacheKeys,
} from "./keys";

import {
  isCacheEnabled,
  protectCacheKey,
  getCacheKind,
  encryptCachePayload,
  decryptCachePayload,
} from "./security";

import {
  isQualityCachePayload,
  isRelevanceCachePayload,
} from "./payload-schema";

import {
  passesCachePrivacyCheck,
} from "./payload-privacy";

// --------------------------------------------------
// CACHE TYPES
// --------------------------------------------------

type CacheStatus =
  | "hit"
  | "miss"
  | "bypassed"
  | "not-requested";

type CacheValidator<T> = (
  value: unknown
) => value is T;

type CacheRow = {
  payload: unknown;
};

type ReportRow = {
  id: string;
};

type CacheKeyRow = {
  cache_key: string;
};

type CacheEntry = {
  key: string;
  payload: QualityResult | RelevanceResult;
  status: CacheStatus;
};

function createReportReference(
  input: ScoreInput
): string {
  const prepared =
    prepareScoringInput(input);

  return createReportPublicReference(
    prepared.prepared.header.name?.value,
    randomHexToken()
  );
}

export type SavedScoringReport = {
  claimId: string;
  result: CheckResult;

  cache: {
    quality: CacheStatus;
    relevance: CacheStatus;
  };
};

// --------------------------------------------------
// COMBINED PAYLOAD VALIDATION
// --------------------------------------------------

function validateQuality(
  value: unknown
): value is QualityResult {
  return (
    passesCachePrivacyCheck(value) &&
    isQualityCachePayload(value)
  );
}

function validateRelevance(
  value: unknown
): value is RelevanceResult {
  return (
    passesCachePrivacyCheck(value) &&
    isRelevanceCachePayload(value)
  );
}

// --------------------------------------------------
// SAFE DATABASE ERROR DIAGNOSTICS
// --------------------------------------------------

// Only expose a valid PostgreSQL SQLSTATE code.
// Never log query parameters, resume contents,
// credentials, database URLs or error details.

function getSafeErrorCode(
  error: unknown
): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error
  ) {
    const code = error.code;

    if (
      typeof code === "string" &&
      /^[0-9A-Z]{5}$/.test(code)
    ) {
      return code;
    }
  }

  return "unclassified";
}

// --------------------------------------------------
// STANDARD REPORT STORAGE
// --------------------------------------------------

async function saveUncachedReport(
  input: ScoreInput
): Promise<SavedScoringReport> {
  const result = runScoring(input);

  const sql = db();

  const claimId = randomToken();
  const token = randomToken();
  const publicReference =
    createReportReference(input);

  await sql`
    INSERT INTO public.reports (
      claim_id,
      token,
      public_reference,
      result,
      meta,
      expires_at
    )
    VALUES (
      ${claimId},
      ${token},
      ${publicReference},
      ${sql.json(
        result as unknown as postgres.JSONValue
      )},
      ${sql.json({
        applyingTo: input.applyingTo,
        level: input.level,
        role: input.role,
      })},
      now() +
        ${RETENTION.unclaimedReportDays}
        * interval '1 day'
    )
  `;

  return {
    claimId,
    result,

    cache: {
      quality: "bypassed",

      relevance:
        input.role || input.jobAd.trim()
          ? "bypassed"
          : "not-requested",
    },
  };
}

// --------------------------------------------------
// CACHED SCORING AND ATOMIC REPORT STORAGE
// --------------------------------------------------

async function saveCachedReport(
  input: ScoreInput,
  buffer: Uint8Array
): Promise<SavedScoringReport> {
  // Always verify document eligibility before
  // allowing any cached scoring result.

  const preparedInput =
    prepareScoringInput(input);

  const fingerprint =
    createResumeFingerprint(buffer);

  const keys = createScoringCacheKeys({
    resumeFingerprint: fingerprint,
    level: input.level,
    applyingTo: input.applyingTo,
    role: input.role,
    jobAd: input.jobAd,
  });

  const qualityKey =
    protectCacheKey(keys.quality);

  const relevanceKey = keys.relevance
    ? protectCacheKey(keys.relevance)
    : null;

  const sql = db();

  const claimId = randomToken();
  const token = randomToken();
  const publicReference =
    createReportReference(input);

  return await sql.begin(async (tx) => {
    // Bounded database waiting.
    // Transaction-level settings automatically
    // reset when the transaction finishes.

    await tx`
      SET LOCAL lock_timeout = '10s'
    `;

    await tx`
      SET LOCAL statement_timeout = '15s'
    `;

    // ------------------------------------------------
    // TRANSACTION-LEVEL ADVISORY LOCKS
    // ------------------------------------------------

    // Row locks cannot protect entries that do
    // not exist yet.
    //
    // Advisory locks coordinate concurrent cache
    // requests before lookup or insertion.
    //
    // Always acquire locks in the same order.
    // PostgreSQL releases these automatically
    // on transaction commit or rollback.

    const lockKeys = [
      qualityKey,
      ...(relevanceKey ? [relevanceKey] : []),
    ].sort();

    for (const key of lockKeys) {
      await tx`
        SELECT pg_advisory_xact_lock(
          hashtextextended(
            ${key}::text,
            0::bigint
          )
        )
      `;
    }

    // ------------------------------------------------
    // READ AND LOCK CACHE ENTRY
    // ------------------------------------------------

    async function readEntry<T>(
      key: string,
      kind: "quality" | "relevance",
      validate: CacheValidator<T>
    ): Promise<T | null> {
      const rows = await tx<CacheRow[]>`
        SELECT payload
        FROM public.scoring_cache
        WHERE cache_key = ${key}
          AND cache_kind = ${kind}
          AND expires_at > clock_timestamp()
        FOR UPDATE
      `;

      if (rows.length === 0) {
        return null;
      }

      try {
        const payload =
          decryptCachePayload(
            rows[0].payload,
            key
          );

        if (validate(payload)) {
          return payload;
        }
      } catch {
        // Invalid encrypted entries must
        // never be reused.
      }

      await tx`
        DELETE FROM public.scoring_cache
        WHERE cache_key = ${key}
      `;

      return null;
    }

    // ------------------------------------------------
    // QUALITY CACHE
    // ------------------------------------------------

    let quality = await readEntry(
      qualityKey,
      "quality",
      validateQuality
    );

    let qualityStatus: CacheStatus =
      quality ? "hit" : "miss";

    if (!quality) {
      quality = calculateQuality(
        preparedInput
      );

      if (!validateQuality(quality)) {
        qualityStatus = "bypassed";
      }
    }

    // ------------------------------------------------
    // RELEVANCE CACHE
    // ------------------------------------------------

    let relevance: RelevanceResult | null =
      null;

    let relevanceStatus: CacheStatus =
      "not-requested";

    if (relevanceKey) {
      relevance = await readEntry(
        relevanceKey,
        "relevance",
        validateRelevance
      );

      relevanceStatus = relevance
        ? "hit"
        : "miss";
    }

    if (!relevance) {
      relevance = calculateRelevance(
        preparedInput
      );

      if (
        relevanceKey &&
        !validateRelevance(relevance)
      ) {
        relevanceStatus = "bypassed";
      }
    }

    // ------------------------------------------------
    // BUILD COMPLETE REPORT
    // ------------------------------------------------

    const result = assembleScoringResult(
      quality,
      relevance
    );

    // Every submission receives independent
    // report credentials, including cache hits.

    const reports = await tx<ReportRow[]>`
      INSERT INTO public.reports (
        claim_id,
        token,
        public_reference,
        result,
        meta,
        expires_at
      )
      VALUES (
        ${claimId},
        ${token},
        ${publicReference},
        ${tx.json(
          result as unknown as postgres.JSONValue
        )},
        ${tx.json({
          applyingTo: input.applyingTo,
          level: input.level,
          role: input.role,
        })},
        now() +
          ${RETENTION.unclaimedReportDays}
          * interval '1 day'
      )
      RETURNING id
    `;

    if (reports.length !== 1) {
      throw new Error(
        "Report storage failed."
      );
    }

    const reportId = reports[0].id;

    // ------------------------------------------------
    // SELECT VALID CACHE ENTRIES
    // ------------------------------------------------

    const entries: CacheEntry[] = [];

    if (validateQuality(quality)) {
      entries.push({
        key: keys.quality,
        payload: quality,
        status: qualityStatus,
      });
    }

    if (
      keys.relevance &&
      validateRelevance(relevance)
    ) {
      entries.push({
        key: keys.relevance,
        payload: relevance,
        status: relevanceStatus,
      });
    }

    // Maintain deterministic lock ordering.

    entries.sort((first, second) =>
      first.key.localeCompare(second.key)
    );

    // ------------------------------------------------
    // SAVE AND ASSOCIATE CACHE ENTRIES
    // ------------------------------------------------

    for (const entry of entries) {
      const protectedKey =
        protectCacheKey(entry.key);

      const kind =
        getCacheKind(entry.key);

      // Remove expired entries before inserting.
      // Use the actual current time rather than
      // the transaction's original start time.

      await tx`
        DELETE FROM public.scoring_cache
        WHERE cache_key = ${protectedKey}
          AND expires_at <= clock_timestamp()
      `;

      // A cache hit normally needs no encryption
      // or insertion. Check that it is still active
      // before linking the new report.

      let activeEntries =
        await tx<CacheKeyRow[]>`
          SELECT cache_key
          FROM public.scoring_cache
          WHERE cache_key = ${protectedKey}
            AND cache_kind = ${kind}
            AND expires_at > clock_timestamp()
          FOR UPDATE
        `;

      if (activeEntries.length === 0) {
        const encrypted =
          encryptCachePayload(
            entry.payload,
            protectedKey
          );

        // Set both timestamps from the same
        // database clock reading.

        await tx`
          INSERT INTO public.scoring_cache (
            cache_key,
            cache_kind,
            payload,
            created_at,
            expires_at
          )
          SELECT
            ${protectedKey},
            ${kind},
            ${tx.json(
              encrypted as unknown as postgres.JSONValue
            )}::jsonb,
            timestamp_value,
            timestamp_value +
              ${RETENTION.scoringCacheHours}
              * interval '1 hour'
          FROM (
            SELECT clock_timestamp()
              AS timestamp_value
          ) AS cache_clock
          ON CONFLICT (cache_key)
          DO NOTHING
        `;

        activeEntries =
          await tx<CacheKeyRow[]>`
            SELECT cache_key
            FROM public.scoring_cache
            WHERE cache_key = ${protectedKey}
              AND cache_kind = ${kind}
              AND expires_at > clock_timestamp()
            FOR UPDATE
          `;
      }

      if (activeEntries.length !== 1) {
        throw new Error(
          "Cache association failed."
        );
      }

      await tx`
        INSERT INTO public.scoring_cache_reports (
          report_id,
          cache_key
        )
        VALUES (
          ${reportId}::uuid,
          ${protectedKey}
        )
        ON CONFLICT (
          report_id,
          cache_key
        )
        DO NOTHING
      `;
    }

    return {
      claimId,
      result,

      cache: {
        quality: qualityStatus,
        relevance: relevanceStatus,
      },
    };
  });
}

// --------------------------------------------------
// PUBLIC SERVICE ENTRY POINT
// --------------------------------------------------


export async function scoreAndSaveReport(
  input: ScoreInput,
  buffer: Uint8Array
): Promise<SavedScoringReport> {
  if (!isCacheEnabled()) {
    return saveUncachedReport(input);
  }

  const maxAttempts = 3;

  for (
    let attempt = 1;
    attempt <= maxAttempts;
    attempt++
  ) {
    try {
      return await saveCachedReport(
        input,
        buffer
      );
    } catch (error) {
      const code = getSafeErrorCode(error);

      const retryable =
        code === "55P03" ||
        code === "40P01" ||
        code === "40001";

      if (
        retryable &&
        attempt < maxAttempts
      ) {
        console.warn(
          "[scoring-cache] Temporary lock conflict (" +
          code +
          "). Retrying transaction."
        );

        const delay =
          attempt * 150 +
          Math.floor(Math.random() * 200);

        await new Promise<void>((resolve) => {
          setTimeout(resolve, delay);
        });

        continue;
      }

      console.warn(
        "[scoring-cache] Cached scoring unavailable (" +
        code +
        "). Using standard scoring."
      );

      return saveUncachedReport(input);
    }
  }

  return saveUncachedReport(input);
}
