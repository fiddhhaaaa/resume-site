import fs from "node:fs";

const apiFile =
  "src/app/api/admin/service-requests/payment-link/route.ts";

const pageFile =
  "src/app/admin/service-requests/[id]/page.tsx";

let api = fs.readFileSync(apiFile, "utf8")
  .replace(/\r\n/g, "\n");

let page = fs.readFileSync(pageFile, "utf8")
  .replace(/\r\n/g, "\n");

function replaceOnce(source, before, after, label) {
  if (source.split(before).length !== 2) {
    throw new Error(`Integration stopped: ${label}`);
  }

  console.log(`PASS: ${label}`);

  return source.replace(before, () => after);
}

// --------------------------------------------------
// 1. Transaction lock order
// --------------------------------------------------

api = replaceOnce(
  api,
  `        LOCK TABLE public.orders
        IN ROW EXCLUSIVE MODE`,
  `        LOCK TABLE
          public.reports,
          public.report_requests,
          public.leads,
          public.orders
        IN ROW EXCLUSIVE MODE`,
  "Transaction lock order"
);

// --------------------------------------------------
// 2. Lock parent report associations
// --------------------------------------------------

api = replaceOnce(
  api,
  `      // Lock the service request.`,
  `      await tx\`
        select r.id
        from public.reports r
        inner join public.service_requests sr
          on sr.report_id = r.id
        where sr.public_reference = \${publicReference}
        for update of r
      \`;

      await tx\`
        select rr.id
        from public.report_requests rr
        inner join public.service_requests sr
          on sr.report_request_id = rr.id
        where sr.public_reference = \${publicReference}
        for update of rr
      \`;

      // Lock the service request.`,
  "Parent report locking"
);

// --------------------------------------------------
// 3. Validate customer and report associations
// --------------------------------------------------

api = replaceOnce(
  api,
  `      const country = request.country;`,
  `      const country = request.country;

      const associations = await tx<
        { id: string }[]
      >\`
        select sr.id

        from public.service_requests sr

        inner join public.leads l
          on l.id = sr.lead_id

        where sr.id = \${request.id}::uuid

          and sr.name is not null

          and length(trim(sr.name))
            between 1 and 100

          and sr.phone_number ~
            '^[+][1-9][0-9]{7,14}$'

          and sr.phone_number = l.phone_number

          and lower(trim(sr.name)) =
            lower(trim(l.name))

          and sr.contacted_at is not null

          and sr.whatsapp_confirmed_at is not null

          and sr.terms_accepted_at is not null

          and l.whatsapp_confirmed_at is not null

          and l.lead_status <> 'do_not_contact'

          and lower(coalesce(l.email, ''))
            not like '%@deleted.invalid'

          and lower(coalesce(sr.email, ''))
            not like '%@deleted.invalid'

          and (
            (
              sr.source in ('direct', 'manual')

              and sr.report_id is null

              and sr.report_request_id is null
            )

            or (
              sr.source = 'free_ats'

              and sr.email is not distinct from
                lower(trim(l.email))

              and (
                l.billing_country is null
                or l.billing_country = sr.country
              )

              and exists (
                select 1

                from public.report_requests rr

                inner join public.reports r
                  on r.id = rr.report_id

                where rr.id = sr.report_request_id

                  and rr.report_id = sr.report_id

                  and rr.lead_id = sr.lead_id

                  and rr.billing_country = sr.country

                  and rr.status = 'report_sent'

                  and rr.contacted_at is not null

                  and rr.report_sent_at is not null

                  and rr.converted_at is null
              )

              and not exists (
                select 1

                from public.orders o

                where (
                  o.report_request_id =
                    sr.report_request_id

                  or o.report_id = sr.report_id
                )

                and o.id is distinct from sr.order_id
              )
            )
          )

        for update of l
      \`;

      if (
        associations.length !== 1 ||
        !validName(request.name) ||
        !validPhone(request.phone_number) ||
        !validEmail(request.email)
      ) {
        return rejected(
          "Customer or report association requires administrative review.",
          409
        );
      }`,
  "Customer and report association validation"
);

// --------------------------------------------------
// 4. Protect existing checkout reuse
// --------------------------------------------------

api = replaceOnce(
  api,
  `          where id =
            \${request.order_id}::uuid

          limit 2`,
  `          where id =
            \${request.order_id}::uuid

            and lead_id is not distinct from
              \${request.lead_id}::uuid

            and report_id is not distinct from
              \${request.report_id}::uuid

            and report_request_id is not distinct from
              \${request.report_request_id}::uuid

            and source = \${request.source}

            and name = trim(\${request.name}::text)

            and phone_number =
              \${request.phone_number}

            and email is not distinct from
              \${request.email}::text

            and terms_accepted_at is not null

            and exists (
              select 1

              from public.service_requests sr

              where sr.id = \${request.id}::uuid

                and sr.order_id = orders.id

                and sr.terms_accepted_at =
                  orders.terms_accepted_at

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
            )

          limit 2`,
  "Existing payment link association protection"
);

