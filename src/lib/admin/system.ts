import "server-only";

import { db } from "@/lib/db";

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

export type AdminSystemStatus = {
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
    cronSecret: boolean;
    rateSalt: boolean;
    turnstileSecret: boolean;
  };

  retention: {
    unclaimedReportDays: number;
    emailedReportDays: number;
    filesAfterDeliveryDays: number;
    scoringCacheHours: number;
  };

  checkedAt: string;
};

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

      filesAfterDeliveryDays:
        RETENTION.filesAfterDeliveryDays,

      scoringCacheHours:
        RETENTION.scoringCacheHours,
    },

    checkedAt: new Date().toISOString(),
  };
}