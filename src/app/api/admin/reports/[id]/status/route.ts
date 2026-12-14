
import { NextResponse } from "next/server";

import { db } from "@/lib/db";

import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import type {
  ReportRequestStatus,
} from "@/lib/admin/customers";

// --------------------------------------------------
// Configuration
// --------------------------------------------------

const MAX_BODY_BYTES = 2048;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// --------------------------------------------------
// Types
// --------------------------------------------------

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

type ReportRequestRow = {
  id: string;
  lead_id: string | null;
  status: ReportRequestStatus;
  contacted_at: Date | null;
  report_sent_at: Date | null;
};

type CustomerRow = {
  id: string;
  phone_number: string | null;
  whatsapp_confirmed_at: Date | null;
};

type StatusResult =
  | {
      ok: true;
      status: ReportRequestStatus;
      reportSentAt: Date;
      alreadySent: boolean;
    }
  | {
      ok: false;
      error: string;
      code: string;
      httpStatus: number;
    };

// --------------------------------------------------
// Secure error response
// --------------------------------------------------

function fail(
  error: string,
  status: number,
  code = "REPORT_STATUS_ERROR"
) {
  return NextResponse.json(
    {
      ok: false,
      error,
      code,
    },
    {
      status,
      headers: adminResponseHeaders(),
    }
  );
}

// --------------------------------------------------
// Update report delivery status
// --------------------------------------------------

