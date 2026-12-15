import { db } from "@/lib/db";

import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import { allow } from "@/lib/rate-limit";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_BODY_BYTES = 1024;

type OrderStatusRow = {
  id: string;
  status: string;
};

type ExistingOrder = {
  id: string;
  status: string;
  paid_at: Date | string | null;
  email: string | null;
  source: string;
  phone_number: string | null;
  submission_confirmed: boolean;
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

    if (
      !(await allow(
        req,
        "admin-order-status",
        60,
        3600,
        {
          failClosed: true,
        }
      ))
    ) {
      return reply(
        {
          error:
            "Too many requests. Please try again later.",
        },
        429
      );
    }

    const contentType =
      req.headers.get("content-type") ?? "";

    if (
      contentType
        .split(";")[0]
        .trim()
        .toLowerCase() !== "application/json"
    ) {
      return reply(
        { error: "Unsupported request type." },
        415
      );
    }

    const contentLength =
      req.headers.get("content-length");

    if (
      contentLength &&
      Number(contentLength) > MAX_BODY_BYTES
    ) {
      return reply(
        { error: "Request is too large." },
        413
      );
    }

    const reader = req.body?.getReader();

    if (!reader) {
      return reply(
        { error: "Invalid request." },
        400
      );
    }

    const chunks: Uint8Array[] = [];

    let receivedBytes = 0;

    try {
      while (true) {
        const { done, value } =
          await reader.read();

        if (done) {
          break;
        }

        receivedBytes += value.byteLength;

        if (receivedBytes > MAX_BODY_BYTES) {
          await reader.cancel();

          return reply(
            { error: "Request is too large." },
            413
          );
        }

        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    let body: Record<string, unknown>;

    try {
      const parsed = JSON.parse(
        Buffer.concat(chunks).toString("utf8")
      );

      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed)
      ) {
        return reply(
          { error: "Invalid request." },
          400
        );
      }

      body = parsed;
    } catch {
      return reply(
        { error: "Invalid request." },
        400
      );
    }

    if (body.status !== "in_progress") {
      return reply(
        {
          error:
            "This status transition is not permitted.",
        },
        400
      );
    }

    const sql = db();

    // This endpoint is reserved for
    // the existing legacy intake workflow.
    //
    // WhatsApp orders will use separate
    // administrator actions.

    const updated = await sql<OrderStatusRow[]>`
      update public.orders

      set status = 'in_progress'

      where id = ${id}::uuid

        and status = 'submitted'

        and paid_at is not null

        and submitted_at is not null

        and resume_data is not null

        and details is not null

        and source = 'legacy'

        and phone_number is null

        and payment_option = 'prepaid'

        and email is not null

        and lower(email)
          not like '%@deleted.invalid'

      returning
        id,
        status
    `;

    if (updated.length === 1) {
      return reply(
        {
          ok: true,

          status: "in_progress",

          message:
            "Order successfully moved to in progress.",
        },
        200
      );
    }

    const existing = await sql<ExistingOrder[]>`
      select
        id,
        status,
        paid_at,
        email,
        source,
        phone_number,

        (
          submitted_at is not null

          and resume_data is not null

          and details is not null

          and payment_option = 'prepaid'
        ) as submission_confirmed

      from public.orders

      where id = ${id}::uuid

      limit 1
    `;

    const order = existing[0];

    if (!order) {
      return reply(
        { error: "Order not found." },
        404
      );
    }

    // Privacy-deleted orders cannot
    // be restarted or treated as active.

    if (
      order.email
        ?.toLowerCase()
        .endsWith("@deleted.invalid")
    ) {
      return reply(
        {
          error:
            "Customer data has been deleted. This order is retained for financial records only.",
        },
        409
      );
    }

    if (
      order.source !== "legacy" ||
      order.phone_number !== null ||
      order.email === null
    ) {
      return reply(
        {
          error:
            "This order does not use the legacy website submission workflow.",
        },
        409
      );
    }

    // Preserve idempotent responses
    // only for eligible active orders.

    if (
      order.status === "in_progress" &&
      order.paid_at !== null &&
      order.submission_confirmed
    ) {
      return reply(
        {
          ok: true,

          status: "in_progress",

          message:
            "This order is already in progress.",
        },
        200
      );
    }

    return reply(
      {
        error:
          "This order cannot be started. Check its payment, submission and resume availability.",
      },
      409
    );
  } catch {
    console.error(
      "Admin order status update failed."
    );

    return reply(
      {
        error:
          "Unable to update the order right now.",
      },
      500
    );
  }
}