import { NextResponse } from "next/server";

import {
  createHash,
  timingSafeEqual,
} from "node:crypto";

import {
  RETENTION,
} from "@/config/retention";

import { db } from "@/lib/db";

import {
  deleteExpiredScoringCache,
} from "@/lib/cache/store";

function isAuthorized(
  req: Request
): boolean {
  const secret =
    process.env.CRON_SECRET;

  if (!secret) {
    return false;
  }

  const authorization =
    req.headers.get("authorization");

  if (
    !authorization ||
    authorization.length > 4096
  ) {
    return false;
  }

  const expected = createHash("sha256")
    .update(`Bearer ${secret}`)
    .digest();

  const received = createHash("sha256")
    .update(authorization)
    .digest();

  return timingSafeEqual(
    expected,
    received
  );
}

function reply(
  body: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(req: Request) {
  // 1. Authenticate the scheduled request.

  if (!isAuthorized(req)) {
    return new Response(
      "Unauthorized",
      {
        status: 401,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  try {
    const sql = db();

    // 2. Remove expired ATS reports.

    const reports = await sql`
      delete from public.reports

      where expires_at <= now()
    `;

    // 3. Remove expired abuse-limit
    // records.

    const events = await sql`
      delete from public.rate_events

      where at <
        now() - interval '2 days'
    `;

    // 4. Remove expired unpaid orders
    // only when no external payment
    // reference has been recorded.
    //
    // Orders associated with Razorpay
    // must be reconciled before deletion.
    //
    // This prevents the cleanup job from
    // deleting an order with a delayed
    // payment notification.

    const unpaid = await sql`
      delete from public.orders

      where status = 'pending'

        and paid_at is null

        and provider_ref is null

        and provider_order_id is null

        and created_at <
          now() -
          ${RETENTION.unpaidOrderDays}
          * interval '1 day'

        and (
          email is null
          or lower(email)
            not like '%@deleted.invalid'
        )
    `;

    // 5. Count expired unresolved
    // external payment orders.
    //
    // Retain these for reconciliation
    // instead of deleting them blindly.

    const unresolved = await sql<
      { total: number }[]
    >`
      select
        count(*)::int as total

      from public.orders

      where status = 'pending'

        and paid_at is null

        and provider_order_id is not null

        and created_at <
          now() -
          ${RETENTION.unpaidOrderDays}
          * interval '1 day'
    `;

    // 6. Remove expired resume files
    // and revoke their download links.
    //
    // Keep the financial order record.

    const files = await sql`
      update public.orders

      set
        resume_name = null,

        resume_type = null,

        resume_data = null,

        delivery_name = null,

        delivery_type = null,

        delivery_data = null,

        delivery_token = null

      where status = 'delivered'

        and delivered_at is not null

        and delivered_at <
          now() -
          ${RETENTION.filesAfterDeliveryDays}
          * interval '1 day'

        and (
          resume_name is not null

          or resume_type is not null

          or resume_data is not null

          or delivery_name is not null

          or delivery_type is not null

          or delivery_data is not null

          or delivery_token is not null
        )
    `;

    // 7. Remove expired temporary
    // scoring cache entries.

    let cacheEntries = 0;

    let cacheCleanupStatus:
      | "completed"
      | "not-installed"
      | "failed" = "not-installed";

    try {
      const tables = await sql<
        { installed: boolean }[]
      >`
        select
          to_regclass(
            'public.scoring_cache'
          ) is not null as installed
      `;

      if (tables[0]?.installed) {
        cacheEntries =
          await deleteExpiredScoringCache();

        cacheCleanupStatus =
          "completed";
      }
    } catch {
      cacheCleanupStatus = "failed";

      console.error(
        "[scoring-cache] Scheduled cleanup failed."
      );
    }

    // 8. Return aggregate results only.
    //
    // Never include customer details,
    // private tokens or payment IDs.

    return reply(
      {
        reports: reports.count,

        rateEvents: events.count,

        unpaidOrders: unpaid.count,

        unresolvedPaymentOrders:
          unresolved[0]?.total ?? 0,

        files: files.count,

        cacheEntries,

        cacheCleanupStatus,
      },

      cacheCleanupStatus === "failed"
        ? 500
        : 200
    );
  } catch {
    console.error(
      "Scheduled cleanup failed."
    );

    return reply(
      {
        error:
          "Unable to complete scheduled cleanup.",
      },
      500
    );
  }
}