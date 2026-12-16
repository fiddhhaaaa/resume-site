import fs from "node:fs";

const file = "src/app/admin/reports/[id]/page.tsx";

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
  'import AdminReportActions from "@/components/AdminReportActions";',
  `import AdminReportActions from "@/components/AdminReportActions";
import AdminReportServiceActions from "@/components/AdminReportServiceActions";

import {
  isCountryCode,
  getCurrency,
  minorAmount,
} from "@/lib/pricing";

import {
  isPaymentOptionAvailable,
  isPaymentCheckoutAvailable,
} from "@/config/payment-availability";`,
  "Service imports"
);

replaceOnce(
  "type ReportRow = {",
  `type ReportRow = {
  report_id: string;
  customer_confirmed: boolean;
  existing_order_id: string | null;
  existing_service_id: string | null;
  existing_prepaid_amount: number | null;
  can_reuse_prepaid: boolean;`,
  "Report association types"
);

replaceOnce(
  `      l.name,
      l.phone_number`,
  `      l.name,
      l.phone_number,
      rr.report_id,

      (
        rr.lead_id is not null
        and rr.contacted_at is not null
        and rr.report_sent_at is not null
        and rr.converted_at is null
        and l.name is not null
        and length(trim(l.name)) > 0
        and l.phone_number is not null
        and l.whatsapp_confirmed_at is not null
        and l.lead_status <> 'do_not_contact'
        and lower(coalesce(l.email, ''))
          not like '%@deleted.invalid'
        and (
          l.billing_country is null
          or l.billing_country = rr.billing_country
        )
      ) is true as customer_confirmed,

      linked_order.id as existing_order_id,

      linked_service.id as existing_service_id,

      case
        when linked_order.payment_option = 'prepaid'
        then linked_order.amount
        else null
      end as existing_prepaid_amount,

      (
        linked_order.id is not null
        and linked_service.id is null
        and linked_order.association_count = 1
        and linked_order.payment_option = 'prepaid'
        and linked_order.source = 'free_ats'
        and linked_order.status = 'pending'
        and linked_order.paid_at is null
        and linked_order.provider_ref is null
        and linked_order.terms_accepted_at is not null
        and linked_order.lead_id = rr.lead_id
        and linked_order.report_id = rr.report_id
        and linked_order.report_request_id = rr.id
        and linked_order.country = rr.billing_country
        and linked_order.phone_number = l.phone_number
        and linked_order.name = trim(l.name)
        and linked_order.email is not distinct from
          lower(trim(l.email))
        and linked_order.amount > 0
        and linked_order.token ~ '^[A-Za-z0-9_-]{20,64}$'
        and (
          (
            linked_order.provider = 'razorpay'
            and linked_order.country = 'IN'
            and linked_order.currency = 'INR'
            and linked_order.provider_order_id
              ~ '^order_[A-Za-z0-9]{1,64}$'
          )
          or
          (
            linked_order.provider = 'stripe'
            and linked_order.country = 'AE'
            and linked_order.currency = 'AED'
            and linked_order.provider_order_id
              ~ '^cs_test_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
          )
        )
      ) is true as can_reuse_prepaid`,
  "Report service query fields"
);

replaceOnce(
  `    LEFT JOIN public.leads l
      ON l.id = rr.lead_id`,
  `    LEFT JOIN public.leads l
      ON l.id = rr.lead_id

    LEFT JOIN LATERAL (
      select
        o.*,
        count(*) over () as association_count

      from public.orders o

      where o.report_request_id = rr.id
        or o.report_id = rr.report_id

      order by o.created_at desc, o.id

      limit 1
    ) linked_order on true

    LEFT JOIN LATERAL (
      select sr.id

      from public.service_requests sr

      where (
        sr.report_request_id = rr.id
        or sr.report_id = rr.report_id
      )

      and (
        sr.status <> 'cancelled'
        or sr.order_id is not null
        or sr.checkout_creation_status <> 'not_started'
      )

      order by sr.created_at desc, sr.id

      limit 1
    ) linked_service on true`,
  "Existing workflow associations"
);

replaceOnce(
  "      {/* Overall ATS assessment */}",
  `      {/* Paid resume service management */}

      {isCountryCode(row.billing_country) ? (
        <AdminReportServiceActions
          key={JSON.stringify([
            actionsKey,
            row.customer_confirmed,
            row.existing_order_id,
            row.existing_service_id,
            row.existing_prepaid_amount,
            row.can_reuse_prepaid,
          ])}
          requestId={row.id}
          reportStatus={row.status}
          customerConfirmed={row.customer_confirmed}
          phoneNumber={row.phone_number}
          country={row.billing_country}
          currency={getCurrency(row.billing_country)}
          prepaid={{
            amount: minorAmount(
              row.billing_country,
              "prepaid"
            ),
            available:
              isPaymentCheckoutAvailable(
                row.billing_country,
                "prepaid"
              ) &&
              !(
                row.billing_country === "IN" &&
                process.env.PAYMENT_PROVIDER === "dev"
              ),
          }}
          payAfter={{
            amount: minorAmount(
              row.billing_country,
              "pay_after"
            ),
            available: isPaymentOptionAvailable(
              row.billing_country,
              "pay_after"
            ),
          }}
          existingOrderId={row.existing_order_id}
          existingServiceId={row.existing_service_id}
          existingPrepaidAmount={
            row.existing_prepaid_amount
          }
          canReusePrepaid={row.can_reuse_prepaid}
        />
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold">
            Paid Resume Service
          </h2>

          <p className="mt-2 text-sm text-slate-600">
            Confirm the customer's billing country
            before creating a paid service.
          </p>

          {row.existing_order_id && (
            <Link
              href={\`/admin/orders/\${row.existing_order_id}\`}
              className="mt-3 block text-sm text-blue-700"
            >
              View existing payment order
            </Link>
          )}

          {row.existing_service_id && (
            <Link
              href={\`/admin/service-requests/\${row.existing_service_id}\`}
              className="mt-3 block text-sm text-blue-700"
            >
              View existing service request
            </Link>
          )}
        </section>
      )}

      {/* Overall ATS assessment */}`,
  "Paid service component integration"
);

if (
  source.split("<AdminReportServiceActions").length !== 2 ||
  source.split("<AdminReportActions").length !== 2 ||
  source.split("LEFT JOIN LATERAL").length !== 3
) {
  throw new Error("Final structural validation failed.");
}

fs.writeFileSync(file, source, "utf8");

console.log("PASS: Final structural validation");
console.log("Report service integration completed.");