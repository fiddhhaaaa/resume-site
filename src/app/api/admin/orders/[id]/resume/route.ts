import { db } from "@/lib/db";

import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_BYTES = 4 * 1024 * 1024;

const PDF_TYPE = "application/pdf";

const DOCX_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

type ResumeRow = {
  resume_name: string | null;
  resume_type: string | null;
  resume_data: Buffer | null;
};

function fail(
  message: string,
  status: number
) {
  return Response.json(
    { error: message },
    {
      status,
      headers: adminResponseHeaders(),
    }
  );
}

function safeFileName(
  name: string | null,
  extension: string
): string {
  const cleaned = (name ?? "resume")
    .replace(/\.(pdf|docx)$/i, "")
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 100);

  return (
    (cleaned || "resume") +
    extension
  );
}

export async function GET(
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
      return fail(
        "Invalid order reference.",
        400
      );
    }

    const sql = db();

    const rows = await sql<ResumeRow[]>`
      select
        resume_name,
        resume_type,
        resume_data
      from orders
      where id = ${id}::uuid
        and status in (
          'submitted',
          'in_progress',
          'delivered'
        )
        and paid_at is not null
        and resume_data is not null
      limit 1
    `;

    const order = rows[0];

    if (
      !order ||
      !order.resume_data
    ) {
      return fail(
        "Resume file not found or no longer available.",
        404
      );
    }

    const data = Buffer.from(
      order.resume_data
    );

    if (
      data.length === 0 ||
      data.length > MAX_BYTES
    ) {
      return fail(
        "The stored resume file is invalid.",
        409
      );
    }

    let extension: string;
    let contentType: string;

    if (
      order.resume_type === PDF_TYPE &&
      data.subarray(0, 5).toString() === "%PDF-"
    ) {
      extension = ".pdf";
      contentType = PDF_TYPE;
    } else if (
      order.resume_type === DOCX_TYPE &&
      data.subarray(0, 4).equals(
        Buffer.from([0x50, 0x4b, 0x03, 0x04])
      )
    ) {
      extension = ".docx";
      contentType = DOCX_TYPE;
    } else {
      return fail(
        "Unsupported or invalid resume file.",
        409
      );
    }

    const fileName = safeFileName(
      order.resume_name,
      extension
    );

    return new Response(
      new Uint8Array(data),
      {
        status: 200,

        headers: {
          ...adminResponseHeaders(),

          "Content-Type": contentType,

          "Content-Disposition":
            `attachment; filename="${fileName}"`,

          "Content-Length":
            String(data.length),

          "Content-Security-Policy":
            "default-src 'none'; sandbox",

          "Cross-Origin-Resource-Policy":
            "same-origin",
        },
      }
    );
  } catch (error) {
    console.error(
      "Admin resume download error:",
      error instanceof Error
        ? error.message
        : "unknown"
    );

    return fail(
      "Unable to download the resume right now.",
      500
    );
  }
}