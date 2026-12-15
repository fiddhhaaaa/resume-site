import { NextResponse } from "next/server";

import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import { allow } from "@/lib/rate-limit";

import {
  createReportPrepaidService,
  createReportPayAfterService,
  ReportServiceError,
} from "@/lib/admin/report-services";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_BODY_BYTES = 4096;

const ALLOWED_FIELDS = new Set([
  "paymentOption",
  "confirmCustomerAcceptance",
  "confirmTerms",
  "confirmedAmount",
]);

function respond(
  body: Record<string, unknown>,
  status: number
) {
  return NextResponse.json(body, {
    status,
    headers: adminResponseHeaders(),
  });
}

async function readBody(
  req: Request
): Promise<Record<string, unknown>> {
  const contentType =
    req.headers.get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();

  if (contentType !== "application/json") {
    throw new ReportServiceError(
      "Content-Type must be application/json.",
      415
    );
  }

  const contentLength =
    req.headers.get("content-length");

  if (
    contentLength !== null &&
    (
      !/^\d+$/.test(contentLength) ||
      Number(contentLength) > MAX_BODY_BYTES
    )
  ) {
    throw new ReportServiceError(
      "Request body is too large.",
      413
    );
  }

  if (!req.body) {
    throw new ReportServiceError(
      "Request body is required."
    );
  }

  const reader = req.body.getReader();

  const decoder = new TextDecoder(
    "utf-8",
    { fatal: true }
  );

  let totalBytes = 0;
  let raw = "";

  try {
    while (true) {
      const { done, value } =
        await reader.read();

      if (done) {
        break;
      }

      totalBytes += value.byteLength;

      if (totalBytes > MAX_BODY_BYTES) {
        throw new ReportServiceError(
          "Request body is too large.",
          413
        );
      }

      raw += decoder.decode(value, {
        stream: true,
      });
    }

    raw += decoder.decode();
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      // Preserve the original error.
    }

    if (error instanceof ReportServiceError) {
      throw error;
    }

    throw new ReportServiceError(
      "Invalid request body."
    );
  } finally {
    reader.releaseLock();
  }

  let body: unknown;

  try {
    body = JSON.parse(raw);
  } catch {
    throw new ReportServiceError(
      "Invalid JSON request."
    );
  }

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    throw new ReportServiceError(
      "Invalid request body."
    );
  }

  const fields = Object.keys(body);

  if (
    fields.length !== ALLOWED_FIELDS.size ||
    fields.some(
      (field) => !ALLOWED_FIELDS.has(field)
    )
  ) {
    throw new ReportServiceError(
      "Unexpected or missing request fields."
    );
  }

  return body as Record<string, unknown>;
}

export async function POST(
  req: Request,
  context: {
    params: Promise<{ id: string }>;
  }
) {
  // Authenticate before processing any
  // customer or payment information.

  const denied = guardAdminApi(req);

  if (denied) {
    return denied;
  }

  try {
    const { id } = await context.params;

    if (!UUID_RE.test(id)) {
      return respond(
        {
          ok: false,
          error: "Invalid report request.",
        },
        400
      );
    }

    // Require the configured website origin.

    const siteUrl = process.env.SITE_URL;

    if (!siteUrl) {
      return respond(
        {
          ok: false,
          error: "Service configuration is unavailable.",
        },
        503
      );
    }

    const expectedOrigin =
      new URL(siteUrl).origin;

    if (
      req.headers.get("origin") !==
      expectedOrigin
    ) {
      return respond(
        {
          ok: false,
          error: "Invalid request origin.",
        },
        403
      );
    }

    // Fail closed if rate limiting is unavailable.

    const allowed = await allow(
      req,
      "admin-report-service",
      30,
      3600,
      { failClosed: true }
    );

    if (!allowed) {
      return respond(
        {
          ok: false,
          error: "Too many requests. Try again later.",
        },
        429
      );
    }

    const body = await readBody(req);

    const paymentOption =
      body.paymentOption;

    if (
      paymentOption !== "prepaid" &&
      paymentOption !== "pay_after"
    ) {
      throw new ReportServiceError(
        "Invalid payment option."
      );
    }

    if (
      body.confirmCustomerAcceptance !== true ||
      body.confirmTerms !== true
    ) {
      throw new ReportServiceError(
        "Customer acceptance and terms confirmation are required."
      );
    }

    const amount = body.confirmedAmount;

    if (
      typeof amount !== "number" ||
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      amount > 2147483647
    ) {
      throw new ReportServiceError(
        "Invalid confirmed amount."
      );
    }

    const input = {
      requestId: id,

      confirmCustomerAcceptance: true,

      confirmTerms: true,

      confirmedAmount: amount,
    };

    // PREPAID WORKFLOW

    if (paymentOption === "prepaid") {
      const result =
        await createReportPrepaidService(
          input
        );

      return respond(
        result,
        result.reused ? 200 : 201
      );
    }

    // PAY-AFTER WORKFLOW

    const result =
      await createReportPayAfterService(
        input
      );

    return respond(result, 201);
  } catch (error) {
    if (error instanceof ReportServiceError) {
      return respond(
        {
          ok: false,
          error: error.message,
          code: error.code,
        },
        error.status
      );
    }

    // Never expose database errors,
    // customer information or gateway secrets.

    console.error(
      "Admin report service operation failed."
    );

    return respond(
      {
        ok: false,

        error:
          "Unable to complete the service operation. Refresh the report before trying again.",

        code: "SERVICE_OPERATION_FAILED",
      },
      503
    );
  }
}