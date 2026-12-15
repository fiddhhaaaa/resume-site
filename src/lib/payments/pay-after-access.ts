
import "server-only";

import { db } from "@/lib/db";

type PayAfterAccessInput = {
  token: string;
  provider: "razorpay" | "stripe";
  providerOrderId: string;
};

const TOKEN_RE =
  /^[A-Za-z0-9_-]{20,64}$/;

export async function canAccessPayAfterCheckout(
  input: PayAfterAccessInput
): Promise<boolean> {
  if (
    !TOKEN_RE.test(input.token) ||
    !input.providerOrderId
  ) {
    return false;
  }

  if (
    input.provider !== "razorpay" &&
    input.provider !== "stripe"
  ) {
    return false;
  }

  const country =
    input.provider === "razorpay"
      ? "IN"
      : "AE";

  const currency =
    input.provider === "razorpay"
      ? "INR"
      : "AED";

  const sql = db();

  const rows = await sql<
    { id: string }[]
  >`
    select o.id

    from public.orders o

    inner join public.service_requests sr
      on sr.order_id = o.id

    where o.token = ${input.token}

      and o.provider = ${input.provider}

      and o.provider_order_id =
        ${input.providerOrderId}

      and o.country = ${country}

      and o.currency = ${currency}

      and o.payment_option = 'pay_after'

      and o.status = 'pending'

      and o.paid_at is null

      and o.provider_ref is null

      and o.amount > 0

      and o.terms_accepted_at is not null

      and (
        o.email is null
        or lower(o.email)
          not like '%@deleted.invalid'
      )

      and sr.payment_option = 'pay_after'

      and sr.status = 'awaiting_payment'

      and sr.checkout_creation_status =
        'created'

      and sr.checkout_attempt_id is not null

      and sr.checkout_started_at is not null

      and sr.checkout_completed_at is not null

      and sr.checkout_completed_at >=
        sr.checkout_started_at

      and sr.terms_accepted_at =
        o.terms_accepted_at

      and sr.country = o.country

      and sr.currency = o.currency

      and sr.amount = o.amount

    limit 2
  `;

  return rows.length === 1;
}
