import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";

import { db } from "../src/lib/db";
import { extractResumeText } from "../src/lib/parsers";
import { scoreAndSaveReport } from "../src/lib/cache/scoring-service";
import { createResumeFingerprint } from "../src/lib/cache/fingerprint";
import { createScoringCacheKeys } from "../src/lib/cache/keys";
import {
  protectCacheKey,
  isCacheEnabled,
} from "../src/lib/cache/security";

const DEVELOPMENT_HOST =
  "ep-lingering-unit-bbs5kwi8-pooler.c-15.us-east-1.aws.neon.tech";

const JOB_AD =
  "Python SQL JavaScript PostgreSQL REST API Git";

const fixture = path.join(
  process.cwd(),
  "tests",
  "fixtures",
  "resumes",
  "single-column",
  "T01_standard.pdf"
);

let passed = 0;
let failed = 0;

function verifyDatabase(): void {
  const url = process.env.DATABASE_URL;

  if (
    !url ||
    new URL(url).hostname !== DEVELOPMENT_HOST
  ) {
    throw new Error(
      "Only the development database is permitted."
    );
  }

  process.env.SCORING_CACHE_ENABLED = "true";

  assert.equal(isCacheEnabled(), true);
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

async function createInput(runId: string) {
  const original = await readFile(fixture);

  const buffer = Buffer.concat([
    original,
    Buffer.from(`\n% lifecycle-${runId}\n`),
  ]);

  const parsed = await extractResumeText(
    buffer,
    "T01_standard.pdf"
  );

  const input = {
    parsed,
    level: "experienced" as const,
    applyingTo: "IN" as const,
    role: null,
    jobAd: JOB_AD,
  };

  const keys = createScoringCacheKeys({
    resumeFingerprint:
      createResumeFingerprint(buffer),
    level: input.level,
    applyingTo: input.applyingTo,
    role: input.role,
    jobAd: input.jobAd,
  });

  assert.ok(keys.relevance);

  return {
    buffer,
    input,
    qualityKey: protectCacheKey(keys.quality),
    relevanceKey: protectCacheKey(keys.relevance),
  };
}

async function worker(runId: string) {
  verifyDatabase();

  const sql = db();

  try {
    const { input, buffer } =
      await createInput(runId);

    const saved = await scoreAndSaveReport(
      input,
      buffer
    );

    return {
      claimId: saved.claimId,
      quality: saved.cache.quality,
      relevance: saved.cache.relevance,
      score: saved.result.total,
      relevanceScore:
        saved.result.relevance?.score,
    };
  } finally {
    await sql.end();
  }
}

type WorkerResult =
  Awaited<ReturnType<typeof worker>>;

function runWorker(
  runId: string
): Promise<WorkerResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        "--env-file=.env.local",
        "--import",
        "tsx",
        path.join(
          process.cwd(),
          "scripts",
          "test-cache-lifecycle.ts"
        ),
        "--worker",
        runId,
      ],
      {
        env: {
          ...process.env,
          SCORING_CACHE_ENABLED: "true",
        },
        stdio: ["ignore", "pipe", "pipe"],
      }
    );

    let output = "";

    child.stdout.on("data", (chunk) => {
      output += chunk.toString();
    });

    child.stderr.resume();

    child.on("error", reject);

    child.on("close", (code) => {
      if (code !== 0) {
        reject(
          new Error("Worker execution failed.")
        );
        return;
      }

      try {
        const lines = output.trim().split("\n");

        const resultLine = lines.find(
          (line) =>
            line.startsWith("WORKER_RESULT:")
        );

        assert.ok(resultLine);

        resolve(
          JSON.parse(
            resultLine.slice(
              "WORKER_RESULT:".length
            )
          )
        );
      } catch {
        reject(
          new Error("Invalid worker response.")
        );
      }
    });
  });
}

