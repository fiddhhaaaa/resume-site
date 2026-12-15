import "server-only";

import { db } from "@/lib/db";
import { percentage } from "./metrics";
import type { AdminAnalytics } from "./types";
import { getServiceAnalytics } from "./service-analytics";

// --------------------------------------------------
// Database result types
// --------------------------------------------------

type AnalyticsRow = {
  // ATS report statistics

  active: number;
  expired: number;
  legacy_emailed: number;

  last_24_hours: number;
  last_7_days: number;

  // WhatsApp conversion statistics

  whatsapp_requests: number;
  redirect_attempts: number;

  awaiting_contact: number;
  confirmed_contacts: number;
  reports_sent: number;

  awaiting_report_delivery: number;
  closed_requests: number;

  unique_customers: number;
  paid_conversions: number;

  billing_india: number;
  billing_uae: number;
  billing_unknown: number;

  // Customer statistics

  customers_total: number;
  customers_with_phone: number;
  customers_whatsapp_confirmed: number;
  customers_marketing_consent: number;

  free_ats_customers: number;
  direct_prepaid_customers: number;
  direct_pay_after_customers: number;
  other_customers: number;

  // Recorded payment statistics

  paid_orders: number;

  india_paid_orders: number;
  india_amount_minor: string;

  uae_paid_orders: number;
  uae_amount_minor: string;

  // ATS quality statistics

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

  // Career profile

  fresher: number;
  experienced: number;

  // Target job market

  india: number;
  uae: number;

  // Occupational assessment

  occupational_completed: number;
  occupational_uncertain: number;

  // Integrity assessment

  integrity_complete: number;
  integrity_partial: number;
};

// --------------------------------------------------
// Safe monetary conversion
// --------------------------------------------------

function parseMinorAmount(
  value: string
): number {
  const amount = Number(value);

  if (
    !Number.isSafeInteger(amount) ||
    amount < 0
  ) {
    throw new Error(
      "Invalid analytics payment total."
    );
  }

  return amount;
}

// --------------------------------------------------
// Retrieve admin analytics
// --------------------------------------------------

