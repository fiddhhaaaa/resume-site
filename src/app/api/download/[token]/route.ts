import { db } from "@/lib/db";
import { allow } from "@/lib/rate-limit";
import { RETENTION } from "@/config/retention";

const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;

const MAX_BYTES = 4 * 1024 * 1024;

const PDF_TYPE = "application/pdf";

const DOCX_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

type DeliveryRow = {
  delivery_name: string | null;
  delivery_type: string | null;
  delivery_data: Buffer | null;
};

// --------------------------------------------------
// Security headers
// --------------------------------------------------

function securityHeaders(): Record<string, string> {
  return {
    "Cache-Control":
      "private, no-store, max-age=0",

    "X-Robots-Tag":
      "noindex, nofollow",

    "Referrer-Policy":
      "no-referrer",

    "X-Content-Type-Options":
      "nosniff",

    "Content-Security-Policy":
      "default-src 'none'; sandbox",

    "Cross-Origin-Resource-Policy":
      "same-origin",
  };
}

// --------------------------------------------------
// Error response
// --------------------------------------------------

function fail(
  message: string,
  status: number
) {
  return Response.json(
    { error: message },
    {
      status,
      headers: securityHeaders(),
    }
  );
}

// --------------------------------------------------
// Safe download filename
// --------------------------------------------------

function safeFileName(
  name: string | null,
  extension: string
): string {
  const cleaned = (
    name ?? "completed-resume"
  )
    .replace(/\.(pdf|docx)$/i, "")
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 100);

  return (
    (cleaned || "completed-resume") +
    extension
  );
}

// --------------------------------------------------
// Customer resume download
// --------------------------------------------------

export async function GET(
  req: Request,
  {
    params,
  }: {
    params: Promise<{
      token: string;
    }>;
  }
) {
  try {
    const { token } = await params;

    // Validate private download token

    if (!TOKEN_RE.test(token)) {
      return fail(
        "Resume not found or no longer available.",
        404
      );
    }

    // Fail-closed rate limiting

    if (
      !(await allow(
        req,
        "resume-download",
        30,
        3600,
        {
          failClosed: true,
        }
      ))
    ) {
      return fail(
        "Too many download requests. Please try again later.",
        429
      );
    }

    const sql = db();

    // Only allow confirmed, delivered,
    // retained and non-deleted orders.

    const rows =
      await sql<DeliveryRow[]>`
        select
          delivery_name,
          delivery_type,
          delivery_data

        from public.orders

        where delivery_token = ${token}

          and status = 'delivered'

          and paid_at is not null

          and delivered_at is not null

          and delivery_data is not null

          and delivered_at >
            now() -
            ${RETENTION.filesAfterDeliveryDays}
            * interval '1 day'

          and (
            email is null
            or lower(email)
              not like '%@deleted.invalid'
          )

        limit 1
      `;

    const order = rows[0];

    if (
      !order ||
      !order.delivery_data
    ) {
      return fail(
        "Resume not found or no longer available.",
        404
      );
    }

    // Validate stored file size

    const data = Buffer.from(
      order.delivery_data
    );

    if (
      data.length === 0 ||
      data.length > MAX_BYTES
    ) {
      return fail(
        "The resume file is unavailable. Please contact support.",
        409
      );
    }

    // Validate file type and signature

    let extension: string;
    let contentType: string;

    if (
      order.delivery_type === PDF_TYPE &&
      data
        .subarray(0, 5)
        .toString() === "%PDF-"
    ) {
      extension = ".pdf";
      contentType = PDF_TYPE;
    } else if (
      order.delivery_type === DOCX_TYPE &&
      data
        .subarray(0, 4)
        .equals(
          Buffer.from([
            0x50,
            0x4b,
            0x03,
            0x04,
          ])
        )
    ) {
      extension = ".docx";
      contentType = DOCX_TYPE;
    } else {
      return fail(
        "The resume file is unavailable. Please contact support.",
        409
      );
    }

    // Generate safe attachment filename

    const fileName = safeFileName(
      order.delivery_name,
      extension
    );

    // Return private file attachment

    return new Response(
      new Uint8Array(data),
      {
        status: 200,

        headers: {
          ...securityHeaders(),

          "Content-Type":
            contentType,

          "Content-Disposition":
            `attachment; filename="${fileName}"`,

          "Content-Length":
            String(data.length),
        },
      }
    );
  } catch {
    console.error(
      "Customer resume download failed."
    );

    return fail(
      "Unable to download your resume right now.",
      500
    );
  }
}