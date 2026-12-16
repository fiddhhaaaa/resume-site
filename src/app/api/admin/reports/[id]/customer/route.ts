
import { NextResponse } from "next/server";

import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import {
  saveReportCustomer,
  CustomerManagementError,
} from "@/lib/admin/customers";

// --------------------------------------------------
// Configuration
// --------------------------------------------------

const MAX_BODY_BYTES = 8192;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

// --------------------------------------------------
// Secure error responses
// --------------------------------------------------

function fail(
  error: string,
  status: number,
  code = "CUSTOMER_ERROR"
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
// Save customer details
// --------------------------------------------------

export async function POST(
  req: Request,
  context: RouteContext
) {
  // Authenticate the executive and validate
  // the request origin before processing.

  const denied = guardAdminApi(req);

  if (denied) {
    return denied;
  }

  try {
    // Validate the report request ID.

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

    // Reject oversized requests.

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

    // Read the request with a strict size limit.
    //
    // Do not rely exclusively on Content-Length.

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

    // Parse and validate the JSON body.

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
          "Invalid customer details.",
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

    // Explicitly allow only supported fields.
    //
    // The client cannot supply payment status,
    // marketing consent or verification timestamps.

    const allowedFields = new Set([
      "name",
      "phoneNumber",
      "billingCountry",
      "expectedBillingCountry",
      "confirmBillingCountryChange",
      "notes",
      "confirmContact",
      "confirmExistingCustomer",
    ]);

    for (const field of Object.keys(body)) {
      if (!allowedFields.has(field)) {
        return fail(
          "Unsupported customer field.",
          400,
          "UNSUPPORTED_FIELD"
        );
      }
    }

    // Require explicit confirmation that
    // an actual WhatsApp conversation occurred.
    //
    // A WhatsApp redirect alone is not
    // sufficient evidence of customer contact.

    if (body.confirmContact !== true) {
      return fail(
        "Confirm that you have received the customer's WhatsApp message before saving their details.",
        400,
        "CONTACT_CONFIRMATION_REQUIRED"
      );
    }

    // Validate the optional existing-customer
    // confirmation flag.

    if (
      body.confirmExistingCustomer !==
        undefined &&
      typeof body.confirmExistingCustomer !==
        "boolean"
    ) {
      return fail(
        "Invalid customer confirmation.",
        400,
        "INVALID_CUSTOMER_CONFIRMATION"
      );
    }

    if (
      body.expectedBillingCountry !== null &&
      body.expectedBillingCountry !== "IN" &&
      body.expectedBillingCountry !== "AE"
    ) {
      return fail(
        "Refresh the page to confirm the original billing country.",
        400,
        "INVALID_EXPECTED_BILLING_COUNTRY"
      );
    }

    if (
      body.confirmBillingCountryChange !== undefined &&
      typeof body.confirmBillingCountryChange !== "boolean"
    ) {
      return fail(
        "Invalid billing country confirmation.",
        400,
        "INVALID_BILLING_COUNTRY_CONFIRMATION"
      );
    }

    // Save the customer and link the report.
    //
    // Validation, duplicate protection and
    // database updates are handled centrally.

    const result =
      await saveReportCustomer({
        requestId: id,

        name: body.name,

        phoneNumber:
          body.phoneNumber,

        billingCountry:
          body.billingCountry,

        expectedBillingCountry:
          body.expectedBillingCountry,

        confirmBillingCountryChange:
          body.confirmBillingCountryChange,

        notes: body.notes,

        confirmExistingCustomer:
          body.confirmExistingCustomer,
      });

    // Return only the information required
    // by the authenticated admin interface.

    return NextResponse.json(
      {
        ok: true,

        message:
          "Customer details saved successfully.",

        customer: {
          id: result.customerId,
          name: result.name,
          phoneNumber:
            result.phoneNumber,
          billingCountry:
            result.billingCountry,
          existingCustomer:
            result.existingCustomer,
        },

        request: {
          id: result.requestId,
          status: result.status,
        },
      },
      {
        status: 200,
        headers: adminResponseHeaders(),
      }
    );
  } catch (error) {
    // Return safe, expected validation
    // and customer conflict messages.

    if (
      error instanceof
      CustomerManagementError
    ) {
      return fail(
        error.message,
        error.status,
        error.code
      );
    }

    // Never expose database errors,
    // phone numbers or customer details
    // in application logs.

    console.error(
      "Admin customer update failed."
    );

    return fail(
      "Unable to save customer details. Please try again.",
      503,
      "CUSTOMER_SERVICE_UNAVAILABLE"
    );
  }
}