async function main(): Promise<void> {
  verifyDatabase();

  const sql = db();

  const claims = new Set<string>();
  const leadIds = new Set<string>();
  const cacheKeys = new Set<string>();

  try {
    console.log(
      "\nPOSTING GLOBAL - CACHE LIFECYCLE TESTS\n"
    );

    console.log(
      "Development database safety check passed."
    );

    // ---------------------------------------
    // OWNERSHIP TRANSFER
    // ---------------------------------------

    const runId = randomUUID();

    const {
      input,
      buffer,
      qualityKey,
      relevanceKey,
    } = await createInput(runId);

    cacheKeys.add(qualityKey);
    cacheKeys.add(relevanceKey);

    async function submit() {
      const saved = await scoreAndSaveReport(
        input,
        buffer
      );

      claims.add(saved.claimId);

      return saved;
    }

    async function cacheCount(
      keys: string[]
    ): Promise<number> {
      const rows = await sql`
        SELECT count(*)::int AS count
        FROM public.scoring_cache
        WHERE cache_key IN ${sql(keys)}
      `;

      return Number(rows[0].count);
    }

    const first = await submit();
    const second = await submit();

    const leads = await sql`
      INSERT INTO public.leads (
        email,
        country,
        level,
        consent_marketing
      )
      VALUES
        (
          ${`cache-a-${runId}@example.invalid`},
          'IN',
          'experienced',
          false
        ),
        (
          ${`cache-b-${runId}@example.invalid`},
          'IN',
          'experienced',
          false
        )
      RETURNING id
    `;

    for (const lead of leads) {
      leadIds.add(String(lead.id));
    }

    assert.equal(leads.length, 2);

    const firstLead = leads[0].id;
    const secondLead = leads[1].id;

    await test(
      "LC01 - Initial cache entries exist",
      async () => {
        assert.equal(
          await cacheCount([
            qualityKey,
            relevanceKey,
          ]),
          2
        );
      }
    );

    await sql`
      UPDATE public.reports
      SET lead_id = ${firstLead}::uuid
      WHERE claim_id = ${first.claimId}
    `;

    await test(
      "LC02 - First ownership assignment preserves cache",
      async () => {
        assert.equal(
          await cacheCount([
            qualityKey,
            relevanceKey,
          ]),
          2
        );
      }
    );

    await sql`
      UPDATE public.reports
      SET lead_id = ${firstLead}::uuid
      WHERE claim_id = ${first.claimId}
    `;

    await test(
      "LC03 - Same owner preserves cache",
      async () => {
        assert.equal(
          await cacheCount([
            qualityKey,
            relevanceKey,
          ]),
          2
        );
      }
    );

    await sql`
      UPDATE public.reports
      SET lead_id = ${secondLead}::uuid
      WHERE claim_id = ${first.claimId}
    `;

    await test(
      "LC04 - Ownership transfer invalidates both caches",
      async () => {
        assert.equal(
          await cacheCount([
            qualityKey,
            relevanceKey,
          ]),
          0
        );
      }
    );

    await test(
      "LC05 - Transfer removes cache associations",
      async () => {
        const rows = await sql`
          SELECT count(*)::int AS count
          FROM public.scoring_cache_reports
          WHERE cache_key IN ${sql([
            qualityKey,
            relevanceKey,
          ])}
        `;

        assert.equal(
          Number(rows[0].count),
          0
        );
      }
    );

    await test(
      "LC06 - Other reports remain available",
      async () => {
        const rows = await sql`
          SELECT result
          FROM public.reports
          WHERE claim_id = ${second.claimId}
        `;

        assert.equal(rows.length, 1);
        assert.equal(rows[0].result.total, 96);
      }
    );

    const regenerated = await submit();

    await test(
      "LC07 - Invalidated caches safely regenerated",
      () => {
        assert.equal(
          regenerated.cache.quality,
          "miss"
        );

        assert.equal(
          regenerated.cache.relevance,
          "miss"
        );

        assert.equal(
          regenerated.result.total,
          96
        );
      }
    );

    // ---------------------------------------
    // MULTI-PROCESS CONCURRENCY
    // ---------------------------------------

    const concurrentId = randomUUID();

    const concurrentInput =
      await createInput(concurrentId);

    cacheKeys.add(
      concurrentInput.qualityKey
    );

    cacheKeys.add(
      concurrentInput.relevanceKey
    );

    const workers = await Promise.allSettled(
      Array.from(
        { length: 3 },
        () => runWorker(concurrentId)
      )
    );

    const completed = workers.flatMap(
      (item) =>
        item.status === "fulfilled"
          ? [item.value]
          : []
    );

    for (const item of completed) {
      claims.add(item.claimId);
    }

    await test(
      "LC08 - Three independent processes succeed",
      () => {
        assert.equal(completed.length, 3);
      }
    );

    await test(
      "LC09 - All processes preserve expected scores",
      () => {
        assert.equal(completed.length, 3);

        for (const item of completed) {
          assert.equal(item.score, 96);
          assert.equal(item.relevanceScore, 48);
        }
      }
    );

    await test(
      "LC10 - Independent report credentials",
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
      "LC11 - Exactly two shared cache entries",
      async () => {
        assert.equal(
          await cacheCount([
            concurrentInput.qualityKey,
            concurrentInput.relevanceKey,
          ]),
          2
        );
      }
    );

    await test(
      "LC12 - All submissions linked to both caches",
      async () => {
        const rows = await sql`
          SELECT
            cache_key,
            count(*)::int AS count
          FROM public.scoring_cache_reports
          WHERE cache_key IN ${sql([
            concurrentInput.qualityKey,
            concurrentInput.relevanceKey,
          ])}
          GROUP BY cache_key
        `;

        assert.equal(rows.length, 2);

        for (const row of rows) {
          assert.equal(Number(row.count), 3);
        }
      }
    );

    await test(
      "LC13 - No unexpected cache bypass",
      () => {
        assert.equal(completed.length, 3);

        for (const item of completed) {
          assert.notEqual(
            item.quality,
            "bypassed"
          );

          assert.notEqual(
            item.relevance,
            "bypassed"
          );
        }
      }
    );

    await test(
      "LC14 - Subsequent submission reuses both caches",
      async () => {
        const saved = await scoreAndSaveReport(
          concurrentInput.input,
          concurrentInput.buffer
        );

        claims.add(saved.claimId);

        assert.equal(
          saved.cache.quality,
          "hit"
        );

        assert.equal(
          saved.cache.relevance,
          "hit"
        );
      }
    );
  } finally {
    try {
      for (const claim of claims) {
        await sql`
          DELETE FROM public.reports
          WHERE claim_id = ${claim}
        `;
      }

      for (const key of cacheKeys) {
        await sql`
          DELETE FROM public.scoring_cache
          WHERE cache_key = ${key}
        `;
      }

      for (const id of leadIds) {
        await sql`
          DELETE FROM public.leads
          WHERE id = ${id}::uuid
        `;
      }

      console.log(
        "\nTracked test records cleaned up."
      );
    } finally {
      await sql.end();
    }
  }

  console.log(
    "\n========================================"
  );

  console.log(
    "FINAL CACHE LIFECYCLE TEST SUMMARY"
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

if (process.argv[2] === "--worker") {
  worker(process.argv[3])
    .then((result) => {
      console.log(
        "WORKER_RESULT:" +
          JSON.stringify(result)
      );
    })
    .catch(() => {
      console.error("Worker failed.");
      process.exitCode = 1;
    });
} else {
  main().catch(() => {
    console.error(
      "Cache lifecycle execution failed."
    );

    process.exitCode = 1;
  });
}