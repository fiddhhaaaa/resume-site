import fs from "node:fs";

const file =
  "src/app/api/cron/cleanup/route.ts";

let source = fs.readFileSync(file, "utf8")
  .replace(/\r\n/g, "\n");

function replaceOnce(before, after, label) {
  if (source.split(before).length !== 2) {
    throw new Error(`Integration stopped: ${label}`);
  }

  source = source.replace(before, () => after);

  console.log(`PASS: ${label}`);
}

// --------------------------------------------------
// 1. Protect reports associated with active services
// --------------------------------------------------

replaceOnce(
  `    // 2. Remove expired ATS reports.

    const reports = await sql\`
      delete from public.reports

      where expires_at <= now()
    \`;`,
  `    // 2. Remove expired reports only when
    // no active service or payment requires them.

    const reportCleanup = await sql.begin(
      async (tx) => {
        await tx\`
          SET LOCAL lock_timeout = '5s'
        \`;

        await tx\`
          SET LOCAL statement_timeout = '30s'
        \`;

        await tx\`
          LOCK TABLE
            public.reports,
            public.report_requests,
            public.leads,
            public.orders,
            public.service_requests
          IN SHARE ROW EXCLUSIVE MODE
        \`;

        const deleted = await tx\`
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
        \`;

        const retained = await tx<
          { total: number }[]
        >\`
          select count(*)::int as total

          from public.reports

          where expires_at <= now()
        \`;

        return {
          deleted: deleted.count,
          retained: retained[0]?.total ?? 0,
        };
      }
    );`,
  "Active report retention protection"
);

// --------------------------------------------------
// 2. Protect unresolved report-linked prepaid orders
// --------------------------------------------------

replaceOnce(
  `        and o.provider_order_id is null

        and o.created_at <`,
  `        and o.provider_order_id is null

        and o.report_id is null

        and o.report_request_id is null

        and o.source <> 'free_ats'

        and o.created_at <`,
  "Report-linked unpaid order protection"
);

// --------------------------------------------------
// 3. Count unresolved report-linked orders
// --------------------------------------------------

replaceOnce(
  `    // 9. Remove expired resume files`,
  `    // Count report-linked unpaid orders
    // retained beyond the normal expiry period.

    const retainedReportOrders = await sql<
      { total: number }[]
    >\`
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
          \${RETENTION.unpaidOrderDays}
          * interval '1 day'
    \`;

    // Identify verified payments without a
    // matching report conversion.
    //
    // Completed deliveries whose expired
    // reports were removed are excluded.

    const reportConversionReview = await sql<
      { total: number }[]
    >\`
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
    \`;

    // 9. Remove expired resume files`,
  "Report payment reconciliation counters"
);

// --------------------------------------------------
// 4. Return aggregate cleanup results
// --------------------------------------------------

replaceOnce(
  `        reports: reports.count,`,
  `        reports: reportCleanup.deleted,

        retainedExpiredReports:
          reportCleanup.retained,

        retainedReportOrders:
          retainedReportOrders[0]?.total ?? 0,

        reportConversionReviewRequired:
          reportConversionReview[0]?.total ?? 0,`,
  "Cleanup response integration"
);

// --------------------------------------------------
// 5. Structural validation
// --------------------------------------------------

if (
  source.split(
    "const reportCleanup = await sql.begin("
  ).length !== 2 ||

  source.split(
    "const retainedReportOrders ="
  ).length !== 2 ||

  source.split(
    "const reportConversionReview ="
  ).length !== 2 ||

  source.split(
    "export async function GET("
  ).length !== 2 ||

  source.includes("reports: reports.count")
) {
  throw new Error(
    "Final structural validation failed."
  );
}

fs.writeFileSync(file, source, "utf8");

console.log("PASS: Final structural validation");

console.log(
  "Report cleanup protection completed."
);