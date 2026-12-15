import postgres from "postgres";

const EXPECTED_HOST =
  "ep-lingering-unit-bbs5kwi8-pooler.c-15.us-east-1.aws.neon.tech";

const url = process.env.DATABASE_URL;

if (!url) {
  throw new Error("DATABASE_URL is missing.");
}

const parsed = new URL(url);

if (
  parsed.hostname !== EXPECTED_HOST ||
  parsed.pathname !== "/neondb"
) {
  throw new Error(
    "Database safety check failed. Development database required."
  );
}

if (process.env.VERCEL_ENV === "production") {
  throw new Error(
    "Production execution is prohibited."
  );
}

const sql = postgres(url, {
  ssl: "require",
  prepare: false,
  max: 1,
  idle_timeout: 10,
  connect_timeout: 10,
});

let passed = 0;
let failed = 0;

function check(label, condition) {
  if (condition) {
    passed++;
    console.log(`PASS: ${label}`);
  } else {
    failed++;
    console.error(`FAIL: ${label}`);
  }
}

const requiredTables = {
  reports: [
    "id",
    "public_reference",
    "expires_at",
  ],

  report_requests: [
    "id",
    "report_id",
    "lead_id",
    "billing_country",
    "status",
    "contacted_at",
    "report_sent_at",
    "converted_at",
  ],

  leads: [
    "id",
    "name",
    "email",
    "phone_number",
    "billing_country",
    "lead_status",
    "whatsapp_confirmed_at",
  ],

  orders: [
    "id",
    "lead_id",
    "report_id",
    "report_request_id",
    "public_reference",
    "payment_option",
    "source",
    "provider",
    "provider_order_id",
    "provider_ref",
    "country",
    "currency",
    "amount",
    "status",
    "paid_at",
    "terms_accepted_at",
  ],

  service_requests: [
    "id",
    "lead_id",
    "report_id",
    "report_request_id",
    "order_id",
    "public_reference",
    "payment_option",
    "source",
    "country",
    "currency",
    "amount",
    "status",
    "checkout_creation_status",
    "checkout_attempt_id",
    "checkout_started_at",
    "checkout_completed_at",
  ],

  rate_events: [
    "at",
  ],

  scoring_cache: [],
};

