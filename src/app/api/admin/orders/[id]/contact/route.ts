import { db } from "@/lib/db";
import { allow } from "@/lib/rate-limit";

import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  const denied = guardAdminApi(req);

  if (denied) {
    return denied;
  }

  try {
    const { id } = await params;

    if (!UUID_RE.test(id)) {
      return reply(
        { error: "Invalid order reference." },
        400
      );
    }

    if (req.body !== null) {
      return reply(
        { error: "Unexpected request body." },
        400
      );
    }

    if (
      !(await allow(
        req,
        "admin-order-contact",
        60,
        3600,
        { failClosed: true }
      ))
    ) {
      return reply(
        { error: "Too many requests." },
        429
      );
    }

    const sql = db();

    const rows = await sql<
      {
        id: string;
        whatsapp_contacted_at: string;
      }[]
    >`
      UPDATE public.orders o

      SET whatsapp_contacted_at =
        coalesce(
          o.whatsapp_contacted_at,
          now()
        )

      WHERE o.id = ${id}::uuid

        AND o.payment_mode = 'live'

        AND o.payment_option = 'prepaid'

        AND o.paid_at IS NOT NULL

        AND o.amount > 0

        AND o.status IN (
          'paid',
          'submitted',
          'in_progress'
        )

        AND o.delivered_at IS NULL

        AND o.whatsapp_delivered_at IS NULL

        AND o.phone_number ~
          '^[+][1-9][0-9]{7,14}$'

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

      RETURNING
        o.id,
        o.whatsapp_contacted_at::text
    `;

    if (rows.length !== 1) {
      return reply(
        {
          error:
            "This order is not eligible for contact confirmation.",
        },
        409
      );
    }

    return reply(
      {
        ok: true,
        contactedAt:
          rows[0].whatsapp_contacted_at,
      },
      200
    );
  } catch {
    console.error(
      "Admin contact confirmation failed."
    );

    return reply(
      {
        error:
          "Unable to record customer contact.",
      },
      500
    );
  }
}