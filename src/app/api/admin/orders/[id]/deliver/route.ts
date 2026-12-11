import { db } from "@/lib/db";

import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import { allow } from "@/lib/rate-limit";
import { randomToken } from "@/lib/tokens";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_BYTES = 4 * 1024 * 1024;

const MAX_REQUEST_BYTES =
  MAX_BYTES + 64 * 1024;

const PDF_TYPE = "application/pdf";

const DOCX_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

type DeliveredOrder = {
  id: string;
  status: string;
  delivery_name: string;
  delivered_at: Date | string;
};

type ExistingOrder = {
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

function safeFileName(
  name: string,
  extension: string
): string {
  const cleaned = name
    .replace(/\.(pdf|docx)$/i, "")
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 100);

  return (
    (cleaned || "completed-resume") +
    extension
  );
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
        "admin-order-delivery",
        30,
        3600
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

    const contentType =
      req.headers.get("content-type") ?? "";

    if (
      contentType
        .split(";")[0]
        .trim()
        .toLowerCase() !==
      "multipart/form-data"
    ) {
      return reply(
        {
          error:
            "Unsupported request type.",
        },
        415
      );
    }

    const contentLength =
      req.headers.get("content-length");

    if (
      contentLength !== null &&
      Number(contentLength) >
        MAX_REQUEST_BYTES
    ) {
      return reply(
        {
          error:
            "The uploaded file is too large.",
        },
        413
      );
    }

    let form: FormData;

    try {
      form = await req.formData();
    } catch {
      return reply(
        {
          error:
            "Invalid file upload request.",
        },
        400
      );
    }

    const files = form.getAll("file");

    if (
      files.length !== 1 ||
      !(files[0] instanceof File)
    ) {
      return reply(
        {
          error:
            "Please select one completed resume.",
        },
        400
      );
    }

    const file = files[0];

    if (
      file.size === 0 ||
      file.size > MAX_BYTES
    ) {
      return reply(
        {
          error:
            "The completed resume must be between 1 byte and 4 MB.",
        },
        413
      );
    }

    const data = Buffer.from(
      await file.arrayBuffer()
    );

    const originalName =
      file.name.toLowerCase();

    let mimeType: string;
    let extension: string;

    const isPdf =
      originalName.endsWith(".pdf") &&
      data
        .subarray(0, 5)
        .toString() === "%PDF-";

    const isDocx =
      originalName.endsWith(".docx") &&
      data
        .subarray(0, 4)
        .equals(
          Buffer.from([
            0x50,
            0x4b,
            0x03,
            0x04,
          ])
        );

    if (isPdf) {
      mimeType = PDF_TYPE;
      extension = ".pdf";
    } else if (isDocx) {
      mimeType = DOCX_TYPE;
      extension = ".docx";
    } else {
      return reply(
        {
          error:
            "Please upload a valid PDF or DOCX file.",
        },
        415
      );
    }

    const fileName = safeFileName(
      file.name,
      extension
    );

    const deliveryToken = randomToken();

    const sql = db();

    // Atomic delivery operation.
    //
    // Only an eligible in-progress order
    // can be marked as delivered.
    //
    // Existing completed deliveries
    // cannot be overwritten.

    const updated =
      await sql<DeliveredOrder[]>`
        update orders

        set
          delivery_name = ${fileName},

          delivery_type = ${mimeType},

          delivery_data = ${data},

          delivery_token = ${deliveryToken},

          delivered_at = now(),

          status = 'delivered'

        where id = ${id}::uuid

          and status = 'in_progress'

          and paid_at is not null

          and submitted_at is not null

          and resume_data is not null

          and details is not null

          and delivery_data is null

          and delivery_token is null

          and delivered_at is null

          and email not like '%@deleted.invalid'

        returning
          id,
          status,
          delivery_name,
          delivered_at
      `;

    const order = updated[0];

    if (order) {
      return reply(
        {
          ok: true,

          status: "delivered",

          fileName:
            order.delivery_name,

          deliveredAt:
            order.delivered_at,

          message:
            "Completed resume uploaded and order marked as delivered.",

          emailStatus:
            "not_sent",
        },
        200
      );
    }

    const existing =
      await sql<ExistingOrder[]>`
        select
          id,
          status

        from orders

        where id = ${id}::uuid

        limit 1
      `;

    if (!existing[0]) {
      return reply(
        {
          error:
            "Order not found.",
        },
        404
      );
    }

    if (
      existing[0].status === "delivered"
    ) {
      return reply(
        {
          error:
            "This order has already been delivered. Existing deliveries cannot be overwritten.",
        },
        409
      );
    }

    return reply(
      {
        error:
          "This order is not eligible for delivery. Check its payment, submission, processing status and file availability.",
      },
      409
    );
  } catch {
    console.error(
      "Admin resume delivery failed."
    );

    return reply(
      {
        error:
          "Unable to deliver the completed resume right now.",
      },
      500
    );
  }
}