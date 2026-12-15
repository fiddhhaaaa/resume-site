import fs from "node:fs";

const file = "src/lib/admin/customers.ts";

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
// 1. Match the report service transaction lock order
// --------------------------------------------------

replaceOnce(
  `    async (tx) => {
      // Lock the parent report first.`,
  `    async (tx) => {
      await tx\`
        SET LOCAL lock_timeout = '5s'
      \`;

      await tx\`
        SET LOCAL statement_timeout = '15s'
      \`;

      await tx\`
        LOCK TABLE
          public.reports,
          public.report_requests,
          public.leads,
          public.orders,
          public.service_requests
        IN ROW EXCLUSIVE MODE
      \`;

      // Lock the parent report first.`,
  "Transaction lock protection"
);

// --------------------------------------------------
// 2. Protect converted reports
// --------------------------------------------------

replaceOnce(
  `      // Do not modify closed requests.`,
  `      // Do not modify converted requests.

      if (request.status === "converted") {
        throw new CustomerManagementError(
          "This report has already been converted into a paid service.",
          409,
          "REQUEST_CONVERTED"
        );
      }

      // Do not modify closed requests.`,
  "Converted report protection"
);

// --------------------------------------------------
// 3. Protect existing paid service associations
// --------------------------------------------------

replaceOnce(
  `      // Serialize customer operations`,
  `      // Prevent changes to customer information
      // while a payment or service workflow exists.
      //
      // The parent report and request are already
      // locked, preventing concurrent creation
      // through the report service backend.

      const existingWorkflows = await tx<
        { id: string }[]
      >\`
        select o.id

        from public.orders o

        where (
          o.report_request_id =
            \${request.id}::uuid

          or o.report_id =
            \${request.report_id}::uuid
        )

        union all

        select sr.id

        from public.service_requests sr

        where (
          sr.report_request_id =
            \${request.id}::uuid

          or sr.report_id =
            \${request.report_id}::uuid
        )

        and (
          sr.status <> 'cancelled'

          or sr.order_id is not null

          or sr.checkout_creation_status <>
            'not_started'
        )

        limit 1
      \`;

      if (existingWorkflows.length !== 0) {
        throw new CustomerManagementError(
          "Customer details and billing country are locked because a paid service workflow already exists.",
          409,
          "CUSTOMER_ASSOCIATION_LOCKED"
        );
      }

      // Serialize customer operations`,
  "Existing workflow protection"
);

// --------------------------------------------------
// 4. Structural validation
// --------------------------------------------------

if (
  source.split(
    "CUSTOMER_ASSOCIATION_LOCKED"
  ).length !== 2 ||

  source.split(
    "REQUEST_CONVERTED"
  ).length !== 2 ||

  source.split(
    "export async function saveReportCustomer("
  ).length !== 2 ||

  source.split(
    "export function normalizeCustomerPhone("
  ).length !== 2
) {
  throw new Error(
    "Final structural validation failed."
  );
}

fs.writeFileSync(file, source, "utf8");

console.log("PASS: Final structural validation");

console.log(
  "Report customer association protection completed."
);