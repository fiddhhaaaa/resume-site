import "server-only";

import { db } from "@/lib/db";
import { percentage } from "./metrics";

export type MarketPaymentAnalytics = {
  paidOrders: number;
  recordedAmountMinor: number;

  prepaidOrders: number;
  prepaidAmountMinor: number;

  payAfterOrders: number;
  payAfterAmountMinor: number;

  pendingOrders: number;
  pendingAmountMinor: number;

  liveOrders: number;
  liveAmountMinor: number;

  sandboxOrders: number;
  sandboxAmountMinor: number;

  developmentOrders: number;
  developmentAmountMinor: number;

  unclassifiedOrders: number;
  unclassifiedAmountMinor: number;
};

export type ServiceAnalytics = {
  payments: {
    india: MarketPaymentAnalytics;
    uae: MarketPaymentAnalytics;

    recordedPaidOrders: number;
    gatewayAssociatedOrders: number;
    developmentOrders: number;
    liveOrders: number;
    sandboxOrders: number;
    unclassifiedOrders: number;
  };

  requests: {
    total: number;
    requested: number;
    contacted: number;
    inProgress: number;
    resumeReady: number;
    awaitingPayment: number;
    converted: number;
    cancelled: number;

    confirmedContacts: number;
    paidConversions: number;

    contactRate: number | null;
    paidConversionRate: number | null;
  };

  delivery: {
    paidWhatsAppOrders: number;
    completed: number;
    awaitingDelivery: number;
    requiresReview: number;
  };

  review: {
    checkoutCreating: number;
    stalledCheckout: number;
    checkoutReviewRequired: number;
    paymentConversionMismatch: number;
    convertedWithoutPayment: number;
  };

  generatedAt: string;
};

type MarketRow = {
  country: string;

  paid_orders: number;
  recorded_amount: string;

  prepaid_orders: number;
  prepaid_amount: string;

  pay_after_orders: number;
  pay_after_amount: string;

  pending_orders: number;
  pending_amount: string;

  live_orders: number;
  live_amount: string;

  sandbox_orders: number;
  sandbox_amount: string;

  development_orders: number;
  development_amount: string;

  unclassified_orders: number;
  unclassified_amount: string;

  gateway_associated_orders: number;
};

type OperationsRow = {
  total: number;
  requested: number;
  contacted: number;
  in_progress: number;
  resume_ready: number;
  awaiting_payment: number;
  converted: number;
  cancelled: number;

  confirmed_contacts: number;
  paid_conversions: number;

  paid_whatsapp_orders: number;
  completed_delivery: number;
  awaiting_delivery: number;
  delivery_review: number;

  checkout_creating: number;
  stalled_checkout: number;
  checkout_review_required: number;
  payment_conversion_mismatch: number;
  converted_without_payment: number;
};

function safeNumber(value: unknown): number {
  if (
    typeof value !== "number" &&
    typeof value !== "string"
  ) {
    throw new Error("Invalid service analytics value.");
  }

  if (
    typeof value === "string" &&
    !/^\d+$/.test(value)
  ) {
    throw new Error("Invalid service analytics value.");
  }

  const result = Number(value);

  if (
    !Number.isSafeInteger(result) ||
    result < 0
  ) {
    throw new Error("Invalid service analytics value.");
  }

  return result;
}

function emptyMarket(): MarketPaymentAnalytics {
  return {
    paidOrders: 0,
    recordedAmountMinor: 0,

    prepaidOrders: 0,
    prepaidAmountMinor: 0,

    payAfterOrders: 0,
    payAfterAmountMinor: 0,

    pendingOrders: 0,
    pendingAmountMinor: 0,

    liveOrders: 0,
    liveAmountMinor: 0,

    sandboxOrders: 0,
    sandboxAmountMinor: 0,

    developmentOrders: 0,
    developmentAmountMinor: 0,

    unclassifiedOrders: 0,
    unclassifiedAmountMinor: 0,
  };
}

