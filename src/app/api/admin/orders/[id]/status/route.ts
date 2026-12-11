import { db } from "@/lib/db";

import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import { allow } from "@/lib/rate-limit";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type OrderStatusRow = {
  id: string;
  status: string;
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
        3600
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

    const raw = await req.text();

    if (Buffer.byteLength(raw) > 1024) {
      return reply(
        { error: "Request is too large." },
        413
      );
    }

    let body: Record<string, unknown>;

    try {
      const parsed = JSON.parse(raw);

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

    // Atomic update: only a paid and submitted
    // order with an available resume can be started.

    const updated = await sql<OrderStatusRow[]>`
      update orders
      set status = 'in_progress'
      where id = ${id}::uuid
        and status = 'submitted'
        and paid_at is not null
        and submitted_at is not null
        and resume_data is not null
        and details is not null
      returning id, status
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

    // Check whether the order was already updated
    // by another request.

    const existing = await sql<OrderStatusRow[]>`
      select id, status
      from orders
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

    if (order.status === "in_progress") {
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