export async function POST(
  req: Request,
  context: RouteContext
) {
  // Authenticate the executive and validate
  // the request origin.

  const denied = guardAdminApi(req);

  if (denied) {
    return denied;
  }

  try {
    const { id } = await context.params;

    if (!UUID_RE.test(id)) {
      return fail(
        "Invalid report request.",
        400,
        "INVALID_REQUEST_ID"
      );
    }

    // Accept JSON requests only.

    const contentType =
      req.headers.get("content-type") ?? "";

    const mediaType = contentType
      .split(";")[0]
      .trim()
      .toLowerCase();

    if (
      mediaType !== "application/json"
    ) {
      return fail(
        "Invalid request format.",
        415,
        "INVALID_CONTENT_TYPE"
      );
    }

    // Validate the declared request size.

    const contentLength =
      req.headers.get("content-length");

    if (contentLength !== null) {
      const length = Number(
        contentLength
      );

      if (
        !Number.isSafeInteger(length) ||
        length < 0
      ) {
        return fail(
          "Invalid request size.",
          400,
          "INVALID_CONTENT_LENGTH"
        );
      }

      if (length > MAX_BODY_BYTES) {
        return fail(
          "Request is too large.",
          413,
          "REQUEST_TOO_LARGE"
        );
      }
    }

    // Read the request body with
    // a strict size limit.

    if (!req.body) {
      return fail(
        "Request body is required.",
        400,
        "MISSING_REQUEST_BODY"
      );
    }

    const reader = req.body.getReader();

    const decoder = new TextDecoder(
      "utf-8",
      { fatal: true }
    );

    let raw = "";
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } =
          await reader.read();

        if (done) {
          break;
        }

        totalBytes += value.byteLength;

        if (
          totalBytes > MAX_BODY_BYTES
        ) {
          await reader.cancel();

          return fail(
            "Request is too large.",
            413,
            "REQUEST_TOO_LARGE"
          );
        }

        raw += decoder.decode(
          value,
          { stream: true }
        );
      }

      raw += decoder.decode();
    } catch {
      return fail(
        "Unable to read the request.",
        400,
        "INVALID_REQUEST_BODY"
      );
    } finally {
      reader.releaseLock();
    }

    // Parse JSON.

    let body: Record<string, unknown>;

    try {
      const parsed: unknown =
        JSON.parse(raw);

      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed)
      ) {
        return fail(
          "Invalid status request.",
          400,
          "INVALID_REQUEST_BODY"
        );
      }

      body = parsed as Record<
        string,
        unknown
      >;
    } catch {
      return fail(
        "Invalid JSON request.",
        400,
        "INVALID_JSON"
      );
    }

    // Only permit supported fields.

    const allowedFields = new Set([
      "action",
      "confirmDelivery",
    ]);

    for (const field of Object.keys(body)) {
      if (!allowedFields.has(field)) {
        return fail(
          "Unsupported status field.",
          400,
          "UNSUPPORTED_FIELD"
        );
      }
    }

    // This endpoint only supports
    // manual report delivery confirmation.
    //
    // It cannot mark customers as converted
    // or update payment information.

    if (
      body.action !== "mark_report_sent"
    ) {
      return fail(
        "Unsupported report status action.",
        400,
        "INVALID_ACTION"
      );
    }

    // Require explicit confirmation
    // from the executive.

    if (body.confirmDelivery !== true) {
      return fail(
        "Confirm that you have sent the complete PDF report through WhatsApp.",
        400,
        "DELIVERY_CONFIRMATION_REQUIRED"
      );
    }

    const sql = db();

    const result = await sql.begin(
      async (tx): Promise<StatusResult> => {
        // Lock the parent report first.
        //
        // Maintain the same lock order
        // as the customer management API.

        const reports = await tx<
          { id: string }[]
        >`
          SELECT r.id
          FROM public.reports AS r
          INNER JOIN public.report_requests AS rr
            ON rr.report_id = r.id
          WHERE rr.id = ${id}::uuid
            AND r.expires_at > now()
          FOR UPDATE OF r
        `;

        if (!reports[0]) {
          return {
            ok: false,
            error:
              "The report request was not found or has expired.",
            code: "REPORT_NOT_FOUND",
            httpStatus: 404,
          };
        }

        // Lock the report request.

        const requests = await tx<
          ReportRequestRow[]
        >`
          SELECT
            id,
            lead_id,
            status,
            contacted_at,
            report_sent_at
          FROM public.report_requests
          WHERE id = ${id}::uuid
          FOR UPDATE
        `;

        const request = requests[0];

        if (!request) {
          return {
            ok: false,
            error:
              "The report request was not found.",
            code: "REPORT_NOT_FOUND",
            httpStatus: 404,
          };
        }

        // Prevent changes to closed requests.

        if (
          request.status === "closed"
        ) {
          return {
            ok: false,
            error:
              "This report request is closed.",
            code: "REQUEST_CLOSED",
            httpStatus: 409,
          };
        }

        // Handle repeated delivery
        // confirmation safely.
        //
        // Preserve the original timestamp
        // and any existing conversion status.

        if (
          request.status === "report_sent" ||
          request.status === "converted"
        ) {
          if (!request.report_sent_at) {
            return {
              ok: false,
              error:
                "The report status requires manual review.",
              code: "INCONSISTENT_REPORT_STATUS",
              httpStatus: 409,
            };
          }

          return {
            ok: true,
            status: request.status,
            reportSentAt:
              request.report_sent_at,
            alreadySent: true,
          };
        }

        // Require confirmed customer contact
        // before marking the report as sent.

        if (
          request.status !== "contacted" ||
          !request.lead_id ||
          !request.contacted_at
        ) {
          return {
            ok: false,
            error:
              "Save the customer details and confirm WhatsApp contact before marking the report as sent.",
            code: "CONTACT_REQUIRED",
            httpStatus: 409,
          };
        }

        // Verify the linked customer.

        const customers = await tx<
          CustomerRow[]
        >`
          SELECT
            id,
            phone_number,
            whatsapp_confirmed_at
          FROM public.leads
          WHERE id = ${request.lead_id}::uuid
          FOR UPDATE
        `;

        const customer = customers[0];

        if (
          !customer ||
          !customer.phone_number ||
          !customer.whatsapp_confirmed_at
        ) {
          return {
            ok: false,
            error:
              "The linked customer does not have confirmed WhatsApp contact details.",
            code: "CUSTOMER_CONTACT_REQUIRED",
            httpStatus: 409,
          };
        }

        // Record report delivery.
        //
        // Do not change marketing consent,
        // payment status or customer conversion.

        const updated = await tx<
          {
            status: ReportRequestStatus;
            report_sent_at: Date;
          }[]
        >`
          UPDATE public.report_requests
          SET
            status = 'report_sent',

            report_sent_at = COALESCE(
              report_sent_at,
              now()
            ),

            updated_at = now()

          WHERE id = ${id}::uuid
            AND status = 'contacted'
            AND lead_id = ${customer.id}::uuid

          RETURNING
            status,
            report_sent_at
        `;

        if (!updated[0]) {
          return {
            ok: false,
            error:
              "The report status has changed. Refresh the page and try again.",
            code: "REPORT_STATUS_CONFLICT",
            httpStatus: 409,
          };
        }

        return {
          ok: true,
          status: updated[0].status,
          reportSentAt:
            updated[0].report_sent_at,
          alreadySent: false,
        };
      }
    );

    // Return expected application errors.

    if (!result.ok) {
      return fail(
        result.error,
        result.httpStatus,
        result.code
      );
    }

    // Return successful delivery confirmation.

    return NextResponse.json(
      {
        ok: true,

        message: result.alreadySent
          ? "Report delivery has already been recorded."
          : "Report delivery recorded successfully.",

        request: {
          id,
          status: result.status,
          reportSentAt:
            result.reportSentAt,
          alreadySent:
            result.alreadySent,
        },
      },
      {
        status: 200,
        headers: adminResponseHeaders(),
      }
    );
  } catch {
    // Do not expose database errors
    // or customer information.

    console.error(
      "Admin report status update failed."
    );

    return fail(
      "Unable to update the report status. Please try again.",
      503,
      "REPORT_STATUS_UNAVAILABLE"
    );
  }
}