export async function getAdminAnalytics():
  Promise<AdminAnalytics> {
  const sql = db();

  const rows = await sql<AnalyticsRow[]>`
    WITH

    -- Normalize existing ATS report data.
    -- Preserve scoring and assessment logic.

    normalized AS (
      SELECT
        id,
        created_at,
        expires_at,
        emailed_at,

        expires_at > now() AS active,

        CASE
          WHEN jsonb_typeof(
            result -> 'total'
          ) = 'number'
          THEN
            CASE
              WHEN
                (result ->> 'total')::numeric
                BETWEEN 0 AND 100
              THEN
                (result ->> 'total')::numeric
              ELSE NULL
            END
          ELSE NULL
        END AS score,

        CASE
          WHEN jsonb_typeof(
            result #> '{qualityPreview,coverage}'
          ) = 'number'
          THEN
            CASE
              WHEN
                (
                  result #>>
                  '{qualityPreview,coverage}'
                )::numeric BETWEEN 0 AND 100
              THEN
                (
                  result #>>
                  '{qualityPreview,coverage}'
                )::numeric
              ELSE NULL
            END
          ELSE NULL
        END AS coverage,

        result #>>
          '{qualityPreview,status}'
          AS quality_status,

        result #>>
          '{qualityPreview,structureStatus}'
          AS structure_status,

        meta ->> 'level'
          AS career_level,

        meta ->> 'applyingTo'
          AS market,

        result #>>
          '{occupational,status}'
          AS occupational_status,

        result #>>
          '{occupational,relevance,status}'
          AS relevance_status,

        result #>>
          '{integrity,coverage,status}'
          AS integrity_status

      FROM public.reports
    ),

    -- Financial payment records.
    --
    -- Payment confirmation is independent
    -- of customer service workflow status.
    --
    -- Preserve recorded payments even when
    -- personal information has been deleted.
    --
    -- These are gross recorded payments,
    -- not net revenue or bank settlements.

    paid_orders_data AS (
      SELECT
        id,
        report_id,
        report_request_id,
        country,
        currency,
        amount,
        status,

        (
          lower(coalesce(email, ''))
          LIKE '%@deleted.invalid'
        ) AS privacy_deleted

      FROM public.orders

      WHERE paid_at IS NOT NULL

        AND amount > 0

        AND (
          (
            country = 'IN'
            AND currency = 'INR'
          )
          OR
          (
            country = 'AE'
            AND currency = 'AED'
          )
        )
    ),

    -- Active paid customer conversions.
    --
    -- Financial records belonging to
    -- privacy-deleted customers must not
    -- contribute to the active funnel.

    active_paid_orders AS (
      SELECT
        id,
        report_id,
        report_request_id

      FROM paid_orders_data

      WHERE NOT privacy_deleted

        AND status IN (
          'paid',
          'submitted',
          'in_progress',
          'delivered'
        )
    ),

    -- WhatsApp report requests.
    --
    -- Restrict the funnel to active,
    -- unexpired ATS reports.
    --
    -- Count each request only once.

    active_requests AS (
      SELECT
        rr.id,
        rr.report_id,
        rr.lead_id,
        rr.billing_country,
        rr.status,
        rr.redirect_count,
        rr.contacted_at,
        rr.report_sent_at,

        EXISTS (
          SELECT 1

          FROM active_paid_orders AS po

          WHERE
            po.report_request_id = rr.id

            OR (
              po.report_request_id IS NULL
              AND po.report_id = rr.report_id
            )
        ) AS has_paid_order

      FROM public.report_requests AS rr

      INNER JOIN normalized AS r
        ON r.id = rr.report_id

      WHERE r.active
    ),

    -- ATS report and assessment metrics.

    report_stats AS (
      SELECT
        count(*) FILTER (
          WHERE active
        )::int AS active,

        count(*) FILTER (
          WHERE NOT active
        )::int AS expired,

        count(*) FILTER (
          WHERE active
          AND emailed_at IS NOT NULL
        )::int AS legacy_emailed,

        count(*) FILTER (
          WHERE active
          AND created_at >
            now() - interval '24 hours'
        )::int AS last_24_hours,

        count(*) FILTER (
          WHERE active
          AND created_at >
            now() - interval '7 days'
        )::int AS last_7_days,

        count(score) FILTER (
          WHERE active
        )::int AS scored,

        round(
          avg(score) FILTER (
            WHERE active
          ),
          1
        )::float8 AS average_score,

        count(*) FILTER (
          WHERE active
          AND score >= 80
        )::int AS strong,

        count(*) FILTER (
          WHERE active
          AND score >= 60
          AND score < 80
        )::int AS fair,

        count(*) FILTER (
          WHERE active
          AND score < 60
        )::int AS poor,

        round(
          avg(coverage) FILTER (
            WHERE active
          ),
          1
        )::float8 AS average_coverage,

        count(*) FILTER (
          WHERE active
          AND score IS NOT NULL
          AND quality_status = 'scored'
        )::int AS complete,

        count(*) FILTER (
          WHERE active
          AND score IS NOT NULL
          AND quality_status = 'provisional'
        )::int AS provisional,

        count(*) FILTER (
          WHERE active
          AND score IS NOT NULL
          AND quality_status IS NULL
        )::int AS legacy,

        count(*) FILTER (
          WHERE active
          AND structure_status = 'pass'
        )::int AS structure_passed,

        count(*) FILTER (
          WHERE active
          AND structure_status = 'fail'
        )::int AS structure_failed,

        count(*) FILTER (
          WHERE active
          AND career_level = 'fresher'
        )::int AS fresher,

        count(*) FILTER (
          WHERE active
          AND career_level = 'experienced'
        )::int AS experienced,

        count(*) FILTER (
          WHERE active
          AND market = 'IN'
        )::int AS india,

        count(*) FILTER (
          WHERE active
          AND market = 'AE'
        )::int AS uae,

        count(*) FILTER (
          WHERE active
          AND occupational_status = 'completed'
        )::int AS occupational_completed,

        count(*) FILTER (
          WHERE active
          AND occupational_status = 'completed'
          AND relevance_status = 'role-uncertain'
        )::int AS occupational_uncertain,

        count(*) FILTER (
          WHERE active
          AND integrity_status = 'complete'
        )::int AS integrity_complete,

        count(*) FILTER (
          WHERE active
          AND integrity_status = 'partial'
        )::int AS integrity_partial

      FROM normalized
    ),

    -- WhatsApp conversion funnel.
    --
    -- Contact and delivery timestamps
    -- represent manual confirmations.

    whatsapp_stats AS (
      SELECT
        count(*)::int
          AS whatsapp_requests,

        coalesce(
          sum(redirect_count),
          0
        )::float8 AS redirect_attempts,

        count(*) FILTER (
          WHERE status = 'requested'
        )::int AS awaiting_contact,

        count(*) FILTER (
          WHERE contacted_at IS NOT NULL
        )::int AS confirmed_contacts,

        count(*) FILTER (
          WHERE contacted_at IS NOT NULL
          AND report_sent_at IS NOT NULL
        )::int AS reports_sent,

        count(*) FILTER (
          WHERE status = 'contacted'
          AND contacted_at IS NOT NULL
          AND report_sent_at IS NULL
        )::int AS awaiting_report_delivery,

        count(*) FILTER (
          WHERE status = 'closed'
        )::int AS closed_requests,

        count(DISTINCT lead_id)::int
          AS unique_customers,

        count(*) FILTER (
          WHERE has_paid_order
        )::int AS paid_conversions,

        count(*) FILTER (
          WHERE billing_country = 'IN'
        )::int AS billing_india,

        count(*) FILTER (
          WHERE billing_country = 'AE'
        )::int AS billing_uae,

        count(*) FILTER (
          WHERE billing_country IS NULL

          OR billing_country NOT IN (
            'IN',
            'AE'
          )
        )::int AS billing_unknown

      FROM active_requests
    ),

    -- Customer records.
    --
    -- Count retained customer records.
    -- Privacy-deleted leads are removed
    -- by the privacy deletion transaction.

    customer_stats AS (
      SELECT
        count(*)::int
          AS customers_total,

        count(*) FILTER (
          WHERE phone_number IS NOT NULL
        )::int AS customers_with_phone,

        count(*) FILTER (
          WHERE phone_number IS NOT NULL
          AND whatsapp_confirmed_at IS NOT NULL
        )::int AS customers_whatsapp_confirmed,

        count(*) FILTER (
          WHERE whatsapp_marketing_consent
            IS TRUE
        )::int AS customers_marketing_consent,

        count(*) FILTER (
          WHERE source = 'free_ats'
        )::int AS free_ats_customers,

        count(*) FILTER (
          WHERE source = 'direct_prepaid'
        )::int AS direct_prepaid_customers,

        count(*) FILTER (
          WHERE source = 'direct_pay_after'
        )::int AS direct_pay_after_customers,

        count(*) FILTER (
          WHERE source IS NULL

          OR source NOT IN (
            'free_ats',
            'direct_prepaid',
            'direct_pay_after'
          )
        )::int AS other_customers

      FROM public.leads
    ),

    -- Financial payment totals.
    --
    -- Include retained financial records
    -- independently of service status.
    --
    -- Keep INR and AED separate.
    -- Store amounts in minor units.

    payment_stats AS (
      SELECT
        count(*)::int
          AS paid_orders,

        count(*) FILTER (
          WHERE country = 'IN'
          AND currency = 'INR'
        )::int AS india_paid_orders,

        coalesce(
          sum(amount) FILTER (
            WHERE country = 'IN'
            AND currency = 'INR'
          ),
          0
        )::text AS india_amount_minor,

        count(*) FILTER (
          WHERE country = 'AE'
          AND currency = 'AED'
        )::int AS uae_paid_orders,

        coalesce(
          sum(amount) FILTER (
            WHERE country = 'AE'
            AND currency = 'AED'
          ),
          0
        )::text AS uae_amount_minor

      FROM paid_orders_data
    )

    -- Combine aggregate statistics without
    -- multiplying customer or order records.

    SELECT
      rs.*,
      ws.*,
      cs.*,
      ps.*

    FROM report_stats AS rs

    CROSS JOIN whatsapp_stats AS ws

    CROSS JOIN customer_stats AS cs

    CROSS JOIN payment_stats AS ps
  `;

  const row = rows[0];

  if (!row) {
    throw new Error(
      "Admin analytics unavailable."
    );
  }

  // ------------------------------------------------
  // Build the analytics response
  // ------------------------------------------------

  const service = await getServiceAnalytics();

  return {
    service,

    reports: {
      active: row.active,

      expired: row.expired,

      withoutWhatsAppRequest:
        row.active -
        row.whatsapp_requests,

      legacyEmailed:
        row.legacy_emailed,

      last24Hours:
        row.last_24_hours,

      last7Days:
        row.last_7_days,
    },

    whatsapp: {
      requests:
        row.whatsapp_requests,

      redirectAttempts:
        row.redirect_attempts,

      awaitingContact:
        row.awaiting_contact,

      confirmedContacts:
        row.confirmed_contacts,

      reportsSent:
        row.reports_sent,

      awaitingReportDelivery:
        row.awaiting_report_delivery,

      closedRequests:
        row.closed_requests,

      uniqueCustomers:
        row.unique_customers,

      paidConversions:
        row.paid_conversions,

      requestRate:
        percentage(
          row.whatsapp_requests,
          row.active
        ),

      contactRate:
        percentage(
          row.confirmed_contacts,
          row.whatsapp_requests
        ),

      deliveryRate:
        percentage(
          row.reports_sent,
          row.confirmed_contacts
        ),

      paidConversionRate:
        percentage(
          row.paid_conversions,
          row.whatsapp_requests
        ),

      billingIndia:
        row.billing_india,

      billingUae:
        row.billing_uae,

      billingUnknown:
        row.billing_unknown,
    },

    customers: {
      total:
        row.customers_total,

      withWhatsAppNumber:
        row.customers_with_phone,

      whatsappConfirmed:
        row.customers_whatsapp_confirmed,

      whatsappMarketingConsent:
        row.customers_marketing_consent,

      freeAtsCustomers:
        row.free_ats_customers,

      directPrepaidCustomers:
        row.direct_prepaid_customers,

      directPayAfterCustomers:
        row.direct_pay_after_customers,

      otherCustomers:
        row.other_customers,
    },

    payments: {
      paidOrders:
        row.paid_orders,

      india: {
        paidOrders:
          row.india_paid_orders,

        amountMinor:
          parseMinorAmount(
            row.india_amount_minor
          ),
      },

      uae: {
        paidOrders:
          row.uae_paid_orders,

        amountMinor:
          parseMinorAmount(
            row.uae_amount_minor
          ),
      },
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