
import postgres from "postgres";

import { readFile } from "node:fs/promises";

// --------------------------------------------------
// DEVELOPMENT DATABASE IDENTITY
// --------------------------------------------------

const EXPECTED_BRANCH =
  "br-red-thunder-bbq8dtfo";

const EXPECTED_DATABASE =
  "neondb";

const EXPECTED_HOST =
  "ep-lingering-unit-bbs5kwi8-pooler.c-15.us-east-1.aws.neon.tech";

// --------------------------------------------------
// REQUIRED PROTECTION FLAGS
// --------------------------------------------------

const PROTECTION_FLAGS = [
  "PRIVACY_DELETION_ENABLED",
  "PREPAID_ENABLED",
  "PREPAID_IN_ENABLED",
  "PREPAID_AE_ENABLED",
  "PAY_AFTER_ENABLED",
  "PAY_AFTER_IN_ENABLED",
  "PAY_AFTER_AE_ENABLED",
];

// --------------------------------------------------
// REQUIRED TABLES
// --------------------------------------------------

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

// --------------------------------------------------
// EXPECTED MIGRATION COLUMNS
// --------------------------------------------------

const EXPECTED_COLUMNS = {
  checkout_creation_status: {
    data_type: "text",
    is_nullable: "NO",
  },

  checkout_attempt_id: {
    data_type: "uuid",
    is_nullable: "YES",
  },

  checkout_started_at: {
    data_type: "timestamp with time zone",
    is_nullable: "YES",
  },

  checkout_completed_at: {
    data_type: "timestamp with time zone",
    is_nullable: "YES",
  },
};

const EXPECTED_CONSTRAINTS = [
  "service_requests_checkout_creation_status_check",
  "service_requests_checkout_tracking_check",
];

const EXPECTED_INDEXES = [
  "service_requests_checkout_attempt_idx",
  "service_requests_checkout_review_idx",
];

// --------------------------------------------------
// FINANCIAL BASELINE
// --------------------------------------------------

async function getFinancialCounts(tx) {
  const [row] = await tx`
    SELECT
      COUNT(*) AS total_orders,

      COUNT(email) AS orders_with_email,

      COUNT(provider_order_id)
        AS provider_order_references,

      COUNT(provider_ref)
        AS payment_references,

      COUNT(paid_at)
        AS recorded_payments,

      COUNT(*) FILTER (
        WHERE country = 'IN'
      ) AS india_orders,

      COUNT(*) FILTER (
        WHERE country = 'AE'
      ) AS uae_orders,

      COALESCE(
        SUM(amount) FILTER (
          WHERE currency = 'INR'
          AND paid_at IS NOT NULL
        ),
        0
      ) AS paid_inr_minor,

      COALESCE(
        SUM(amount) FILTER (
          WHERE currency = 'AED'
          AND paid_at IS NOT NULL
        ),
        0
      ) AS paid_aed_minor

    FROM public.orders
  `;

  return Object.fromEntries(
    Object.entries(row).map(
      ([key, value]) => [
        key,
        String(value),
      ]
    )
  );
}

// --------------------------------------------------
// SERVICE REQUEST BASELINE
// --------------------------------------------------

async function getServiceRequestCounts(tx) {
  const [row] = await tx`
    SELECT
      COUNT(*) AS total_requests,

      COUNT(order_id)
        AS linked_orders,

      COUNT(*) FILTER (
        WHERE status = 'awaiting_payment'
      ) AS awaiting_payment,

      COUNT(*) FILTER (
        WHERE status = 'converted'
      ) AS converted,

      COUNT(*) FILTER (
        WHERE status = 'cancelled'
      ) AS cancelled

    FROM public.service_requests
  `;

  return Object.fromEntries(
    Object.entries(row).map(
      ([key, value]) => [
        key,
        String(value),
      ]
    )
  );
}

// --------------------------------------------------
// BASELINE COMPARISON
// --------------------------------------------------

function assertCounts(
  actual,
  expected,
  label
) {
  for (const key of Object.keys(expected)) {
    if (actual[key] !== expected[key]) {
      throw new Error(
        `${label}: ${key} changed.`
      );
    }
  }
}

// --------------------------------------------------
// READ MIGRATION FILE
// --------------------------------------------------

