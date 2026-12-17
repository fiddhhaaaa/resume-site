import "server-only";

import { db, knowledgeDb } from "@/lib/db";

import {
  SCORING_ENGINE_VERSION,
  OCCUPATIONAL_ENGINE_VERSION,
  OCCUPATIONAL_KNOWLEDGE_VERSION,
} from "@/config/scoring-versions";

import { RETENTION } from "@/config/retention";

type DatabaseState = {
  reports: boolean;
  leads: boolean;
  orders: boolean;
  rateEvents: boolean;
  scoringCache: boolean;
  scoringCacheReports: boolean;
};

const KNOWLEDGE_TABLES = [
  "sources",
  "occupations",
  "occupation_aliases",
  "skills",
  "skill_aliases",
  "groups",
  "occupation_skills",
  "tasks",
  "ratings",
  "hierarchy",
  "market_overrides",
  "occupation_mappings",
] as const;

type KnowledgeDatabaseState = {
  status: "connected" | "unavailable";
  queryDurationMs: number | null;
  availableTables: number;
  expectedTables: number;
  readable: boolean;
  readOnly: boolean;
};

export type AdminSystemStatus = {
  knowledgeDatabase: KnowledgeDatabaseState;

  database: {
    status: "connected" | "unavailable";
    queryDurationMs: number | null;
    tables: DatabaseState | null;
  };

  engines: {
    scoring: string;
    occupational: string;
    knowledge: string;
  };

  configuration: {
    adminCredentials: boolean;
    siteUrl: boolean;
    databaseUrl: boolean;
    knowledgeDatabaseUrl: boolean;
    cronSecret: boolean;
    rateSalt: boolean;
    turnstileSecret: boolean;
  };

  retention: {
    unclaimedReportDays: number;
    emailedReportDays: number;
    whatsappReportDays: number;
    unpaidOrderDays: number;
    filesAfterDeliveryDays: number;
    scoringCacheHours: number;
  };

  checkedAt: string;
};

async function getKnowledgeDatabaseStatus():
  Promise<KnowledgeDatabaseState> {
  const startedAt = performance.now();

  try {
    const sql = knowledgeDb();

    const rows = await sql<{
      available: number;
      readable: number;
      readOnly: boolean;
    }[]>`
      SELECT
        count(*)::int AS available,

        count(*) FILTER (
          WHERE has_table_privilege(
            current_user,
            c.oid,
            'SELECT'
          )
          AND has_schema_privilege(
            current_user,
            n.oid,
            'USAGE'
          )
        )::int AS readable,

        (
          current_setting(
            'default_transaction_read_only'
          ) = 'on'
        ) AS "readOnly"

      FROM pg_catalog.pg_class c

      JOIN pg_catalog.pg_namespace n
        ON n.oid = c.relnamespace

      WHERE n.nspname = 'knowledge'
        AND c.relkind IN ('r', 'p')
        AND c.relname::text = ANY(
          ${[...KNOWLEDGE_TABLES]}::text[]
        )
    `;

    if (!rows[0]) {
      throw new Error("Knowledge status unavailable.");
    }

    const row = rows[0];

    return {
      status: "connected",
      queryDurationMs: Math.round(
        performance.now() - startedAt
      ),
      availableTables: row.available,
      expectedTables: KNOWLEDGE_TABLES.length,
      readable:
        row.readable === KNOWLEDGE_TABLES.length,
      readOnly: row.readOnly,
    };
  } catch {
    console.error(
      "Admin knowledge database health check failed."
    );

    return {
      status: "unavailable",
      queryDurationMs: null,
      availableTables: 0,
      expectedTables: KNOWLEDGE_TABLES.length,
      readable: false,
      readOnly: false,
    };
  }
}

export async function getAdminSystemStatus():
  Promise<AdminSystemStatus> {

  let database:
    AdminSystemStatus["database"] = {
      status: "unavailable",
      queryDurationMs: null,
      tables: null,
    };

  const startedAt = performance.now();

  try {
    const sql = db();

    const rows = await sql<DatabaseState[]>`
      select
        (
          to_regclass('public.reports')
          is not null
        ) as "reports",

        (
          to_regclass('public.leads')
          is not null
        ) as "leads",

        (
          to_regclass('public.orders')
          is not null
        ) as "orders",

        (
          to_regclass('public.rate_events')
          is not null
        ) as "rateEvents",

        (
          to_regclass('public.scoring_cache')
          is not null
        ) as "scoringCache",

        (
          to_regclass(
            'public.scoring_cache_reports'
          )
          is not null
        ) as "scoringCacheReports"
    `;

    if (!rows[0]) {
      throw new Error(
        "Database status unavailable."
      );
    }

    database = {
      status: "connected",

      queryDurationMs:
        Math.round(
          performance.now() - startedAt
        ),

      tables: rows[0],
    };
  } catch {
    console.error(
      "Admin database health check failed."
    );
  }

  return {
    database,

    knowledgeDatabase:
      await getKnowledgeDatabaseStatus(),

    engines: {
      scoring: SCORING_ENGINE_VERSION,

      occupational:
        OCCUPATIONAL_ENGINE_VERSION,

      knowledge:
        OCCUPATIONAL_KNOWLEDGE_VERSION,
    },

    configuration: {
      adminCredentials: Boolean(
        process.env.ADMIN_USER &&
        process.env.ADMIN_PASSWORD
      ),

      siteUrl: Boolean(
        process.env.SITE_URL
      ),

      databaseUrl: Boolean(
        process.env.DATABASE_URL
      ),

      knowledgeDatabaseUrl: Boolean(
        process.env.KNOWLEDGE_DATABASE_URL
      ),

      cronSecret: Boolean(
        process.env.CRON_SECRET
      ),

      rateSalt: Boolean(
        process.env.RATE_SALT
      ),

      turnstileSecret: Boolean(
        process.env.TURNSTILE_SECRET_KEY
      ),
    },

    retention: {
      unclaimedReportDays:
        RETENTION.unclaimedReportDays,

      emailedReportDays:
        RETENTION.emailedReportDays,

      whatsappReportDays:
        RETENTION.whatsappReportDays,

      unpaidOrderDays:
        RETENTION.unpaidOrderDays,

      filesAfterDeliveryDays:
        RETENTION.filesAfterDeliveryDays,

      scoringCacheHours:
        RETENTION.scoringCacheHours,
    },

    checkedAt: new Date().toISOString(),
  };
}