function mapMarket(
  row: MarketRow | undefined
): MarketPaymentAnalytics {
  if (!row) {
    return emptyMarket();
  }

  return {
    paidOrders: safeNumber(row.paid_orders),

    recordedAmountMinor:
      safeNumber(row.recorded_amount),

    prepaidOrders:
      safeNumber(row.prepaid_orders),

    prepaidAmountMinor:
      safeNumber(row.prepaid_amount),

    payAfterOrders:
      safeNumber(row.pay_after_orders),

    payAfterAmountMinor:
      safeNumber(row.pay_after_amount),

    pendingOrders:
      safeNumber(row.pending_orders),

    pendingAmountMinor:
      safeNumber(row.pending_amount),

    liveOrders:
      safeNumber(row.live_orders),

    liveAmountMinor:
      safeNumber(row.live_amount),

    sandboxOrders:
      safeNumber(row.sandbox_orders),

    sandboxAmountMinor:
      safeNumber(row.sandbox_amount),

    developmentOrders:
      safeNumber(row.development_orders),

    developmentAmountMinor:
      safeNumber(row.development_amount),

    unclassifiedOrders:
      safeNumber(row.unclassified_orders),

    unclassifiedAmountMinor:
      safeNumber(row.unclassified_amount),
  };
}

export async function getServiceAnalytics():
  Promise<ServiceAnalytics> {
  const sql = db();

  return sql.begin(async (tx) => {
    await tx`
      SET TRANSACTION
      ISOLATION LEVEL REPEATABLE READ
      READ ONLY
    `;

    await tx`
      SET LOCAL statement_timeout = '15s'
    `;

    const markets = await tx<MarketRow[]>`
      WITH classified AS (
        SELECT
          country,
          currency,
          amount,
          payment_option,
          paid_at,
          status,
          provider,

          (
            lower(coalesce(email, ''))
            LIKE '%@deleted.invalid'
          ) AS privacy_deleted,

          CASE
            WHEN provider = 'dev'
              AND payment_mode = 'dev'
              THEN 'development'

            WHEN payment_mode = 'test'
              AND (
            (
              provider = 'razorpay'
              AND payment_mode IN ('test', 'live')
              AND country = 'IN'
              AND currency = 'INR'
              AND provider_order_id ~
                '^order_[A-Za-z0-9]{1,64}$'
              AND provider_ref ~
                '^pay_[A-Za-z0-9]{1,64}$'
            )
            OR
            (
              provider = 'stripe'
              AND country = 'AE'
              AND currency = 'AED'
              AND (
                (
                  payment_mode = 'test'
                  AND provider_order_id ~
                    '^cs_test_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
                )
                OR (
                  payment_mode = 'live'
                  AND provider_order_id ~
                    '^cs_live_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
                )
              )
              AND provider_ref ~
                '^pi_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
            )
          )
              THEN 'sandbox'

            WHEN payment_mode = 'live'
              AND (
            (
              provider = 'razorpay'
              AND payment_mode IN ('test', 'live')
              AND country = 'IN'
              AND currency = 'INR'
              AND provider_order_id ~
                '^order_[A-Za-z0-9]{1,64}$'
              AND provider_ref ~
                '^pay_[A-Za-z0-9]{1,64}$'
            )
            OR
            (
              provider = 'stripe'
              AND country = 'AE'
              AND currency = 'AED'
              AND (
                (
                  payment_mode = 'test'
                  AND provider_order_id ~
                    '^cs_test_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
                )
                OR (
                  payment_mode = 'live'
                  AND provider_order_id ~
                    '^cs_live_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
                )
              )
              AND provider_ref ~
                '^pi_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
            )
          )
              THEN 'live'

            ELSE 'unclassified'
          END AS payment_environment,

          (
            (
              provider = 'razorpay'
              AND payment_mode IN ('test', 'live')
              AND country = 'IN'
              AND currency = 'INR'
              AND provider_order_id ~
                '^order_[A-Za-z0-9]{1,64}$'
              AND provider_ref ~
                '^pay_[A-Za-z0-9]{1,64}$'
            )
            OR
            (
              provider = 'stripe'
              AND country = 'AE'
              AND currency = 'AED'
              AND (
                (
                  payment_mode = 'test'
                  AND provider_order_id ~
                    '^cs_test_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
                )
                OR (
                  payment_mode = 'live'
                  AND provider_order_id ~
                    '^cs_live_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
                )
              )
              AND provider_ref ~
                '^pi_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
            )
          ) IS TRUE AS gateway_associated,

          provider_ref

        FROM public.orders

        WHERE amount > 0

          AND (
            (country = 'IN' AND currency = 'INR')
            OR
            (country = 'AE' AND currency = 'AED')
          )
      )

      SELECT
        country,

        count(*) FILTER (
          WHERE paid_at IS NOT NULL
        )::int AS paid_orders,

        coalesce(sum(amount) FILTER (
          WHERE paid_at IS NOT NULL
        ), 0)::text AS recorded_amount,

        count(*) FILTER (
          WHERE paid_at IS NOT NULL
            AND payment_option = 'prepaid'
        )::int AS prepaid_orders,

        coalesce(sum(amount) FILTER (
          WHERE paid_at IS NOT NULL
            AND payment_option = 'prepaid'
        ), 0)::text AS prepaid_amount,

        count(*) FILTER (
          WHERE paid_at IS NOT NULL
            AND payment_option = 'pay_after'
        )::int AS pay_after_orders,

        coalesce(sum(amount) FILTER (
          WHERE paid_at IS NOT NULL
            AND payment_option = 'pay_after'
        ), 0)::text AS pay_after_amount,

        count(*) FILTER (
          WHERE paid_at IS NULL
            AND status = 'pending'
            AND provider_ref IS NULL
            AND NOT privacy_deleted
        )::int AS pending_orders,

        coalesce(sum(amount) FILTER (
          WHERE paid_at IS NULL
            AND status = 'pending'
            AND provider_ref IS NULL
            AND NOT privacy_deleted
        ), 0)::text AS pending_amount,

        count(*) FILTER (
          WHERE paid_at IS NOT NULL
            AND payment_environment = 'live'
        )::int AS live_orders,

        coalesce(sum(amount) FILTER (
          WHERE paid_at IS NOT NULL
            AND payment_environment = 'live'
        ), 0)::text AS live_amount,

        count(*) FILTER (
          WHERE paid_at IS NOT NULL
            AND payment_environment = 'sandbox'
        )::int AS sandbox_orders,

        coalesce(sum(amount) FILTER (
          WHERE paid_at IS NOT NULL
            AND payment_environment = 'sandbox'
        ), 0)::text AS sandbox_amount,

        count(*) FILTER (
          WHERE paid_at IS NOT NULL
            AND payment_environment = 'development'
        )::int AS development_orders,

        coalesce(sum(amount) FILTER (
          WHERE paid_at IS NOT NULL
            AND payment_environment = 'development'
        ), 0)::text AS development_amount,

        count(*) FILTER (
          WHERE paid_at IS NOT NULL
            AND payment_environment = 'unclassified'
        )::int AS unclassified_orders,

        coalesce(sum(amount) FILTER (
          WHERE paid_at IS NOT NULL
            AND payment_environment = 'unclassified'
        ), 0)::text AS unclassified_amount,

        count(*) FILTER (
          WHERE paid_at IS NOT NULL
            AND gateway_associated
        )::int AS gateway_associated_orders

      FROM classified

      GROUP BY country
    `;

    const operations = await tx<OperationsRow[]>`
      WITH active_orders AS (
        SELECT
          o.*,

          (
            (
              o.provider = 'razorpay'
              AND o.payment_mode IN ('test', 'live')
              AND o.country = 'IN'
              AND o.currency = 'INR'
              AND o.provider_order_id ~
                '^order_[A-Za-z0-9]{1,64}$'
              AND o.provider_ref ~
                '^pay_[A-Za-z0-9]{1,64}$'
            )
            OR
            (
              o.provider = 'stripe'
              AND o.country = 'AE'
              AND o.currency = 'AED'
              AND (
                (
                  o.payment_mode = 'test'
                  AND o.provider_order_id ~
                    '^cs_test_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
                )
                OR (
                  o.payment_mode = 'live'
                  AND o.provider_order_id ~
                    '^cs_live_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
                )
              )
              AND o.provider_ref ~
                '^pi_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
            )
          ) IS TRUE AS gateway_associated

        FROM public.orders o

        WHERE lower(coalesce(o.email, ''))
          NOT LIKE '%@deleted.invalid'
      ),

      active_requests AS (
        SELECT
          sr.id,
          sr.order_id,
          sr.status,
          sr.lead_id,
          sr.contacted_at,
          sr.whatsapp_confirmed_at,
          sr.checkout_creation_status,
          sr.checkout_started_at,

          (
            o.paid_at IS NOT NULL
          ) AS has_recorded_payment,

          (
            sr.status = 'converted'
            AND sr.checkout_creation_status = 'created'

            AND sr.checkout_attempt_id IS NOT NULL
            AND sr.checkout_started_at IS NOT NULL
            AND sr.checkout_completed_at IS NOT NULL

            AND sr.checkout_completed_at >=
              sr.checkout_started_at

            AND o.id IS NOT NULL
            AND o.payment_option = 'pay_after'
            AND o.paid_at IS NOT NULL
            AND o.gateway_associated

            AND o.status IN (
              'paid',
              'in_progress',
              'delivered'
            )

            AND sr.country = o.country
            AND sr.currency = o.currency
            AND sr.amount = o.amount
            AND sr.amount > 0

            AND sr.terms_accepted_at IS NOT NULL
            AND sr.terms_accepted_at =
              o.terms_accepted_at

          ) IS TRUE AS valid_conversion

        FROM public.service_requests sr

        LEFT JOIN active_orders o
          ON o.id = sr.order_id

        WHERE sr.payment_option = 'pay_after'

          AND lower(coalesce(sr.email, ''))
            NOT LIKE '%@deleted.invalid'

          AND (
            sr.order_id IS NULL
            OR o.id IS NOT NULL
          )
      ),

      request_stats AS (
        SELECT
          count(*)::int AS total,

          count(*) FILTER (
            WHERE status = 'requested'
          )::int AS requested,

          count(*) FILTER (
            WHERE status = 'contacted'
          )::int AS contacted,

          count(*) FILTER (
            WHERE status = 'in_progress'
          )::int AS in_progress,

          count(*) FILTER (
            WHERE status = 'resume_ready'
          )::int AS resume_ready,

          count(*) FILTER (
            WHERE status = 'awaiting_payment'
          )::int AS awaiting_payment,

          count(*) FILTER (
            WHERE status = 'converted'
          )::int AS converted,

          count(*) FILTER (
            WHERE status = 'cancelled'
          )::int AS cancelled,

          count(*) FILTER (
            WHERE lead_id IS NOT NULL
              AND contacted_at IS NOT NULL
              AND whatsapp_confirmed_at IS NOT NULL
          )::int AS confirmed_contacts,

          count(*) FILTER (
            WHERE valid_conversion
          )::int AS paid_conversions,

          count(*) FILTER (
            WHERE checkout_creation_status = 'creating'
          )::int AS checkout_creating,

          count(*) FILTER (
            WHERE checkout_creation_status = 'creating'

              AND checkout_started_at <
                now() - interval '15 minutes'
          )::int AS stalled_checkout,

          count(*) FILTER (
            WHERE checkout_creation_status =
              'review_required'
          )::int AS checkout_review_required,

          count(*) FILTER (
            WHERE status = 'converted'
              AND NOT has_recorded_payment
          )::int AS converted_without_payment

        FROM active_requests
      ),

      whatsapp_orders AS (
        SELECT
          o.id,
          o.status,
          o.delivered_at,
          o.whatsapp_delivered_at,

          (
            o.gateway_associated
            AND o.amount > 0
            AND o.terms_accepted_at IS NOT NULL

            AND o.phone_number ~
              '^[+][1-9][0-9]{7,14}$'

            AND o.delivery_data IS NULL
            AND o.delivery_token IS NULL

            AND (
              o.payment_option = 'prepaid'
              OR
              (
                o.payment_option = 'pay_after'

                AND EXISTS (
                  SELECT 1
                  FROM active_requests sr

                  WHERE sr.order_id = o.id
                    AND sr.valid_conversion
                )
              )
            )
          ) IS TRUE AS valid_workflow

        FROM active_orders o

        WHERE o.paid_at IS NOT NULL

          AND o.source IN (
            'direct',
            'free_ats',
            'manual'
          )
      ),

      classified_delivery AS (
        SELECT
          id,

          CASE
            WHEN valid_workflow
              AND status = 'delivered'
              AND delivered_at IS NOT NULL
              AND whatsapp_delivered_at IS NOT NULL
              THEN 'completed'

            WHEN valid_workflow
              AND status IN ('paid', 'in_progress')
              AND delivered_at IS NULL
              AND whatsapp_delivered_at IS NULL
              THEN 'awaiting_delivery'

            ELSE 'review'
          END AS delivery_state

        FROM whatsapp_orders
      ),

      delivery_stats AS (
        SELECT
          count(*)::int AS paid_whatsapp_orders,

          count(*) FILTER (
            WHERE delivery_state = 'completed'
          )::int AS completed_delivery,

          count(*) FILTER (
            WHERE delivery_state = 'awaiting_delivery'
          )::int AS awaiting_delivery,

          count(*) FILTER (
            WHERE delivery_state = 'review'
          )::int AS delivery_review

        FROM classified_delivery
      ),

      payment_review AS (
        SELECT
          count(*)::int AS payment_conversion_mismatch

        FROM active_orders o

        WHERE o.payment_option = 'pay_after'
          AND o.paid_at IS NOT NULL

          AND NOT EXISTS (
            SELECT 1
            FROM active_requests sr

            WHERE sr.order_id = o.id
              AND sr.valid_conversion
          )
      )

      SELECT
        rs.*,
        ds.*,
        pr.*

      FROM request_stats rs

      CROSS JOIN delivery_stats ds

      CROSS JOIN payment_review pr
    `;

    const row = operations[0];

    if (!row) {
      throw new Error(
        "Service analytics unavailable."
      );
    }

    const india = mapMarket(
      markets.find((item) => item.country === "IN")
    );

    const uae = mapMarket(
      markets.find((item) => item.country === "AE")
    );

    const total = safeNumber(row.total);

    const confirmedContacts =
      safeNumber(row.confirmed_contacts);

    const paidConversions =
      safeNumber(row.paid_conversions);

    return {
      payments: {
        india,
        uae,

        recordedPaidOrders: safeNumber(
          india.paidOrders + uae.paidOrders
        ),

        gatewayAssociatedOrders: safeNumber(
          markets.reduce(
            (sum, item) =>
              sum +
              safeNumber(
                item.gateway_associated_orders
              ),
            0
          )
        ),

        developmentOrders: safeNumber(
          india.developmentOrders +
          uae.developmentOrders
        ),

        liveOrders: safeNumber(
          india.liveOrders +
          uae.liveOrders
        ),

        sandboxOrders: safeNumber(
          india.sandboxOrders +
          uae.sandboxOrders
        ),

        unclassifiedOrders: safeNumber(
          india.unclassifiedOrders +
          uae.unclassifiedOrders
        ),
      },

      requests: {
        total,

        requested: safeNumber(row.requested),

        contacted: safeNumber(row.contacted),

        inProgress: safeNumber(row.in_progress),

        resumeReady: safeNumber(row.resume_ready),

        awaitingPayment:
          safeNumber(row.awaiting_payment),

        converted: safeNumber(row.converted),

        cancelled: safeNumber(row.cancelled),

        confirmedContacts,
        paidConversions,

        contactRate: percentage(
          confirmedContacts,
          total
        ),

        paidConversionRate: percentage(
          paidConversions,
          total
        ),
      },

      delivery: {
        paidWhatsAppOrders:
          safeNumber(row.paid_whatsapp_orders),

        completed:
          safeNumber(row.completed_delivery),

        awaitingDelivery:
          safeNumber(row.awaiting_delivery),

        requiresReview:
          safeNumber(row.delivery_review),
      },

      review: {
        checkoutCreating:
          safeNumber(row.checkout_creating),

        stalledCheckout:
          safeNumber(row.stalled_checkout),

        checkoutReviewRequired:
          safeNumber(row.checkout_review_required),

        paymentConversionMismatch:
          safeNumber(
            row.payment_conversion_mismatch
          ),

        convertedWithoutPayment:
          safeNumber(
            row.converted_without_payment
          ),
      },

      generatedAt: new Date().toISOString(),
    };
  });
}