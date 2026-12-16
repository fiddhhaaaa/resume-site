import "server-only";

import type { TransactionSql } from "postgres";

type ConversionRow = {
  id: string;
};

type OrderRow = {
  id: string;
  source: string;
  report_id: string | null;
  report_request_id: string | null;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Only call inside a verified payment transaction.

export async function convertPaidReport(
  tx: TransactionSql,
  orderId: string
): Promise<boolean> {
  if (!UUID_RE.test(orderId)) {
    throw new Error("Invalid order identifier.");
  }

  const orders = await tx<OrderRow[]>`
    SELECT
      id,
      source,
      report_id,
      report_request_id

    FROM public.orders

    WHERE id = ${orderId}::uuid

    FOR UPDATE
  `;

  if (orders.length !== 1) {
    throw new Error(
      "Unexpected report conversion order count."
    );
  }

  const order = orders[0];

  // Direct and legacy orders do not require
  // ATS report conversion.

  if (
    order.source !== "free_ats" &&
    order.report_id === null &&
    order.report_request_id === null
  ) {
    return false;
  }

  const converted = await tx<ConversionRow[]>`
    UPDATE public.report_requests rr

    SET
      status = 'converted',

      converted_at = now(),

      updated_at = now()

    WHERE rr.id =
      ${order.report_request_id}::uuid

      AND rr.report_id =
        ${order.report_id}::uuid

      AND rr.status = 'report_sent'

      AND rr.contacted_at IS NOT NULL

      AND rr.report_sent_at IS NOT NULL

      AND rr.converted_at IS NULL

      AND EXISTS (
        SELECT 1

        FROM public.orders o

        INNER JOIN public.leads l
          ON l.id = o.lead_id

        WHERE o.id = ${orderId}::uuid

          AND o.source = 'free_ats'

          AND o.report_request_id = rr.id

          AND o.report_id = rr.report_id

          AND o.lead_id = rr.lead_id

          AND o.country = rr.billing_country

          AND o.status = 'paid'

          AND o.paid_at IS NOT NULL

          AND o.provider_ref IS NOT NULL

          AND o.amount > 0

          AND o.terms_accepted_at IS NOT NULL

          AND o.name = trim(l.name)

          AND o.phone_number = l.phone_number

          AND o.phone_number ~
            '^[+][1-9][0-9]{7,14}$'

          AND o.email IS NOT DISTINCT FROM
            lower(trim(l.email))

          AND l.whatsapp_confirmed_at
            IS NOT NULL

          AND lower(coalesce(o.email, ''))
            NOT LIKE '%@deleted.invalid'

          AND lower(coalesce(l.email, ''))
            NOT LIKE '%@deleted.invalid'


          AND (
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

            OR (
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
          )

          AND NOT EXISTS (
            SELECT 1

            FROM public.orders conflicting

            WHERE conflicting.id <> o.id

              AND (
                conflicting.report_request_id =
                  rr.id

                OR conflicting.report_id =
                  rr.report_id
              )
          )

          AND (
            (
              o.payment_option = 'prepaid'

              AND NOT EXISTS (
                SELECT 1

                FROM public.service_requests sr

                WHERE (
                  sr.report_request_id = rr.id

                  OR sr.report_id = rr.report_id
                )

                AND (
                  sr.status <> 'cancelled'

                  OR sr.order_id IS NOT NULL

                  OR sr.checkout_creation_status
                    <> 'not_started'
                )
              )
            )

            OR (
              o.payment_option = 'pay_after'

              AND EXISTS (
                SELECT 1

                FROM public.service_requests sr

                WHERE sr.order_id = o.id

                  AND sr.source = 'free_ats'

                  AND sr.report_request_id = rr.id

                  AND sr.report_id = rr.report_id

                  AND sr.lead_id = o.lead_id

                  AND sr.payment_option = 'pay_after'

                  AND sr.status = 'converted'

                  AND sr.checkout_creation_status =
                    'created'

                  AND sr.checkout_attempt_id
                    IS NOT NULL

                  AND sr.checkout_started_at
                    IS NOT NULL

                  AND sr.checkout_completed_at
                    IS NOT NULL

                  AND sr.checkout_completed_at >=
                    sr.checkout_started_at

                  AND sr.country = o.country

                  AND sr.currency = o.currency

                  AND sr.amount = o.amount

                  AND sr.name = o.name

                  AND sr.phone_number =
                    o.phone_number

                  AND sr.email IS NOT DISTINCT FROM
                    o.email

                  AND sr.terms_accepted_at =
                    o.terms_accepted_at

                  AND sr.contacted_at IS NOT NULL

                  AND sr.whatsapp_confirmed_at
                    IS NOT NULL
              )
            )
          )
      )

    RETURNING rr.id
  `;

  if (converted.length > 1) {
    throw new Error(
      "Unexpected report conversion count."
    );
  }

  if (converted.length === 1) {
    return true;
  }

  console.warn(
    "Verified report-linked payment requires conversion review."
  );

  return false;
}