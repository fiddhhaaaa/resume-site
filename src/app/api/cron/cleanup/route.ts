import { NextResponse } from "next/server";

import {
  RETENTION,
} from "@/config/retention";

import { db } from "@/lib/db";

import {
  deleteExpiredScoringCache,
} from "@/lib/cache/store";

export async function GET(req: Request) {
  // Only Vercel's scheduler knows this secret.

  const secret = process.env.CRON_SECRET;

  if (
    !secret ||
    req.headers.get("authorization") !==
      `Bearer ${secret}`
  ) {
    return new Response(
      "Unauthorized",
      { status: 401 }
    );
  }

  const sql = db();

  // Reports past their expiry date.

  const reports = await sql`
    DELETE FROM reports

    WHERE expires_at <= now()
  `;

  // Anonymous abuse-limit records.

  const events = await sql`
    DELETE FROM rate_events

    WHERE at < now() - interval '2 days'
  `;

  // Orders nobody paid for.

  const unpaid = await sql`
    DELETE FROM orders

    WHERE status = 'pending'

      AND created_at <
        now() -
        ${RETENTION.unpaidOrderDays}
        * interval '1 day'
  `;

  // Resume and delivered files.
  // The order record remains.

  const files = await sql`
    UPDATE orders

    SET
      resume_data = null,
      delivery_data = null

    WHERE status = 'delivered'

      AND delivered_at <
        now() -
        ${RETENTION.filesAfterDeliveryDays}
        * interval '1 day'

      AND (
        resume_data IS NOT NULL

        OR delivery_data IS NOT NULL
      )
  `;

  // Temporary encrypted scoring cache.
  //
  // Check whether the migration exists,
  // allowing safe deployment while caching
  // is not yet installed in production.

  let cacheEntries = 0;

  let cacheCleanupStatus:
    | "completed"
    | "not-installed"
    | "failed" = "not-installed";

  try {
    const tables = await sql<
      { installed: boolean }[]
    >`
      SELECT
        to_regclass(
          'public.scoring_cache'
        ) IS NOT NULL AS installed
    `;

    if (tables[0]?.installed) {
      cacheEntries =
        await deleteExpiredScoringCache();

      cacheCleanupStatus = "completed";
    }

  } catch {
    cacheCleanupStatus = "failed";

    console.error(
      "[scoring-cache] Scheduled cleanup failed."
    );
  }

  return NextResponse.json(
    {
      reports: reports.count,

      rateEvents: events.count,

      unpaidOrders: unpaid.count,

      files: files.count,

      cacheEntries,

      cacheCleanupStatus,
    },

    {
      status:
        cacheCleanupStatus === "failed"
          ? 500
          : 200,
    }
  );
}