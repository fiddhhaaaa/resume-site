import fs from "node:fs";

const ordersFile = "src/lib/orders.ts";

const payAfterFile =
  "src/lib/payments/pay-after-confirmation.ts";

let orders = fs.readFileSync(ordersFile, "utf8")
  .replace(/\r\n/g, "\n");

let payAfter = fs.readFileSync(payAfterFile, "utf8")
  .replace(/\r\n/g, "\n");

function replaceOnce(source, before, after, label) {
  if (source.split(before).length !== 2) {
    throw new Error(`Integration stopped: ${label}`);
  }

  console.log(`PASS: ${label}`);

  return source.replace(before, () => after);
}

const conversionImport = `import {
  convertPaidReport,
} from "@/lib/payments/report-conversion";`;

const transactionProtection = `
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

    await tx\`
      SELECT r.id
      FROM public.reports r
      INNER JOIN public.orders o
        ON o.report_id = r.id
      WHERE o.id = \${orderId}::uuid
      FOR UPDATE OF r
    \`;

    await tx\`
      SELECT rr.id
      FROM public.report_requests rr
      INNER JOIN public.orders o
        ON o.report_request_id = rr.id
      WHERE o.id = \${orderId}::uuid
      FOR UPDATE OF rr
    \`;
`;

// --------------------------------------------------
// 1. Import shared conversion function
// --------------------------------------------------

orders = replaceOnce(
  orders,
  `import { db } from "@/lib/db";`,
  `import { db } from "@/lib/db";

${conversionImport}`,
  "Prepaid conversion import"
);

payAfter = replaceOnce(
  payAfter,
  `import { db } from "@/lib/db";`,
  `import { db } from "@/lib/db";

${conversionImport}`,
  "Pay-after conversion import"
);

// --------------------------------------------------
// 2. Razorpay and legacy payment transaction
// --------------------------------------------------

orders = replaceOnce(
  orders,
  `  const rows = await sql<PaidOrder[]>\``,
  `  const rows = await sql.begin(async (tx) => {
${transactionProtection}
    const confirmed = await tx<PaidOrder[]>\``,
  "Prepaid transaction protection"
);

orders = replaceOnce(
  orders,
  `      phone_number,
      source
  \`;

  const order = rows[0];`,
  `      phone_number,
      source
    \`;

    if (confirmed.length > 1) {
      throw new Error(
        "Unexpected prepaid confirmation result."
      );
    }

    if (confirmed.length === 1) {
      await convertPaidReport(
        tx,
        confirmed[0].id
      );
    }

    return confirmed;
  });

  const order = rows[0];`,
  "Razorpay prepaid report conversion"
);

// Prevent the legacy confirmation function
// from recording pay-after or Stripe payments.

orders = replaceOnce(
  orders,
  `    where id = \${orderId}

      and status = 'pending'`,
  `    where id = \${orderId}

      and payment_option = 'prepaid'

      and provider in ('razorpay', 'dev')

      and status = 'pending'`,
  "Legacy payment option protection"
);

// --------------------------------------------------
// 3. Stripe prepaid transaction
// --------------------------------------------------

orders = replaceOnce(
  orders,
  `  const rows = await sql<
    { id: string }[]
  >\``,
  `  const rows = await sql.begin(async (tx) => {
${transactionProtection}

    if (
      process.env.VERCEL_ENV === "production" ||
      process.env.STRIPE_SANDBOX_ENABLED !== "true"
    ) {
      throw new Error(
        "Stripe sandbox operations are unavailable."
      );
    }

    const confirmed = await tx<
      { id: string }[]
    >\``,
  "Stripe prepaid transaction protection"
);

orders = replaceOnce(
  orders,
  `    returning id
  \`;

  // --------------------------------------------------
  // 5. Confirm exactly one order was updated.`,
  `    returning id
    \`;

    if (
      confirmed.length > 1 ||
      (
        confirmed.length === 1 &&
        confirmed[0].id !== orderId
      )
    ) {
      throw new Error(
        "Unexpected Stripe confirmation result."
      );
    }

    if (confirmed.length === 1) {
      await convertPaidReport(
        tx,
        confirmed[0].id
      );
    }

    return confirmed;
  });

  // --------------------------------------------------
  // 5. Confirm exactly one order was updated.`,
  "Stripe prepaid report conversion"
);

// --------------------------------------------------
// 4. Pay-after transaction lock order
// --------------------------------------------------

payAfter = replaceOnce(
  payAfter,
  `        LOCK TABLE public.orders
        IN ROW EXCLUSIVE MODE`,
  `        LOCK TABLE
          public.reports,
          public.report_requests,
          public.leads,
          public.orders
        IN ROW EXCLUSIVE MODE`,
  "Pay-after transaction lock order"
);

payAfter = replaceOnce(
  payAfter,
  `      // Lock the linked service request.`,
  `      // Lock report associations before
      // locking the linked service request.

      await tx\`
        SELECT r.id
        FROM public.reports r
        INNER JOIN public.orders o
          ON o.report_id = r.id
        WHERE o.id = \${input.orderId}::uuid
        FOR UPDATE OF r
      \`;

      await tx\`
        SELECT rr.id
        FROM public.report_requests rr
        INNER JOIN public.orders o
          ON o.report_request_id = rr.id
        WHERE o.id = \${input.orderId}::uuid
        FOR UPDATE OF rr
      \`;

      // Lock the linked service request.`,
  "Pay-after parent report locking"
);

// --------------------------------------------------
// 5. Strengthen service conversion association
// --------------------------------------------------

payAfter = replaceOnce(
  payAfter,
  `              and o.status = 'paid'`,
  `              and o.lead_id is not distinct from
                sr.lead_id

              and o.report_id is not distinct from
                sr.report_id

              and o.report_request_id
                is not distinct from
                sr.report_request_id

              and o.source = sr.source

              and o.name = trim(sr.name)

              and o.phone_number =
                sr.phone_number

              and o.email is not distinct from
                sr.email

              and sr.lead_id is not null

              and sr.contacted_at is not null

              and sr.whatsapp_confirmed_at
                is not null

              and lower(coalesce(sr.email, ''))
                not like '%@deleted.invalid'

              and o.status = 'paid'`,
  "Pay-after service association protection"
);

// --------------------------------------------------
// 6. Convert report after service conversion
// --------------------------------------------------

payAfter = replaceOnce(
  payAfter,
  `      // No legacy confirmation email.`,
  `      if (converted.length === 1) {
        await convertPaidReport(
          tx,
          input.orderId
        );
      }

      // No legacy confirmation email.`,
  "Verified pay-after report conversion"
);

// --------------------------------------------------
// 7. Final structural validation
// --------------------------------------------------

if (
  orders.split(
    "await convertPaidReport("
  ).length !== 3 ||

  payAfter.split(
    "await convertPaidReport("
  ).length !== 2 ||

  orders.split(
    "await sql.begin("
  ).length !== 3 ||

  orders.split(
    "export async function markOrderPaid("
  ).length !== 2 ||

  orders.split(
    "export async function markStripeOrderPaid("
  ).length !== 2 ||

  payAfter.split(
    "export async function markPayAfterOrderPaid("
  ).length !== 2
) {
  throw new Error(
    "Final structural validation failed."
  );
}

console.log("PASS: Final structural validation");

fs.writeFileSync(ordersFile, orders, "utf8");

fs.writeFileSync(payAfterFile, payAfter, "utf8");

console.log(
  "Verified report conversion integration completed."
);