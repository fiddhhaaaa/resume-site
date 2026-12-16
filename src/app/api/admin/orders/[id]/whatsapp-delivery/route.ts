
import { db } from "@/lib/db";

import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import { allow } from "@/lib/rate-limit";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type DeliveredOrder = {
  id: string;
  status: string;
  whatsapp_delivered_at: Date | string;
};

function reply(
  body: Record<string, unknown>,
  status: number
) {
  return Response.json(body, {
    status,
    headers: adminResponseHeaders(),
  });
}

export async function POST(
  req: Request,
  {
    params,
  }: {
    params: Promise<{ id: string }>;
  }
) {
  // 1. Administrator authentication.

  const denied = guardAdminApi(req);

  if (denied) {
    return denied;
  }

  try {
    // 2. Validate order reference.

    const { id } = await params;

    if (!UUID_RE.test(id)) {
      return reply(
        { error: "Invalid order reference." },
        400
      );
    }

    // 3. Validate request origin.

    const base = process.env.SITE_URL;

    if (!base) {
      return reply(
        { error: "Delivery is unavailable." },
        503
      );
    }

    const expectedOrigin =
      new URL(base).origin;

    if (
      req.headers.get("origin") !==
      expectedOrigin
    ) {
      return reply(
        { error: "Invalid request origin." },
        403
      );
    }

    // 4. Strict administrator rate limiting.

    if (
      !(await allow(
        req,
        "admin-whatsapp-delivery",
        30,
        3600,
        {
          failClosed: true,
        }
      ))
    ) {
      return reply(
        {
          error:
            "Too many delivery requests. Please try again later.",
        },
        429
      );
    }

    // 5. No uploaded files or client-supplied
    // payment information are accepted.

    if (req.body !== null) {
      return reply(
        {
          error:
            "This action does not accept a request body.",
        },
        400
      );
    }

    const sql = db();

    // 6. Lock the linked service request
    // before updating the order.
    //
    // This follows the same lock order
    // as pay-after payment confirmation.

    const delivered = await sql.begin(
      async (tx) => {

      // PAY_AFTER_TRANSACTION_LOCK_ORDER
      //
      // Match the relative table lock order
      // used by privacy deletion.

      await tx`
        SET LOCAL lock_timeout = '5s'
      `;

      await tx`
        SET LOCAL statement_timeout = '15s'
      `;

      await tx`
        LOCK TABLE public.orders
        IN ROW EXCLUSIVE MODE
      `;

      await tx`
        LOCK TABLE public.service_requests
        IN ROW EXCLUSIVE MODE
      `;

        const requests = await tx<
          { id: string }[]
        >`
          select id

          from public.service_requests

          where order_id = ${id}::uuid

          for update
        `;

        if (requests.length > 1) {
          throw new Error(
            "Duplicate service request association."
          );
        }

        // 7. Atomically validate payment
        // and record final delivery.
        //
        // The database is the source
        // of truth for payment eligibility.

        const rows = await tx<
          DeliveredOrder[]
        >`
          update public.orders o

          set
            status = 'delivered',

            delivered_at = now(),

            whatsapp_delivered_at = now()

          where o.id = ${id}::uuid

            and o.status in (
              'paid',
              'in_progress'
            )

            and o.paid_at is not null

            and o.amount > 0

            and o.terms_accepted_at
              is not null

            and o.delivered_at is null

            and o.whatsapp_delivered_at
              is null

            and o.delivery_data is null

            and o.delivery_token is null

            and o.source in (
              'direct',
              'free_ats',
              'manual'
            )

            and o.phone_number ~
              '^[+][1-9][0-9]{7,14}$'

            and (
              o.email is null

              or lower(o.email)
                not like '%@deleted.invalid'
            )

            and (
              (
                o.provider = 'razorpay'

                and o.country = 'IN'

                and o.currency = 'INR'

                and (
        o.payment_mode in ('test', 'live')
        and o.provider_order_id ~
          '^order_[A-Za-z0-9]{1,64}$'
      )

                and o.provider_ref ~
                  '^pay_[A-Za-z0-9]{1,64}$'
              )

              or

              (
                o.provider = 'stripe'

                and o.country = 'AE'

                and o.currency = 'AED'

                and (
        (
          o.payment_mode = 'test'
          and o.provider_order_id ~
            '^cs_test_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
        )
        or (
          o.payment_mode = 'live'
          and o.provider_order_id ~
            '^cs_live_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
        )
      )

                and o.provider_ref ~
                  '^pi_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
              )
            )

            and (
              o.payment_option = 'prepaid'

              or

              (
                o.payment_option = 'pay_after'

                and exists (
                  select 1

                  from public.service_requests sr

                  where sr.order_id = o.id

                    and sr.lead_id is not null

                    and sr.lead_id = o.lead_id

                    and sr.phone_number = o.phone_number
                    and o.name = trim(sr.name)
                    and sr.email is not distinct from o.email
                    and sr.contacted_at is not null
                    and sr.whatsapp_confirmed_at is not null
                    and lower(coalesce(sr.email, ''))
                      not like '%@deleted.invalid'
                    and sr.source = o.source
                    and sr.report_id is not distinct from o.report_id
                    and sr.report_request_id is not distinct from o.report_request_id

                    and (
                      select count(*)
                      from public.service_requests linked_sr
                      where linked_sr.order_id = o.id
                    ) = 1

                    and sr.payment_option =
                      'pay_after'

                    and sr.status =
                      'converted'

                    and sr.checkout_creation_status =
                      'created'

                    and sr.checkout_attempt_id
                      is not null

                    and sr.checkout_started_at
                      is not null

                    and sr.checkout_completed_at
                      is not null

                    and sr.checkout_completed_at >=
                      sr.checkout_started_at

                    and sr.country = o.country

                    and sr.currency = o.currency

                    and sr.amount = o.amount

                    and sr.terms_accepted_at =
                      o.terms_accepted_at
                )
              )
            )

          returning
            o.id,
            o.status,
            o.whatsapp_delivered_at
        `;

        if (rows.length > 1) {
          throw new Error(
            "Unexpected delivery update result."
          );
        }

        return rows[0] ?? null;
      }
    );

    // 8. Reject ineligible or duplicate
    // delivery requests.

    if (!delivered) {
      return reply(
        {
          error:
            "Delivery is not permitted. Check payment confirmation, customer information, service request status and previous delivery.",
        },
        409
      );
    }

    // 9. Return the recorded delivery.
    //
    // No automatic WhatsApp messages.
    // No legacy emails.
    // No downloadable files created.

    return reply(
      {
        ok: true,

        status: "delivered",

        deliveredAt:
          delivered.whatsapp_delivered_at,

        message:
          "WhatsApp delivery successfully recorded.",
      },
      200
    );
  } catch {
    console.error(
      "Admin WhatsApp delivery update failed."
    );

    return reply(
      {
        error:
          "Unable to record delivery right now.",
      },
      500
    );
  }
}
