import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { buildTeamEmail } from "@/lib/email/order-emails";
import { sendEmail } from "@/lib/email/send";
import { allow } from "@/lib/rate-limit";

const MAX_BYTES = 4 * 1024 * 1024;

const MAX_REQUEST_BYTES =
  MAX_BYTES + 64 * 1024;

const TOKEN_RE =
  /^[A-Za-z0-9_-]{20,64}$/;

const PDF_TYPE = "application/pdf";

const DOCX_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function reply(
  body: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function fail(
  message: string,
  status: number
) {
  return reply(
    {
      error: message,
    },
    status
  );
}

function text(
  value: FormDataEntryValue | null,
  max: number
): string {
  return typeof value === "string"
    ? value.trim().slice(0, max)
    : "";
}

function safeFileName(
  originalName: string,
  extension: "pdf" | "docx"
): string {
  const baseName = originalName
    .replace(/\.(pdf|docx)$/i, "")
    .replace(/[^\w. -]+/g, "_")
    .replace(/^[.\s]+/, "")
    .trim()
    .slice(0, 90);

  return `${baseName || "resume"}.${extension}`;
}

export async function POST(req: Request) {
  try {
    // 1. Validate the request origin.

    const base = process.env.SITE_URL;

    if (!base) {
      return fail(
        "Resume submission is temporarily unavailable.",
        503
      );
    }

    const expectedOrigin =
      new URL(base).origin;

    if (
      req.headers.get("origin") !==
      expectedOrigin
    ) {
      return fail(
        "Invalid submission request.",
        403
      );
    }

    // 2. Apply strict rate limiting.

    if (
      !(await allow(
        req,
        "details",
        10,
        3600,
        {
          failClosed: true,
        }
      ))
    ) {
      return fail(
        "Too many attempts. Please try again later.",
        429
      );
    }

    // 3. Validate multipart content type.

    const contentType =
      req.headers.get("content-type") ?? "";

    if (
      contentType
        .split(";")[0]
        .trim()
        .toLowerCase() !==
      "multipart/form-data"
    ) {
      return fail(
        "Invalid submission format.",
        415
      );
    }

    // 4. Limit the complete request size.

    const contentLength =
      req.headers.get("content-length");

    if (
      contentLength &&
      Number(contentLength) >
        MAX_REQUEST_BYTES
    ) {
      return fail(
        "That file or submission is too large.",
        413
      );
    }

    const reader = req.body?.getReader();

    if (!reader) {
      return fail(
        "Invalid submission request.",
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

        if (
          receivedBytes >
          MAX_REQUEST_BYTES
        ) {
          await reader.cancel();

          return fail(
            "That file or submission is too large.",
            413
          );
        }

        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    // 5. Parse the bounded multipart body.

    let form: FormData;

    try {
      const body = Buffer.concat(chunks);

      const boundedRequest = new Request(
        req.url,
        {
          method: "POST",
          headers: {
            "Content-Type": contentType,
          },
          body,
        }
      );

      form =
        await boundedRequest.formData();
    } catch {
      return fail(
        "Unable to read your submission.",
        400
      );
    }

    // 6. Validate the private order token.

    const token = form.get("token");

    if (
      typeof token !== "string" ||
      !TOKEN_RE.test(token) ||
      form.getAll("token").length !== 1
    ) {
      return fail(
        "This link isn't valid.",
        400
      );
    }

    // 7. Validate the resume file.

    const files = form.getAll("file");

    if (
      files.length !== 1 ||
      !(files[0] instanceof File)
    ) {
      return fail(
        "Please choose one resume file.",
        400
      );
    }

    const file = files[0];

    if (file.size === 0) {
      return fail(
        "The uploaded file is empty.",
        400
      );
    }

    if (file.size > MAX_BYTES) {
      return fail(
        "That file is too large (4 MB max).",
        413
      );
    }

    // 8. Validate customer requirements.

    const jobTitle = text(
      form.get("jobTitle"),
      120
    );

    const level = form.get("level");

    const market = form.get("market");

    const jobAd = text(
      form.get("jobAd"),
      8000
    );

    const notes = text(
      form.get("notes"),
      1500
    );

    if (!jobTitle) {
      return fail(
        "Please tell us the job you are applying for.",
        400
      );
    }

    if (
      level !== "fresher" &&
      level !== "experienced"
    ) {
      return fail(
        "Choose your career level.",
        400
      );
    }

    if (
      market !== "IN" &&
      market !== "AE"
    ) {
      return fail(
        "Choose a country.",
        400
      );
    }

    // 9. Check the file signature and
    // ensure it matches the extension.

    const buffer = Buffer.from(
      await file.arrayBuffer()
    );

    const isPdf =
      buffer.length >= 5 &&
      buffer
        .subarray(0, 5)
        .toString("ascii") === "%PDF-";

    const isZip =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04;

    const hasPdfExtension =
      /\.pdf$/i.test(file.name);

    const hasDocxExtension =
      /\.docx$/i.test(file.name);

    let type: string;

    let extension: "pdf" | "docx";

    if (
      isPdf &&
      hasPdfExtension
    ) {
      type = PDF_TYPE;
      extension = "pdf";
    } else if (
      isZip &&
      hasDocxExtension
    ) {
      type = DOCX_TYPE;
      extension = "docx";
    } else {
      return fail(
        "Please upload a valid PDF or Word (.docx) file.",
        400
      );
    }

    const fileName = safeFileName(
      file.name,
      extension
    );

    const sql = db();

    // 10. Save the legacy submission.
    //
    // All eligibility checks are
    // enforced within the same atomic
    // database update.
    //
    // New WhatsApp-based orders cannot
    // use this endpoint.

    const rows = await sql<
      {
        id: string;
        email: string;
        name: string;
      }[]
    >`
      update public.orders

      set
        details = ${sql.json({
          jobTitle,
          level,
          market,
          jobAd,
          notes,
        })},

        resume_name = ${fileName},

        resume_type = ${type},

        resume_data = ${buffer},

        status = 'submitted',

        submitted_at = now()

      where token = ${token}

        and status = 'paid'

        and paid_at is not null

        and source = 'legacy'

        and payment_option = 'prepaid'

        and phone_number is null

        and email is not null

        and lower(email)
          not like '%@deleted.invalid'

        and submitted_at is null

        and details is null

        and resume_data is null

      returning
        id,
        email,
        name
    `;

    const order = rows[0];

    if (!order) {
      return fail(
        "This order is not eligible for website submission, or its details have already been received. Please contact our support team.",
        409
      );
    }

    // 11. Preserve the existing legacy
    // team notification.
    //
    // Email failure must not undo
    // a successful resume submission.

    try {
      const to =
        process.env.ADMIN_EMAIL;

      if (to) {
        const adminUrl = new URL(
          `/admin/orders/${order.id}`,
          base
        ).toString();

        const mail = buildTeamEmail({
          name: order.name,

          email: order.email,

          jobTitle,

          market:
            market === "IN"
              ? "India"
              : "UAE",

          level:
            level === "fresher"
              ? "Fresher"
              : "Experienced",

          adminUrl,
        });

        await sendEmail({
          to,
          ...mail,
        });
      }
    } catch {
      console.error(
        "Legacy order team notification failed."
      );
    }

    // 12. Confirm successful submission.

    return reply({
      ok: true,
    });
  } catch {
    // Avoid logging customer information,
    // resume contents or private tokens.

    console.error(
      "Legacy order submission failed."
    );

    return fail(
      "We couldn't save your details. Please try again.",
      500
    );
  }
}