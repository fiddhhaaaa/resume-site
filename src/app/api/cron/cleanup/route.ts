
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

    // 2. Remove expired reports only when
    // no active service or payment requires them.

    const reportCleanup = await sql.begin(
      async (tx) => {
        await tx`
          SET LOCAL lock_timeout = '5s'
        `;

        await tx`
          SET LOCAL statement_timeout = '30s'
        `;

        await tx`
          LOCK TABLE
            public.reports,
            public.report_requests,
            public.leads,
            public.orders,
            public.service_requests
          IN SHARE ROW EXCLUSIVE MODE
        `;

        const deleted = await tx`
          delete from public.reports r

          where r.expires_at <= now()

            and not exists (
              select 1

              from public.orders o

              where (
                o.report_id = r.id

                or exists (
                  select 1

                  from public.report_requests rr

                  where rr.report_id = r.id

                    and rr.id =
                      o.report_request_id
                )
              )

              and (
                o.status <> 'delivered'

                or o.paid_at is null

                or o.delivered_at is null

                or exists (
                  select 1

                  from public.report_requests rr

                  where rr.report_id = r.id

                    and rr.status <> 'converted'
                )
              )
            )

            and not exists (
              select 1

              from public.service_requests sr

              where (
                sr.report_id = r.id

                or exists (
                  select 1

                  from public.report_requests rr

                  where rr.report_id = r.id

                    and rr.id =
                      sr.report_request_id
                )
              )

              and not (
                (
                  sr.status = 'cancelled'

                  and sr.order_id is null

                  and sr.checkout_creation_status =
                    'not_started'
                )

                or (
                  sr.status = 'converted'

                  and sr.checkout_creation_status =
                    'created'

                  and exists (
                    select 1

                    from public.orders o

                    where o.id = sr.order_id

                      and o.status = 'delivered'

                      and o.paid_at is not null

                      and o.delivered_at is not null

                      and o.lead_id = sr.lead_id

                      and o.report_id = sr.report_id

                      and o.report_request_id =
                        sr.report_request_id
                  )
                )
              )
            )
        `;

        const retained = await tx<
          { total: number }[]
        >`
          select count(*)::int as total

          from public.reports

          where expires_at <= now()
        `;

        return {
          deleted: deleted.count,
          retained: retained[0]?.total ?? 0,
        };
      }
    );

    // 3. Remove expired abuse-limit records.

    const events = await sql`
      delete from public.rate_events

      where at <
        now() - interval '2 days'
    `;

    // 4. Remove expired internal development orders.
    //
    // Never automatically delete:
    //
    // - Pay-after orders
    // - Orders linked to service requests
    // - All Razorpay and Stripe orders
    // - Orders with external payment references
    // - Orders with recorded payments
    // - Privacy-deleted financial records
    //
    // Interrupted checkout creation may leave
    // a remote payment session without a
    // locally stored provider order ID.

    const unpaid = await sql`
      delete from public.orders o

      where o.status = 'pending'

        and o.provider = 'dev'

        and o.payment_mode = 'dev'

        and o.payment_option = 'prepaid'

        and o.paid_at is null

        and o.provider_ref is null

        and o.provider_order_id is null

        and o.report_id is null

        and o.report_request_id is null

        and o.source <> 'free_ats'

        and o.created_at <
          now() -
          ${RETENTION.unpaidOrderDays}
          * interval '1 day'

        and (
          o.email is null

          or lower(o.email)
            not like '%@deleted.invalid'
        )

        and not exists (
          select 1

          from public.service_requests sr

          where sr.order_id = o.id
        )
    `;

    // 5. Count expired unresolved
    // external payment orders.
    //
    // Preserve both Razorpay and Stripe
    // orders until reconciliation.

    const unresolved = await sql<
      { total: number }[]
    >`
      select
        count(*)::int as total

      from public.orders

      where status = 'pending'

        and paid_at is null

        and provider in ('razorpay', 'stripe')

        and created_at <
          now() -
          ${RETENTION.unpaidOrderDays}
          * interval '1 day'
    `;

    // 6. Count expired unpaid pay-after
    // orders retained for review.
    //
    // This includes interrupted checkout
    // creation and unresolved payments.

    const retainedPayAfter = await sql<
      { total: number }[]
    >`
      select
        count(*)::int as total

      from public.orders

      where payment_option = 'pay_after'

        and status = 'pending'

        and paid_at is null

        and created_at <
          now() -
          ${RETENTION.unpaidOrderDays}
          * interval '1 day'
    `;

    // 7. Count interrupted checkout creation.
    //
    // Do not automatically reset attempts
    // or create replacement payment sessions.
    //
    // An external session may already exist.

    const checkoutReview = await sql<
      { total: number }[]
    >`
      select
        count(*)::int as total

      from public.service_requests

      where payment_option = 'pay_after'

        and (
          checkout_creation_status =
            'review_required'

          or (
            checkout_creation_status =
              'creating'

            and checkout_started_at <
              now() - interval '15 minutes'
          )
        )
    `;

    // 8. Count verified pay-after payments
    // without an eligible converted request.
    //
    // These orders must not be automatically
    // delivered or charged again.
    //
    // Exclude privacy-deleted customers.

    const paymentReview = await sql<
      { total: number }[]
    >`
      select
        count(*)::int as total

      from public.orders o

      where o.payment_option = 'pay_after'

        and o.paid_at is not null

        and o.status <> 'delivered'

        and (
          o.email is null

          or lower(o.email)
            not like '%@deleted.invalid'
        )

        and not exists (
          select 1

          from public.service_requests sr

          where sr.order_id = o.id

            and sr.payment_option =
              'pay_after'

            and sr.status = 'converted'

            and sr.checkout_creation_status =
              'created'

            and sr.checkout_attempt_id
              is not null

            and sr.checkout_started_at
              is not null

            and sr.checkout_completed_at
              is not null

            and sr.checkout_completed_at >=
              sr.checkout_started_at

            and sr.country = o.country

            and sr.currency = o.currency

            and sr.amount = o.amount

            and sr.terms_accepted_at =
              o.terms_accepted_at
        )
    `;

    // Count report-linked unpaid orders
    // retained beyond the normal expiry period.

    const retainedReportOrders = await sql<
      { total: number }[]
    >`
      select count(*)::int as total

      from public.orders o

      where o.status = 'pending'

        and o.paid_at is null

        and (
          o.source = 'free_ats'

          or o.report_id is not null

          or o.report_request_id is not null
        )

        and o.created_at <
          now() -
          ${RETENTION.unpaidOrderDays}
          * interval '1 day'
    `;

    // Identify verified payments without a
    // matching report conversion.
    //
    // Completed deliveries whose expired
    // reports were removed are excluded.

    const reportConversionReview = await sql<
      { total: number }[]
    >`
      select count(*)::int as total

      from public.orders o

      where o.paid_at is not null

        and (
          o.source = 'free_ats'

          or o.report_id is not null

          or o.report_request_id is not null
        )

        and lower(coalesce(o.email, ''))
          not like '%@deleted.invalid'

        and not (
          o.status = 'delivered'

          and o.delivered_at is not null

          and o.report_id is null

          and o.report_request_id is null
        )

        and not exists (
          select 1

          from public.report_requests rr

          where rr.id = o.report_request_id

            and rr.report_id = o.report_id

            and rr.lead_id = o.lead_id

            and rr.billing_country = o.country

            and rr.status = 'converted'

            and rr.converted_at is not null
        )
    `;

    // 9. Remove expired resume files
    // and revoke their download links.
    //
    // Keep the financial order record.
    //
    // This applies to completed legacy,
    // prepaid and pay-after orders.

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

    // 10. Remove expired temporary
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

    // 11. Return aggregate results only.
    //
    // Never include customer details,
    // private tokens or payment IDs.

    return reply(
      {
        reports: reportCleanup.deleted,

        retainedExpiredReports:
          reportCleanup.retained,

        retainedReportOrders:
          retainedReportOrders[0]?.total ?? 0,

        reportConversionReviewRequired:
          reportConversionReview[0]?.total ?? 0,

        rateEvents: events.count,

        unpaidOrders: unpaid.count,

        unresolvedPaymentOrders:
          unresolved[0]?.total ?? 0,

        retainedPayAfterOrders:
          retainedPayAfter[0]?.total ?? 0,

        checkoutReviewRequired:
          checkoutReview[0]?.total ?? 0,

        payAfterPaymentReviewRequired:
          paymentReview[0]?.total ?? 0,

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
