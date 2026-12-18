import "server-only";

import { db } from "@/lib/db";

export type PaidCustomer = {
  id: string;
  lead_id: string | null;
  name: string;
  email: string | null;
  phone_number: string | null;
  country: "IN" | "AE";
  currency: "INR" | "AED";
  amount: number;
  payment_option: "prepaid" | "pay_after";
  paid_at: string;
  status: string;
  whatsapp_contacted_at: string | null;
  whatsapp_delivered_at: string | null;
  delivered_at: string | null;
  record_source: "automatic" | "manual";
  provider_ref: string | null;
};

export async function getPaidCustomers():
  Promise<PaidCustomer[]> {
  const sql = db();

  return await sql<PaidCustomer[]>`
    SELECT *
    FROM (
      SELECT
        o.id,
        o.lead_id,
        o.name,
        o.email,
        o.phone_number,
        o.country,
        o.currency,
        o.amount,
        o.payment_option,
        o.paid_at::text AS paid_at,
        o.status,
        o.whatsapp_contacted_at::text,
        o.whatsapp_delivered_at::text,
        o.delivered_at::text,
        'automatic'::text AS record_source,
        o.provider_ref

      FROM public.orders o

      WHERE o.payment_mode = 'live'

        AND o.paid_at IS NOT NULL

        AND o.amount > 0

        AND o.status IN (
          'paid',
          'submitted',
          'in_progress',
          'delivered'
        )

        AND o.payment_option IN (
          'prepaid',
          'pay_after'
        )

        AND lower(coalesce(o.email, ''))
          NOT LIKE '%@deleted.invalid'

        AND (
          (
            o.provider = 'razorpay'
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
            AND o.provider_order_id ~
              '^cs_live_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
            AND o.provider_ref ~
              '^pi_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
          )
        )

      UNION ALL

      SELECT
        m.id,
        NULL::uuid AS lead_id,
        m.name,
        m.email,
        m.phone_number,
        m.country,
        m.currency,
        m.amount,
        'pay_after'::text AS payment_option,
        m.paid_at::text AS paid_at,

        CASE
          WHEN m.delivered_at IS NOT NULL
          THEN 'delivered'
          ELSE 'paid'
        END AS status,

        NULL::text AS whatsapp_contacted_at,

        m.delivered_at::text
          AS whatsapp_delivered_at,

        m.delivered_at::text,

        'manual'::text AS record_source,

        m.provider_ref

      FROM public.manual_paid_customers m

      WHERE m.anonymized_at IS NULL
        AND lower(m.email)
          NOT LIKE '%@deleted.invalid'

        AND NOT EXISTS (
          SELECT 1
          FROM public.orders o
          WHERE o.provider = m.provider
            AND o.provider_ref = m.provider_ref
        )
    ) AS combined

    ORDER BY
      paid_at::timestamptz DESC,
      id DESC
  `;
}

export function isCustomerDelivered(
  customer: PaidCustomer
): boolean {
  return (
    customer.status === "delivered" &&
    customer.delivered_at !== null &&
    customer.whatsapp_delivered_at !== null
  );
}

export function getCustomerIdentity(
  customer: PaidCustomer
): string {
  if (customer.phone_number) {
    return `phone:${customer.phone_number}`;
  }

  if (customer.lead_id) {
    return `lead:${customer.lead_id}`;
  }

  return `order:${customer.id}`;
}

export function summarizePaidCustomers(
  customers: PaidCustomer[]
) {
  const all = new Set<string>();
  const prepaid = new Set<string>();
  const payAfter = new Set<string>();

  for (const customer of customers) {
    const identity =
      getCustomerIdentity(customer);

    all.add(identity);

    if (
      customer.payment_option === "prepaid"
    ) {
      prepaid.add(identity);
    }

    if (
      customer.payment_option === "pay_after"
    ) {
      payAfter.add(identity);
    }
  }

  const awaitingContact = customers.filter(
    (customer) =>
      customer.record_source === "automatic" &&
      customer.payment_option === "prepaid" &&
      customer.whatsapp_contacted_at === null &&
      customer.status !== "delivered" &&
      customer.delivered_at === null &&
      customer.whatsapp_delivered_at === null
  );

  return {
    totalPaidCustomers: all.size,
    prepaidCustomers: prepaid.size,
    payAfterCustomers: payAfter.size,
    awaitingContact,
  };
}

export function formatPaidAmount(
  amount: number,
  currency: "INR" | "AED"
): string {
  return new Intl.NumberFormat(
    currency === "INR"
      ? "en-IN"
      : "en-AE",
    {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }
  ).format(amount / 100);
}