import fs from "node:fs";

const file =
  "src/app/api/admin/service-requests/[id]/route.ts";

let source = fs.readFileSync(file, "utf8")
  .replace(/\r\n/g, "\n");

function replaceOnce(before, after, label) {
  if (source.split(before).length !== 2) {
    throw new Error(`Integration stopped: ${label}`);
  }

  source = source.replace(before, () => after);

  console.log(`PASS: ${label}`);
}

replaceOnce(
  "type StatusRow = {",
  `type StatusRow = {
  report_id: string | null;
  report_request_id: string | null;
  source: string;
  association_valid: boolean;`,
  "Report association types"
);

replaceOnce(
  `      LOCK TABLE public.service_requests
      IN ROW EXCLUSIVE MODE`,
  `      LOCK TABLE
        public.reports,
        public.report_requests,
        public.leads,
        public.orders,
        public.service_requests
      IN ROW EXCLUSIVE MODE`,
  "Transaction lock order"
);

replaceOnce(
  `    const rows = await tx<StatusRow[]>\``,
  `    // Lock the parent report before the service request.
    // This matches report-linked service creation.

    await tx\`
      SELECT r.id
      FROM public.reports r
      INNER JOIN public.service_requests sr
        ON sr.report_id = r.id
      WHERE sr.id = \${id}::uuid
      FOR UPDATE OF r
    \`;

    await tx\`
      SELECT rr.id
      FROM public.report_requests rr
      INNER JOIN public.service_requests sr
        ON sr.report_request_id = rr.id
      WHERE sr.id = \${id}::uuid
      FOR UPDATE OF rr
    \`;

    const rows = await tx<StatusRow[]>\``,
  "Parent report locking"
);

replaceOnce(
  `        checkout_creation_status
      FROM public.service_requests`,
  `        checkout_creation_status,
        report_id,
        report_request_id,
        source,

        (
          (
            report_id IS NULL
            AND report_request_id IS NULL
            AND source <> 'free_ats'
          )

          OR EXISTS (
            SELECT 1
            FROM public.report_requests rr

            INNER JOIN public.reports r
              ON r.id = rr.report_id

            INNER JOIN public.leads l
              ON l.id = rr.lead_id

            WHERE rr.id = sr.report_request_id

              AND rr.report_id = sr.report_id

              AND rr.lead_id = sr.lead_id

              AND rr.billing_country = sr.country

              AND rr.status = 'report_sent'

              AND rr.contacted_at IS NOT NULL

              AND rr.report_sent_at IS NOT NULL

              AND rr.converted_at IS NULL

              AND sr.source = 'free_ats'

              AND sr.name = trim(l.name)

              AND sr.phone_number = l.phone_number

              AND sr.email IS NOT DISTINCT FROM
                lower(trim(l.email))

              AND l.whatsapp_confirmed_at IS NOT NULL

              AND l.lead_status <> 'do_not_contact'

              AND lower(coalesce(l.email, ''))
                NOT LIKE '%@deleted.invalid'

              AND (
                l.billing_country IS NULL
                OR l.billing_country = sr.country
              )

              AND sr.contacted_at IS NOT NULL

              AND sr.whatsapp_confirmed_at IS NOT NULL

              AND sr.terms_accepted_at IS NOT NULL

              AND sr.amount > 0

              AND (
                (
                  sr.country = 'IN'
                  AND sr.currency = 'INR'
                )
                OR (
                  sr.country = 'AE'
                  AND sr.currency = 'AED'
                )
              )

              AND NOT EXISTS (
                SELECT 1
                FROM public.orders o

                WHERE o.report_request_id =
                  sr.report_request_id

                  OR o.report_id = sr.report_id
              )
          )
        ) IS TRUE AS association_valid

      FROM public.service_requests sr`,
  "Report association validation"
);

replaceOnce(
  `    let nextStatus: string;`,
  `    // Invalid associations must not proceed
    // into resume preparation or payment.
    //
    // Cancellation remains available before
    // checkout creation.

    if (
      action !== "cancel_request" &&
      !request.association_valid
    ) {
      throw new CustomerManagementError(
        "The linked report or customer association requires administrative review.",
        409,
        "REPORT_ASSOCIATION_INVALID"
      );
    }

    let nextStatus: string;`,
  "Status transition protection"
);

if (
  source.split(
    "REPORT_ASSOCIATION_INVALID"
  ).length !== 2 ||

  source.split(
    "AS association_valid"
  ).length !== 2 ||

  source.split(
    "async function updateStatus("
  ).length !== 2 ||

  source.split(
    "export async function POST("
  ).length !== 2
) {
  throw new Error(
    "Final structural validation failed."
  );
}

fs.writeFileSync(file, source, "utf8");

console.log("PASS: Final structural validation");

console.log(
  "Report-linked service management completed."
);