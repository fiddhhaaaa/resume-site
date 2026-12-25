import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import { db } from "@/lib/db";

import {
  createReportPresentation,
} from "@/lib/reports";

import type {
  ReportSource,
} from "@/lib/reports";

import {
  generateReportPdf,
} from "@/lib/reports/pdf";
import {
  isReportPublicReference,
} from "@/lib/report-reference";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ReportRow = {
  public_reference: string;
  result: ReportSource;
  level: string | null;
  market: string | null;
  created_at: string | Date;
};

function fail(
  message: string,
  status: number
): Response {
  return new Response(
    message,
    {
      status,

      headers: {
        ...adminResponseHeaders(),

        "Content-Type":
          "text/plain; charset=utf-8",
      },
    }
  );
}

export async function GET(
  req: Request,

  {
    params,
  }: {
    params: Promise<{
      id: string;
    }>;
  }
): Promise<Response> {
  // Authentication must happen before
  // database access or PDF generation.

  const denied =
    guardAdminApi(req);

  if (denied) {
    return denied;
  }

  const { id } = await params;

  if (!UUID_RE.test(id)) {
    return fail(
      "Report not found.",
      404
    );
  }

  try {
    const sql = db();

    const rows = await sql<ReportRow[]>`
      SELECT
        r.public_reference,

        r.result,

        r.meta ->> 'level'
          AS level,

        r.meta ->> 'applyingTo'
          AS market,

        r.created_at

      FROM public.report_requests rr

      JOIN public.reports r
        ON r.id = rr.report_id

      WHERE rr.id = ${id}::uuid

        AND r.expires_at > now()

      LIMIT 1
    `;

    const row = rows[0];

    if (!row) {
      return fail(
        "Report not found or expired.",
        404
      );
    }

    if (
      !isReportPublicReference(
        row.public_reference
      )
    ) {
      return fail(
        "Invalid report reference.",
        500
      );
    }

    const report =
      createReportPresentation(
        row.result
      );

    const pdf =
      await generateReportPdf({
        publicReference:
          row.public_reference,

        level:
          row.level,

        market:
          row.market,

        createdAt:
          row.created_at,

        report,
      });

    if (
      pdf.length === 0 ||
      pdf.subarray(0, 5)
        .toString("ascii") !== "%PDF-"
    ) {
      throw new Error(
        "Invalid generated PDF."
      );
    }

    const filename =
      `Posting-Global-${row.public_reference}.pdf`;

    return new Response(
      new Uint8Array(pdf),
      {
        status: 200,

        headers: {
          ...adminResponseHeaders(),

          "Content-Type":
            "application/pdf",

          "Content-Disposition":
            `attachment; filename="${filename}"`,

          "Content-Length":
            String(pdf.length),
        },
      }
    );

  } catch (error) {
    console.error(
      "[report-pdf] PDF generation failed.",

      error instanceof Error
        ? error.name
        : "UnknownError"
    );

    return fail(
      "Unable to generate the report PDF. Please try again.",
      500
    );
  }
}