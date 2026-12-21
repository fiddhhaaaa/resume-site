import { detectVisitorCountry } from "@/lib/visitor-country";

import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { allow } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";
import { RETENTION } from "@/config/retention";

import {
  createReportWhatsAppLink,
} from "@/lib/whatsapp";

import type { CountryCode } from "@/config/prices";

const CLAIM_ID_RE = /^[A-Za-z0-9_-]{32}$/;

const MAX_BODY_BYTES = 4096;

type ReportRow = {
  id: string;
  public_reference: string;
};

type ExistingRequestRow = {
  billing_country: CountryCode | null;
};

function fail(
  error: string,
  status: number
) {
  return NextResponse.json(
    { error },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function POST(req: Request) {
  try {
    // Protect the endpoint against abuse.

    const allowed = await allow(
      req,
      "report-request",
      10,
      3600,
      { failClosed: true }
    );

    if (!allowed) {
      return fail(
        "Too many requests or temporary service unavailability. Please try again later.",
        429
      );
    }

    // Validate the request body.

    const contentType =
      req.headers.get("content-type") ?? "";

    if (
      !contentType
        .toLowerCase()
        .startsWith("application/json")
    ) {
      return fail(
        "Invalid request format.",
        415
      );
    }

    const contentLength = Number(
      req.headers.get("content-length") ?? 0
    );

    if (contentLength > MAX_BODY_BYTES) {
      return fail(
        "Request is too large.",
        413
      );
    }

    let body: Record<string, unknown>;

    try {
      const raw = await req.text();

      if (
        Buffer.byteLength(raw, "utf8") >
        MAX_BODY_BYTES
      ) {
        return fail(
          "Request is too large.",
          413
        );
      }

      const parsed: unknown =
        JSON.parse(raw);

      if (
        !parsed ||
        typeof parsed !== "object" ||
        Array.isArray(parsed)
      ) {
        return fail(
          "Invalid request.",
          400
        );
      }

      body = parsed as Record<
        string,
        unknown
      >;

    } catch {
      return fail(
        "Invalid request.",
        400
      );
    }

    const claimId =
      typeof body.claimId === "string"
        ? body.claimId.trim()
        : "";

    if (!CLAIM_ID_RE.test(claimId)) {
      return fail(
        "Invalid report request.",
        400
      );
    }

    // Billing country is independent of
    // the selected target job market.

    const billingCountry =
      detectVisitorCountry(req.headers);

    if (!billingCountry) {
      return fail(
        "WhatsApp report delivery is not available in your current location. Please contact our team.",
        403
      );
    }

    // Verify Cloudflare Turnstile.

    const verified =
      await verifyTurnstile(
        body.turnstileToken
      );

    if (!verified) {
      return fail(
        "Security verification failed. Please try again.",
        403
      );
    }

    const sql = db();

    const response = await sql.begin(
      async (tx) => {
        // Lock the report to prevent
        // conflicting request updates.

        const reports = await tx<
          ReportRow[]
        >`
          SELECT
            id,
            public_reference
          FROM public.reports
          WHERE claim_id = ${claimId}
            AND expires_at > now()
          FOR UPDATE
        `;

        const report = reports[0];

        if (!report) {
          return null;
        }

        // Preserve the country associated
        // with an existing report request.

        const existingRequests = await tx<
          ExistingRequestRow[]
        >`
          SELECT billing_country
          FROM public.report_requests
          WHERE report_id = ${report.id}
          FOR UPDATE
        `;

        const existingCountry =
          existingRequests[0]?.billing_country;

        const routingCountry =
          existingCountry ?? billingCountry;

        if (
          routingCountry !== "IN" &&
          routingCountry !== "AE"
        ) {
          throw new Error(
            "Invalid report routing country."
          );
        }

        // Validate country-specific WhatsApp
        // configuration before saving.

        const whatsappUrl =
          createReportWhatsAppLink({
            publicReference:
              report.public_reference,
            country: routingCountry,
          });

        // Save one request per ATS report.
        // Repeated attempts preserve its status.

        await tx`
          INSERT INTO public.report_requests (
            report_id,
            billing_country,
            status,
            redirect_count,
            whatsapp_redirected_at,
            created_at,
            updated_at
          )
          VALUES (
            ${report.id},
            ${routingCountry},
            'requested',
            1,
            now(),
            now(),
            now()
          )
          ON CONFLICT (report_id)
          DO UPDATE SET
            billing_country = COALESCE(
              report_requests.billing_country,
              EXCLUDED.billing_country
            ),
            redirect_count =
              report_requests.redirect_count + 1,
            whatsapp_redirected_at = now(),
            updated_at = now()
        `;

        // Extend retention from the first
        // report request without shortening
        // the existing expiration date.

        await tx`
          UPDATE public.reports AS r
          SET expires_at = GREATEST(
            r.expires_at,
            rr.created_at +
              ${RETENTION.whatsappReportDays}
              * interval '1 day'
          )
          FROM public.report_requests AS rr
          WHERE r.id = ${report.id}
            AND rr.report_id = r.id
        `;

        return {
          publicReference:
            report.public_reference,
          whatsappUrl,
        };
      }
    );

    if (!response) {
      return fail(
        "Your report has expired or could not be found. Please check your resume again.",
        404
      );
    }

    // Return public information only.

    return NextResponse.json(
      {
        ok: true,
        publicReference:
          response.publicReference,
        whatsappUrl:
          response.whatsappUrl,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );

  } catch {
    console.error(
      "WhatsApp report request failed."
    );

    return fail(
      "Unable to prepare your WhatsApp request. Please try again.",
      503
    );
  }
}
