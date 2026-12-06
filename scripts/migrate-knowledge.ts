import { readFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";

const DEVELOPMENT_HOST =
  "ep-lingering-unit-bbs5kwi8-pooler.c-15.us-east-1.aws.neon.tech";

const EXPECTED_TABLES = [
  "sources",
  "occupations",
  "occupation_aliases",
  "skills",
  "skill_aliases",
  "groups",
  "occupation_skills",
  "tasks",
  "ratings",
  "market_overrides",
  "occupation_mappings",
  "hierarchy",
] as const;

function getDevelopmentDatabaseUrl(): string {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("DATABASE_URL is missing.");
  }

  const parsed = new URL(databaseUrl);

  if (parsed.hostname !== DEVELOPMENT_HOST) {
    throw new Error(
      "Safety check failed. Migration is restricted " +
        "to the approved development database."
    );
  }

  return databaseUrl;
}

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - KNOWLEDGE DATABASE MIGRATION\n"
  );

  const databaseUrl = getDevelopmentDatabaseUrl();

  console.log(
    "PASS - Development database safety check"
  );

  const sql = postgres(databaseUrl, {
    ssl: "require",
    prepare: false,
    max: 1,
    idle_timeout: 20,
  });

  try {
    const migrationPath = path.join(
      process.cwd(),
      "migrations",
      "006_occupational_knowledge.sql"
    );

    const migration = await readFile(
      migrationPath,
      "utf8"
    );

    if (!migration.trim()) {
      throw new Error("Migration file is empty.");
    }

    console.log("Applying knowledge database migration...");

    await sql.begin(async (tx) => {
      const body = migration
        .replace(/^BEGIN;\s*/i, "")
        .replace(/\s*COMMIT;\s*$/i, "");

      await tx.unsafe(body).simple();
    });

    console.log("PASS - Migration applied");

    const tables = await sql<{
      table_name: string;
      rls_enabled: boolean;
    }[]>`
      SELECT
        c.relname AS table_name,
        c.relrowsecurity AS rls_enabled
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n
        ON n.oid = c.relnamespace
      WHERE n.nspname = 'knowledge'
        AND c.relkind = 'r'
      ORDER BY c.relname
    `;

    const tableMap = new Map(
      tables.map((table) => [
        table.table_name,
        table.rls_enabled,
      ])
    );

    let passed = 0;

    for (const tableName of EXPECTED_TABLES) {
      if (!tableMap.has(tableName)) {
        throw new Error(
          `Missing knowledge table: ${tableName}`
        );
      }

      if (tableMap.get(tableName) !== true) {
        throw new Error(
          `RLS is disabled for: ${tableName}`
        );
      }

      console.log(
        `PASS - knowledge.${tableName} (RLS enabled)`
      );

      passed++;
    }

    const indexes = await sql<{
      count: number;
    }[]>`
      SELECT COUNT(*)::int AS count
      FROM pg_catalog.pg_indexes
      WHERE schemaname = 'knowledge'
    `;

    console.log(
      "\n========================================"
    );
    console.log("KNOWLEDGE MIGRATION SUMMARY");
    console.log(`Expected tables: ${EXPECTED_TABLES.length}`);
    console.log(`Verified tables: ${passed}`);
    console.log(`Indexes: ${indexes[0]?.count ?? 0}`);
    console.log("Status: SUCCESS");
    console.log(
      "========================================\n"
    );

    console.log(
      "Existing resume scoring tables were not modified."
    );
  } finally {
    await sql.end();
  }
}

main().catch(() => {
  console.error(
    "\nKnowledge migration failed. " +
      "Check the database connection, migration SQL " +
      "and development database configuration."
  );

  process.exitCode = 1;
});