async function loadMigration() {
  const migrationUrl = new URL(
    "../migrations/013_pay_after_checkout_tracking.sql",
    import.meta.url
  );

  const source = (
    await readFile(
      migrationUrl,
      "utf8"
    )
  ).trim();

  // The migration file contains BEGIN and COMMIT.
  //
  // Remove the outer transaction statements because
  // postgres.js manages the transaction separately.

  const match =
    /^BEGIN\s*;([\s\S]+)COMMIT\s*;$/i.exec(
      source
    );

  if (!match) {
    throw new Error(
      "Unexpected migration transaction structure."
    );
  }

  const migration = match[1].trim();

  if (!migration) {
    throw new Error(
      "Migration SQL is empty."
    );
  }

  return migration;
}

// --------------------------------------------------
// MAIN MIGRATION
// --------------------------------------------------

async function main() {
  console.log(
    "Migration 013 - Development database"
  );

  console.log(
    "------------------------------------"
  );

  // ------------------------------------------------
  // 1. Verify database configuration.
  // ------------------------------------------------

  if (!process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is missing."
    );
  }

  const databaseUrl = new URL(
    process.env.DATABASE_URL
  );

  if (
    databaseUrl.protocol !== "postgres:" &&
    databaseUrl.protocol !== "postgresql:"
  ) {
    throw new Error(
      "Unexpected database protocol."
    );
  }

  if (
    databaseUrl.hostname !== EXPECTED_HOST
  ) {
    throw new Error(
      "Unexpected database hostname."
    );
  }

  if (
    databaseUrl.pathname !==
      `/${EXPECTED_DATABASE}`
  ) {
    throw new Error(
      "Unexpected database URL path."
    );
  }

  for (const flag of PROTECTION_FLAGS) {
    if (process.env[flag] !== "false") {
      throw new Error(
        `Protection flag ${flag} must be false.`
      );
    }
  }

  console.log(
    "PASS: Database hostname verified."
  );

  console.log(
    "PASS: All protection flags disabled."
  );

  const migration =
    await loadMigration();

  console.log(
    "PASS: Migration SQL loaded."
  );

  // ------------------------------------------------
  // 2. Connect to the development database.
  // ------------------------------------------------

  const sql = postgres(
    process.env.DATABASE_URL,
    {
      ssl: "require",
      prepare: false,
      max: 1,
      connect_timeout: 10,
    }
  );

  try {
    await sql.begin(async (tx) => {
      // --------------------------------------------
      // 3. Verify actual database identity.
      // --------------------------------------------

      const [identity] = await tx`
        SELECT
          current_database()
            AS database_name,

          current_setting(
            'neon.branch_id',
            true
          ) AS branch_id
      `;

      if (
        identity.database_name !==
          EXPECTED_DATABASE
      ) {
        throw new Error(
          "Unexpected database name."
        );
      }

      if (
        identity.branch_id !==
          EXPECTED_BRANCH
      ) {
        throw new Error(
          "Unexpected Neon branch. Migration blocked."
        );
      }

      console.log(
        "PASS: Development branch verified."
      );

      console.log(
        "Branch:",
        identity.branch_id
      );

      await tx`
        SET LOCAL lock_timeout = '5s'
      `;

      await tx`
        SET LOCAL statement_timeout = '30s'
      `;

      // --------------------------------------------
      // 4. Verify required tables.
      // --------------------------------------------

      const tables = await tx`
        SELECT table_name

        FROM information_schema.tables

        WHERE table_schema = 'public'

          AND table_type = 'BASE TABLE'
      `;

      const tableNames = new Set(
        tables.map(
          (row) => row.table_name
        )
      );

      for (
        const table of REQUIRED_TABLES
      ) {
        if (!tableNames.has(table)) {
          throw new Error(
            `Required table missing: ${table}`
          );
        }
      }

      console.log(
        "PASS: Required database tables exist."
      );

      // --------------------------------------------
      // 5. Lock affected tables.
      // --------------------------------------------

      await tx`
        LOCK TABLE public.orders
        IN SHARE ROW EXCLUSIVE MODE
      `;

      await tx`
        LOCK TABLE public.service_requests
        IN ACCESS EXCLUSIVE MODE
      `;

      console.log(
        "PASS: Migration table locks acquired."
      );

      // --------------------------------------------
      // 6. Verify migration 012 prerequisite.
      // --------------------------------------------

      const [emailColumn] = await tx`
        SELECT
          data_type,
          is_nullable

        FROM information_schema.columns

        WHERE table_schema = 'public'

          AND table_name = 'orders'

          AND column_name = 'email'
      `;

      if (
        emailColumn?.data_type !== "text" ||
        emailColumn?.is_nullable !== "YES"
      ) {
        throw new Error(
          "Migration 012 prerequisite is missing."
        );
      }

      console.log(
        "PASS: Migration 012 prerequisite verified."
      );

      // --------------------------------------------
      // 7. Verify existing service request schema.
      // --------------------------------------------

      const existingColumns = await tx`
        SELECT column_name

        FROM information_schema.columns

        WHERE table_schema = 'public'

          AND table_name = 'service_requests'
      `;

      const existingColumnNames = new Set(
        existingColumns.map(
          (row) => row.column_name
        )
      );

      const requiredServiceColumns = [
        "id",
        "order_id",
        "public_reference",
        "country",
        "currency",
        "amount",
        "payment_option",
        "status",
        "created_at",
        "updated_at",
      ];

      for (
        const column of requiredServiceColumns
      ) {
        if (
          !existingColumnNames.has(column)
        ) {
          throw new Error(
            `Required service request column missing: ${column}`
          );
        }
      }

      for (
        const column of Object.keys(
          EXPECTED_COLUMNS
        )
      ) {
        if (
          existingColumnNames.has(column)
        ) {
          throw new Error(
            `Migration column already exists: ${column}`
          );
        }
      }

      console.log(
        "PASS: Migration 013 columns do not already exist."
      );

      // --------------------------------------------
      // 8. Verify existing checkout objects.
      // --------------------------------------------

      const existingConstraints = await tx`
        SELECT conname

        FROM pg_constraint

        WHERE conrelid =
          'public.service_requests'::regclass
      `;

      for (
        const constraint of EXPECTED_CONSTRAINTS
      ) {
        if (
          existingConstraints.some(
            (row) =>
              row.conname === constraint
          )
        ) {
          throw new Error(
            `Migration constraint already exists: ${constraint}`
          );
        }
      }

      const existingIndexes = await tx`
        SELECT indexname

        FROM pg_indexes

        WHERE schemaname = 'public'
      `;

      for (
        const index of EXPECTED_INDEXES
      ) {
        if (
          existingIndexes.some(
            (row) =>
              row.indexname === index
          )
        ) {
          throw new Error(
            `Migration index already exists: ${index}`
          );
        }
      }

      console.log(
        "PASS: No conflicting migration objects."
      );

      // --------------------------------------------
      // 9. Capture existing financial state.
      // --------------------------------------------

      const financialBefore =
        await getFinancialCounts(tx);

      const requestsBefore =
        await getServiceRequestCounts(tx);

      console.log(
        "\nFinancial baseline:"
      );

      console.table([
        financialBefore,
      ]);

      console.log(
        "\nService request baseline:"
      );

      console.table([
        requestsBefore,
      ]);

      // --------------------------------------------
      // 10. Apply migration 013.
      // --------------------------------------------

      await tx.unsafe(migration);

      console.log(
        "PASS: Migration SQL executed."
      );

      // --------------------------------------------
      // 11. Verify new columns.
      // --------------------------------------------

      const updatedColumns = await tx`
        SELECT
          column_name,
          data_type,
          is_nullable,
          column_default

        FROM information_schema.columns

        WHERE table_schema = 'public'

          AND table_name = 'service_requests'
      `;

      const columnMap = new Map(
        updatedColumns.map(
          (row) => [
            row.column_name,
            row,
          ]
        )
      );

      for (
        const [
          name,
          expected,
        ] of Object.entries(
          EXPECTED_COLUMNS
        )
      ) {
        const actual =
          columnMap.get(name);

        if (
          !actual ||
          actual.data_type !==
            expected.data_type ||
          actual.is_nullable !==
            expected.is_nullable
        ) {
          throw new Error(
            `Column verification failed: ${name}`
          );
        }
      }

      const statusColumn =
        columnMap.get(
          "checkout_creation_status"
        );

      if (
        statusColumn.column_default !==
          "'not_started'::text"
      ) {
        throw new Error(
          "Unexpected checkout status default."
        );
      }

      console.log(
        "PASS: All four checkout columns verified."
      );

      // --------------------------------------------
      // 12. Verify database constraints.
      // --------------------------------------------

      const constraints = await tx`
        SELECT
          conname,
          contype,
          convalidated

        FROM pg_constraint

        WHERE conrelid =
          'public.service_requests'::regclass
      `;

      for (
        const name of EXPECTED_CONSTRAINTS
      ) {
        const constraint =
          constraints.find(
            (row) =>
              row.conname === name
          );

        if (
          !constraint ||
          constraint.contype !== "c" ||
          constraint.convalidated !== true
        ) {
          throw new Error(
            `Constraint verification failed: ${name}`
          );
        }
      }

      console.log(
        "PASS: Both checkout constraints verified."
      );

      // --------------------------------------------
      // 13. Verify new indexes.
      // --------------------------------------------

      const indexes = await tx`
        SELECT
          c.relname AS indexname,

          i.indisunique AS is_unique,

          i.indisvalid AS is_valid,

          i.indisready AS is_ready,

          (
            i.indpred IS NOT NULL
          ) AS is_partial

        FROM pg_index i

        JOIN pg_class c
          ON c.oid = i.indexrelid

        WHERE i.indrelid =
          'public.service_requests'::regclass
      `;

      for (
        const name of EXPECTED_INDEXES
      ) {
        const index =
          indexes.find(
            (row) =>
              row.indexname === name
          );

        if (
          !index ||
          index.is_valid !== true ||
          index.is_ready !== true ||
          index.is_partial !== true
        ) {
          throw new Error(
            `Index verification failed: ${name}`
          );
        }

        if (
          name ===
            "service_requests_checkout_attempt_idx" &&
          index.is_unique !== true
        ) {
          throw new Error(
            "Checkout attempt index is not unique."
          );
        }
      }

      console.log(
        "PASS: Both checkout indexes verified."
      );

      // --------------------------------------------
      // 14. Verify existing request initialization.
      // --------------------------------------------

      const [invalidTracking] = await tx`
        SELECT
          COUNT(*) AS invalid_count

        FROM public.service_requests

        WHERE checkout_creation_status
          IS DISTINCT FROM 'not_started'

          OR checkout_attempt_id IS NOT NULL

          OR checkout_started_at IS NOT NULL

          OR checkout_completed_at IS NOT NULL
      `;

      if (
        String(
          invalidTracking.invalid_count
        ) !== "0"
      ) {
        throw new Error(
          "Existing checkout tracking initialization failed."
        );
      }

      console.log(
        "PASS: Existing requests initialized safely."
      );

      // --------------------------------------------
      // 15. Verify financial data remains unchanged.
      // --------------------------------------------

      const financialAfter =
        await getFinancialCounts(tx);

      const requestsAfter =
        await getServiceRequestCounts(tx);

      console.log(
        "\nPost-migration financial counts:"
      );

      console.table([
        financialAfter,
      ]);

      console.log(
        "\nPost-migration service request counts:"
      );

      console.table([
        requestsAfter,
      ]);

      assertCounts(
        financialAfter,
        financialBefore,
        "Financial verification failed"
      );

      assertCounts(
        requestsAfter,
        requestsBefore,
        "Service request verification failed"
      );

      console.log(
        "PASS: Financial counts unchanged."
      );

      console.log(
        "PASS: Service request counts unchanged."
      );

      console.log(
        "PASS: Transaction validation completed."
      );
    });

    console.log(
      "\n===================================="
    );

    console.log(
      "MIGRATION 013 COMPLETED SUCCESSFULLY"
    );

    console.log(
      "Development database updated."
    );

    console.log(
      "Transaction committed."
    );

    console.log(
      "===================================="
    );

  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error(
    "\nMIGRATION FAILED"
  );

  console.error(
    error instanceof Error
      ? error.message
      : "Unexpected migration error."
  );

  console.error(
    "Do not retry until the database state is verified."
  );

  process.exitCode = 1;
});
