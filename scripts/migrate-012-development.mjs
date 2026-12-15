import postgres from "postgres";

const EXPECTED_BRANCH = "br-red-thunder-bbq8dtfo";
const EXPECTED_DATABASE = "neondb";

const EXPECTED_HOST =
  "ep-lingering-unit-bbs5kwi8-pooler.c-15.us-east-1.aws.neon.tech";

const REQUIRED_COLUMNS = [
  "id",
  "email",
  "provider_order_id",
  "provider_ref",
  "paid_at",
  "phone_number",
  "payment_option",
  "public_reference",
  "source",
];

const REQUIRED_TABLES = [
  "leads",
  "orders",
  "rate_events",
  "report_requests",
  "reports",
  "scoring_cache",
  "scoring_cache_reports",
  "service_requests",
];

const PROTECTION_FLAGS = [
  "PRIVACY_DELETION_ENABLED",
  "PREPAID_ENABLED",
  "PREPAID_IN_ENABLED",
  "PREPAID_AE_ENABLED",
  "PAY_AFTER_ENABLED",
  "PAY_AFTER_IN_ENABLED",
  "PAY_AFTER_AE_ENABLED",
];

const EXPECTED_BASELINE = {
  total_orders: "2",
  orders_with_email: "2",
  provider_order_references: "2",
  payment_references: "0",
  recorded_payments: "0",
};

async function getFinancialCounts(tx) {
  const [row] = await tx`
    SELECT
      COUNT(*) AS total_orders,
      COUNT(email) AS orders_with_email,
      COUNT(provider_order_id) AS provider_order_references,
      COUNT(provider_ref) AS payment_references,
      COUNT(paid_at) AS recorded_payments
    FROM public.orders
  `;

  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      String(value),
    ])
  );
}

function assertCounts(actual, expected, label) {
  for (const key of Object.keys(expected)) {
    if (actual[key] !== expected[key]) {
      throw new Error(
        `${label}: ${key} does not match expected value.`
      );
    }
  }
}

async function main() {
  console.log("Migration 012 - Development database");
  console.log("------------------------------------");

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is missing.");
  }

  const databaseUrl = new URL(process.env.DATABASE_URL);

  if (databaseUrl.hostname !== EXPECTED_HOST) {
    throw new Error("Unexpected database hostname.");
  }

  for (const flag of PROTECTION_FLAGS) {
    if (process.env[flag] !== "false") {
      throw new Error(
        `Protection flag ${flag} must be false.`
      );
    }
  }

  console.log("PASS: Database hostname verified.");
  console.log("PASS: All protection flags disabled.");

  const sql = postgres(process.env.DATABASE_URL, {
    ssl: "require",
    prepare: false,
    max: 1,
  });

  try {
    await sql.begin(async (tx) => {
      const [identity] = await tx`
        SELECT
          current_database() AS database_name,
          current_setting(
            'neon.branch_id',
            true
          ) AS branch_id
      `;

      if (identity.database_name !== EXPECTED_DATABASE) {
        throw new Error("Unexpected database name.");
      }

      if (identity.branch_id !== EXPECTED_BRANCH) {
        throw new Error(
          "Unexpected Neon branch. Migration blocked."
        );
      }

      console.log("PASS: Development branch verified.");
      console.log("Branch:", identity.branch_id);

      await tx`
        SET LOCAL lock_timeout = '5s'
      `;

      await tx`
        SET LOCAL statement_timeout = '30s'
      `;

      const tables = await tx`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_type = 'BASE TABLE'
      `;

      const tableNames = new Set(
        tables.map((row) => row.table_name)
      );

      for (const table of REQUIRED_TABLES) {
        if (!tableNames.has(table)) {
          throw new Error(
            `Required table missing: ${table}`
          );
        }
      }

      console.log("PASS: Required database tables exist.");

      await tx`
        LOCK TABLE public.orders
        IN ACCESS EXCLUSIVE MODE
      `;

      const columns = await tx`
        SELECT
          column_name,
          data_type,
          is_nullable
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'orders'
      `;

      const columnMap = new Map(
        columns.map((row) => [
          row.column_name,
          row,
        ])
      );

      for (const column of REQUIRED_COLUMNS) {
        if (!columnMap.has(column)) {
          throw new Error(
            `Required order column missing: ${column}`
          );
        }
      }

      console.log("PASS: Required order columns exist.");

      const emailColumn = columnMap.get("email");

      if (emailColumn.data_type !== "text") {
        throw new Error(
          "Unexpected email column data type."
        );
      }

      if (emailColumn.is_nullable !== "NO") {
        throw new Error(
          "Email column is already nullable or has an unexpected state."
        );
      }

      const before = await getFinancialCounts(tx);

      console.log("\nFinancial baseline:");
      console.table([before]);

      assertCounts(
        before,
        EXPECTED_BASELINE,
        "Pre-migration verification failed"
      );

      console.log("PASS: Financial baseline matches.");

      await tx`
        ALTER TABLE public.orders
        ALTER COLUMN email DROP NOT NULL
      `;

      const [updatedColumn] = await tx`
        SELECT is_nullable
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'orders'
          AND column_name = 'email'
      `;

      if (updatedColumn?.is_nullable !== "YES") {
        throw new Error(
          "Email nullability verification failed."
        );
      }

      console.log("PASS: Email is now optional.");

      const after = await getFinancialCounts(tx);

      console.log("\nPost-migration financial counts:");
      console.table([after]);

      assertCounts(
        after,
        before,
        "Post-migration verification failed"
      );

      console.log("PASS: Financial counts unchanged.");
      console.log("PASS: Transaction validation completed.");
    });

    console.log("\n====================================");
    console.log("MIGRATION 012 COMPLETED SUCCESSFULLY");
    console.log("Development database updated.");
    console.log("Transaction committed.");
    console.log("====================================");
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error("\nMIGRATION FAILED");
  console.error(error.message);
  console.error("Do not retry until the database state is verified.");
  process.exitCode = 1;
});