// --------------------------------------------------
// 5. Protect checkout completion
// --------------------------------------------------

api = replaceOnce(
  api,
  `          and o.payment_option = 'pay_after'

          and o.status = 'pending'`,
  `          and o.payment_option = 'pay_after'

          and o.lead_id is not distinct from
            sr.lead_id

          and o.report_id is not distinct from
            sr.report_id

          and o.report_request_id is not distinct from
            sr.report_request_id

          and o.source = sr.source

          and o.name = trim(sr.name)

          and o.phone_number = sr.phone_number

          and o.email is not distinct from sr.email

          and sr.terms_accepted_at is not null

          and o.terms_accepted_at =
            sr.terms_accepted_at

          and sr.contacted_at is not null

          and sr.whatsapp_confirmed_at is not null

          and exists (
            select 1
            from public.leads l
            where l.id = sr.lead_id

              and l.phone_number = sr.phone_number

              and l.whatsapp_confirmed_at
                is not null

              and l.lead_status <> 'do_not_contact'

              and lower(coalesce(l.email, ''))
                not like '%@deleted.invalid'
          )

          and (
            (
              sr.source in ('direct', 'manual')

              and sr.report_id is null

              and sr.report_request_id is null
            )

            or (
              sr.source = 'free_ats'

              and exists (
                select 1

                from public.report_requests rr

                where rr.id = sr.report_request_id

                  and rr.report_id = sr.report_id

                  and rr.lead_id = sr.lead_id

                  and rr.billing_country = sr.country

                  and rr.status = 'report_sent'

                  and rr.report_sent_at is not null

                  and rr.converted_at is null
              )
            )
          )

          and o.status = 'pending'`,
  "Checkout completion association protection"
);

// --------------------------------------------------
// 6. Require the configured website origin
// --------------------------------------------------

api = replaceOnce(
  api,
  `    const siteOrigin = getSiteOrigin();`,
  `    const siteOrigin = getSiteOrigin();

    if (req.headers.get("origin") !== siteOrigin) {
      return fail(
        "Invalid request origin.",
        403
      );
    }`,
  "Request origin protection"
);

// --------------------------------------------------
// 7. Admin page association eligibility
// --------------------------------------------------

page = replaceOnce(
  page,
  `type RequestRow = {`,
  `type RequestRow = {
  association_valid: boolean;`,
  "Admin association type"
);

page = replaceOnce(
  page,
  `      o.whatsapp_delivered_at
    FROM public.service_requests sr`,
  `      o.whatsapp_delivered_at,

      (
        (
          sr.source IN ('direct', 'manual')

          AND sr.report_id IS NULL

          AND sr.report_request_id IS NULL
        )

        OR (
          sr.source = 'free_ats'

          AND EXISTS (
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
          )

          AND NOT EXISTS (
            SELECT 1

            FROM public.orders conflicting

            WHERE (
              conflicting.report_request_id =
                sr.report_request_id

              OR conflicting.report_id = sr.report_id
            )

            AND conflicting.id IS DISTINCT FROM
              sr.order_id
          )
        )
      ) IS TRUE AS association_valid

    FROM public.service_requests sr`,
  "Admin report association query"
);

page = replaceOnce(
  page,
  `    request.report_id ||
    request.report_request_id
  );`,
  `    request.report_id ||
    request.report_request_id ||
    request.source === "free_ats"
  );`,
  "Inherited customer protection"
);

page = replaceOnce(
  page,
  `          checkoutAvailable && !reportLinked`,
  `          checkoutAvailable &&
          request.association_valid`,
  "Enable validated report-linked checkout"
);

page = replaceOnce(
  page,
  `      <AdminServicePaymentActions`,
  `      {reportLinked &&
        !request.association_valid &&
        request.status !== "converted" &&
        request.status !== "cancelled" && (
          <p
            role="alert"
            className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
          >
            The linked report or customer association
            requires administrative review before
            payment collection.
          </p>
        )}

      <AdminServicePaymentActions`,
  "Invalid association warning"
);

// --------------------------------------------------
// 8. Final structural validation
// --------------------------------------------------

if (
  api.split(
    "async function claimCheckout("
  ).length !== 2 ||

  api.split(
    "async function completeCheckout("
  ).length !== 2 ||

  api.split(
    "export async function POST("
  ).length !== 2 ||

  api.split(
    "const associations = await tx"
  ).length !== 2 ||

  page.split(
    "AS association_valid"
  ).length !== 2 ||

  page.split(
    "<AdminServicePaymentActions"
  ).length !== 2 ||

  page.includes(
    "checkoutAvailable && !reportLinked"
  )
) {
  throw new Error(
    "Final structural validation failed."
  );
}

console.log("PASS: Final structural validation");

fs.writeFileSync(apiFile, api, "utf8");
fs.writeFileSync(pageFile, page, "utf8");

console.log(
  "Report-linked payment integration completed."
);