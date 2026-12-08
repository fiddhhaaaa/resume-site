import "server-only";

import { db } from "@/lib/db";

import {
  percentage,
} from "./metrics";

import type {
  AdminAnalytics,
} from "./types";

type AnalyticsRow = {
  active: number;
  expired: number;
  emailed: number;
  last_24_hours: number;
  last_7_days: number;

  scored: number;
  average_score: number | null;

  strong: number;
  fair: number;
  poor: number;

  average_coverage: number | null;

  complete: number;
  provisional: number;
  legacy: number;

  structure_passed: number;
  structure_failed: number;

  fresher: number;
  experienced: number;

  india: number;
  uae: number;

  occupational_completed: number;
  occupational_uncertain: number;

  integrity_complete: number;
  integrity_partial: number;
};

export async function getAdminAnalytics():
  Promise<AdminAnalytics> {
  const sql = db();

  const rows = await sql<AnalyticsRow[]>`
    with normalized as (
      select
        created_at,
        expires_at,
        emailed_at,

        expires_at > now() as active,

        case
          when jsonb_typeof(
            result -> 'total'
          ) = 'number'
          then
            case
              when
                (result ->> 'total')::numeric
                between 0 and 100
              then
                (result ->> 'total')::numeric
              else null
            end
          else null
        end as score,

        case
          when jsonb_typeof(
            result #> '{qualityPreview,coverage}'
          ) = 'number'
          then
            case
              when
                (
                  result #>>
                  '{qualityPreview,coverage}'
                )::numeric between 0 and 100
              then
                (
                  result #>>
                  '{qualityPreview,coverage}'
                )::numeric
              else null
            end
          else null
        end as coverage,

        result #>>
          '{qualityPreview,status}'
          as quality_status,

        result #>>
          '{qualityPreview,structureStatus}'
          as structure_status,

        meta ->> 'level'
          as career_level,

        meta ->> 'applyingTo'
          as market,

        result #>>
          '{occupational,status}'
          as occupational_status,

        result #>>
          '{occupational,relevance,status}'
          as relevance_status,

        result #>>
          '{integrity,coverage,status}'
          as integrity_status

      from public.reports
    )

    select
      count(*) filter (
        where active
      )::int as active,

      count(*) filter (
        where not active
      )::int as expired,

      count(*) filter (
        where active
        and emailed_at is not null
      )::int as emailed,

      count(*) filter (
        where active
        and created_at >
          now() - interval '24 hours'
      )::int as last_24_hours,

      count(*) filter (
        where active
        and created_at >
          now() - interval '7 days'
      )::int as last_7_days,

      count(score) filter (
        where active
      )::int as scored,

      round(
        avg(score) filter (
          where active
        ),
        1
      )::float8 as average_score,

      count(*) filter (
        where active
        and score >= 80
      )::int as strong,

      count(*) filter (
        where active
        and score >= 60
        and score < 80
      )::int as fair,

      count(*) filter (
        where active
        and score < 60
      )::int as poor,

      round(
        avg(coverage) filter (
          where active
        ),
        1
      )::float8 as average_coverage,

      count(*) filter (
        where active
        and score is not null
        and quality_status = 'scored'
      )::int as complete,

      count(*) filter (
        where active
        and score is not null
        and quality_status = 'provisional'
      )::int as provisional,

      count(*) filter (
        where active
        and score is not null
        and quality_status is null
      )::int as legacy,

      count(*) filter (
        where active
        and structure_status = 'pass'
      )::int as structure_passed,

      count(*) filter (
        where active
        and structure_status = 'fail'
      )::int as structure_failed,

      count(*) filter (
        where active
        and career_level = 'fresher'
      )::int as fresher,

      count(*) filter (
        where active
        and career_level = 'experienced'
      )::int as experienced,

      count(*) filter (
        where active
        and market = 'IN'
      )::int as india,

      count(*) filter (
        where active
        and market = 'AE'
      )::int as uae,

      count(*) filter (
        where active
        and occupational_status = 'completed'
      )::int as occupational_completed,

      count(*) filter (
        where active
        and occupational_status = 'completed'
        and relevance_status = 'role-uncertain'
      )::int as occupational_uncertain,

      count(*) filter (
        where active
        and integrity_status = 'complete'
      )::int as integrity_complete,

      count(*) filter (
        where active
        and integrity_status = 'partial'
      )::int as integrity_partial

    from normalized
  `;

  const row = rows[0];

  if (!row) {
    throw new Error(
      "Admin analytics unavailable."
    );
  }

  return {
    reports: {
      active: row.active,
      expired: row.expired,
      emailed: row.emailed,

      unemailed:
        row.active - row.emailed,

      emailConversionRate:
        percentage(
          row.emailed,
          row.active
        ),

      last24Hours:
        row.last_24_hours,

      last7Days:
        row.last_7_days,
    },

    quality: {
      averageScore:
        row.average_score,

      scored:
        row.scored,

      unavailable:
        row.active - row.scored,

      strong:
        row.strong,

      fair:
        row.fair,

      poor:
        row.poor,

      averageCoverage:
        row.average_coverage,

      complete:
        row.complete,

      provisional:
        row.provisional,

      legacy:
        row.legacy,

      structurePassed:
        row.structure_passed,

      structureFailed:
        row.structure_failed,

      structureUnavailable:
        row.active -
        row.structure_passed -
        row.structure_failed,
    },

    career: {
      fresher:
        row.fresher,

      experienced:
        row.experienced,

      unknown:
        row.active -
        row.fresher -
        row.experienced,
    },

    market: {
      india:
        row.india,

      uae:
        row.uae,

      unknown:
        row.active -
        row.india -
        row.uae,
    },

    occupational: {
      completed:
        row.occupational_completed,

      unavailable:
        row.active -
        row.occupational_completed,

      uncertain:
        row.occupational_uncertain,
    },

    integrity: {
      complete:
        row.integrity_complete,

      partial:
        row.integrity_partial,

      unavailable:
        row.active -
        row.integrity_complete -
        row.integrity_partial,
    },

    generatedAt:
      new Date().toISOString(),
  };
}