try {
  console.log("\nDATABASE INTEGRITY TEST");
  console.log("======================\n");

  await sql.begin(async (tx) => {
    await tx`
      SET TRANSACTION READ ONLY
    `;

    await tx`
      SET LOCAL statement_timeout = '30s'
    `;

    const identity = await tx`
      select
        current_database() as database,
        current_setting(
          'transaction_read_only'
        ) as read_only
    `;

    check(
      "Development database connection",
      identity[0]?.database === "neondb"
    );

    check(
      "Read-only transaction",
      identity[0]?.read_only === "on"
    );

    // ------------------------------------------
    // 1. Required tables and columns
    // ------------------------------------------

    const tables = await tx`
      select table_name

      from information_schema.tables

      where table_schema = 'public'
    `;

    const columns = await tx`
      select
        table_name,
        column_name

      from information_schema.columns

      where table_schema = 'public'
    `;

    const tableNames = new Set(
      tables.map((row) => row.table_name)
    );

    const columnNames = new Set(
      columns.map(
        (row) =>
          `${row.table_name}.${row.column_name}`
      )
    );

    for (const [table, fields] of
      Object.entries(requiredTables)) {

      check(
        `Table: ${table}`,
        tableNames.has(table)
      );

      for (const field of fields) {
        check(
          `Column: ${table}.${field}`,
          columnNames.has(`${table}.${field}`)
        );
      }
    }

    if (failed > 0) {
      throw new Error(
        "Required database schema is incomplete."
      );
    }

    // ------------------------------------------
    // 2. Required indexes
    // ------------------------------------------

    const indexes = await tx`
      select
        idx.relname as index_name,
        tbl.relname as table_name,
        i.indisunique as is_unique,
        i.indisvalid as is_valid,
        i.indisready as is_ready,
        pg_get_indexdef(i.indexrelid)
          as definition

      from pg_index i

      join pg_class idx
        on idx.oid = i.indexrelid

      join pg_class tbl
        on tbl.oid = i.indrelid

      join pg_namespace ns
        on ns.oid = tbl.relnamespace

      where ns.nspname = 'public'
    `;

    function checkIndex(name, unique, table) {
      const index = indexes.find(
        (row) => row.index_name === name
      );

      check(
        `Index: ${name}`,
        Boolean(
          index &&
          index.table_name === table &&
          index.is_valid &&
          index.is_ready &&
          (!unique || index.is_unique)
        )
      );
    }

    checkIndex(
      "orders_unique_report_request_idx",
      true,
      "orders"
    );

    checkIndex(
      "service_requests_unique_active_report_request_idx",
      true,
      "service_requests"
    );

    checkIndex(
      "service_requests_checkout_attempt_idx",
      true,
      "service_requests"
    );

    checkIndex(
      "service_requests_checkout_review_idx",
      false,
      "service_requests"
    );

    check(
      "Unique customer phone index",
      indexes.some(
        (row) =>
          row.table_name === "leads" &&
          row.is_unique &&
          row.is_valid &&
          row.is_ready &&
          /\(phone_number\)/i.test(
            row.definition
          )
      )
    );

    // ------------------------------------------
    // 3. Checkout tracking constraints
    // ------------------------------------------

    const constraints = await tx`
      select
        c.conname as name,
        c.convalidated as validated,
        pg_get_constraintdef(c.oid)
          as definition

      from pg_constraint c

      where c.conrelid =
        'public.service_requests'::regclass

        and c.contype = 'c'
    `;

    for (const name of [
      "service_requests_checkout_creation_status_check",
      "service_requests_checkout_tracking_check",
    ]) {
      check(
        `Constraint: ${name}`,
        constraints.some(
          (row) =>
            row.name === name &&
            row.validated
        )
      );
    }

    // ------------------------------------------
    // 4. Required foreign key relationships
    // ------------------------------------------

    const foreignKeys = await tx`
      select
        source.relname as source_table,
        target.relname as target_table,
        attr.attname as source_column,
        c.convalidated as validated

      from pg_constraint c

      join pg_class source
        on source.oid = c.conrelid

      join pg_class target
        on target.oid = c.confrelid

      join pg_namespace ns
        on ns.oid = source.relnamespace

      join pg_attribute attr
        on attr.attrelid = source.oid

        and attr.attnum = c.conkey[1]

      where c.contype = 'f'

        and ns.nspname = 'public'

        and cardinality(c.conkey) = 1
    `;

    const expectedForeignKeys = [
      ["report_requests", "report_id", "reports"],
      ["report_requests", "lead_id", "leads"],
      ["orders", "lead_id", "leads"],
      ["orders", "report_id", "reports"],
      ["orders", "report_request_id", "report_requests"],
      ["service_requests", "lead_id", "leads"],
      ["service_requests", "report_id", "reports"],
      ["service_requests", "report_request_id", "report_requests"],
      ["service_requests", "order_id", "orders"],
    ];

    for (const [source, column, target] of
      expectedForeignKeys) {

      check(
        `Foreign key: ${source}.${column} -> ${target}`,
        foreignKeys.some(
          (row) =>
            row.source_table === source &&
            row.source_column === column &&
            row.target_table === target &&
            row.validated
        )
      );
    }

    // ------------------------------------------
    // 5. Duplicate customer phone numbers
    // ------------------------------------------

    const duplicatePhones = await tx`
      select count(*)::int as total

      from (
        select phone_number

        from public.leads

        where phone_number is not null

        group by phone_number

        having count(*) > 1
      ) duplicates
    `;

    check(
      "No duplicate customer phone numbers",
      duplicatePhones[0].total === 0
    );

    // ------------------------------------------
    // 6. Duplicate report-linked orders
    // ------------------------------------------

    const duplicateOrders = await tx`
      select count(*)::int as total

      from (
        select report_request_id

        from public.orders

        where report_request_id is not null

        group by report_request_id

        having count(*) > 1
      ) duplicates
    `;

    check(
      "No duplicate report-linked orders",
      duplicateOrders[0].total === 0
    );

    // ------------------------------------------
    // 7. Duplicate active service requests
    // ------------------------------------------

    const duplicateServices = await tx`
      select count(*)::int as total

      from (
        select report_request_id

        from public.service_requests

        where report_request_id is not null

          and (
            status <> 'cancelled'

            or order_id is not null

            or checkout_creation_status
              <> 'not_started'
          )

        group by report_request_id

        having count(*) > 1
      ) duplicates
    `;

    check(
      "No duplicate active report-linked services",
      duplicateServices[0].total === 0
    );

    // ------------------------------------------
    // 8. Conflicting report payment workflows
    // ------------------------------------------

    const conflicts = await tx`
      select count(*)::int as total

      from public.service_requests sr

      join public.orders o
        on o.report_request_id =
          sr.report_request_id

      where sr.report_request_id is not null

        and (
          sr.status <> 'cancelled'

          or sr.order_id is not null

          or sr.checkout_creation_status
            <> 'not_started'
        )

        and (
          sr.order_id is distinct from o.id

          or o.payment_option <> 'pay_after'

          or sr.lead_id is distinct from
            o.lead_id

          or sr.report_id is distinct from
            o.report_id

          or sr.country is distinct from
            o.country

          or sr.currency is distinct from
            o.currency

          or sr.amount is distinct from
            o.amount
        )
    `;

    check(
      "No conflicting report payment workflows",
      conflicts[0].total === 0
    );

    // ------------------------------------------
    // 9. Invalid payment amounts and markets
    // ------------------------------------------

    const invalidOrders = await tx`
      select count(*)::int as total

      from public.orders

      where (
        amount > 0

        and (
          (country = 'IN' and currency = 'INR')

          or

          (country = 'AE' and currency = 'AED')
        )
      ) is not true
    `;

    check(
      "Valid order amounts and currencies",
      invalidOrders[0].total === 0
    );

    const invalidServices = await tx`
      select count(*)::int as total

      from public.service_requests

      where (
        amount > 0

        and (
          (country = 'IN' and currency = 'INR')

          or

          (country = 'AE' and currency = 'AED')
        )
      ) is not true
    `;

    check(
      "Valid service amounts and currencies",
      invalidServices[0].total === 0
    );

    // ------------------------------------------
    // 10. Checkout tracking consistency
    // ------------------------------------------

    const invalidTracking = await tx`
      select count(*)::int as total

      from public.service_requests

      where (
        (
          checkout_creation_status =
            'not_started'

          and checkout_attempt_id is null

          and checkout_started_at is null

          and checkout_completed_at is null
        )

        or (
          checkout_creation_status in (
            'creating',
            'review_required'
          )

          and checkout_attempt_id is not null

          and checkout_started_at is not null

          and checkout_completed_at is null

          and order_id is not null
        )

        or (
          checkout_creation_status = 'created'

          and checkout_attempt_id is not null

          and checkout_started_at is not null

          and checkout_completed_at is not null

          and checkout_completed_at >=
            checkout_started_at

          and order_id is not null
        )
      ) is not true
    `;

    check(
      "Valid checkout tracking records",
      invalidTracking[0].total === 0
    );

    // ------------------------------------------
    // 11. Payment confirmation consistency
    // ------------------------------------------

    const invalidPayments = await tx`
      select count(*)::int as total

      from public.orders

      where (
        paid_at is not null

        and provider_ref is null
      )

      or (
        paid_at is null

        and status in (
          'paid',
          'in_progress',
          'delivered'
        )
      )
    `;

    check(
      "Valid payment confirmation records",
      invalidPayments[0].total === 0
    );

    // ------------------------------------------
    // 12. Converted service consistency
    // ------------------------------------------

    const invalidConversions = await tx`
      select count(*)::int as total

      from public.service_requests sr

      where sr.status = 'converted'

        and not exists (
          select 1

          from public.orders o

          where o.id = sr.order_id

            and o.paid_at is not null

            and o.provider_ref is not null

            and o.payment_option = 'pay_after'

            and o.country = sr.country

            and o.currency = sr.currency

            and o.amount = sr.amount

            and sr.checkout_creation_status =
              'created'
        )
    `;

    check(
      "Converted services have recorded payments",
      invalidConversions[0].total === 0
    );

    // ------------------------------------------
    // 13. Converted report consistency
    // ------------------------------------------

    const invalidReportConversions = await tx`
      select count(*)::int as total

      from public.report_requests rr

      where rr.status = 'converted'

        and (
          rr.converted_at is null

          or not exists (
            select 1

            from public.orders o

            where o.report_request_id = rr.id

              and o.report_id = rr.report_id

              and o.lead_id = rr.lead_id

              and o.paid_at is not null

              and o.provider_ref is not null
          )
        )
    `;

    check(
      "Converted reports have recorded payments",
      invalidReportConversions[0].total === 0
    );

    // ------------------------------------------
    // 14. Aggregate database inventory
    // ------------------------------------------

    const inventory = await tx`
      select
        (
          select count(*)::int
          from public.reports
        ) as reports,

        (
          select count(*)::int
          from public.report_requests
        ) as report_requests,

        (
          select count(*)::int
          from public.leads
        ) as customers,

        (
          select count(*)::int
          from public.orders
        ) as orders,

        (
          select count(*)::int
          from public.service_requests
        ) as service_requests
    `;

    console.log("\nDATABASE INVENTORY");
    console.table(inventory);
  });

} catch (error) {
  failed++;

  console.error(
    "Database integrity test stopped.",
    error?.code ?? "",
    error?.message ?? ""
  );

} finally {
  await sql.end({ timeout: 5 });

  console.log("\n======================");
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);
  console.log(`Total: ${passed + failed}`);

  console.log(
    failed === 0
      ? "DATABASE INTEGRITY CHECK PASSED"
      : "DATABASE INTEGRITY CHECK FAILED"
  );

  process.exitCode = failed === 0 ? 0 : 1;
}