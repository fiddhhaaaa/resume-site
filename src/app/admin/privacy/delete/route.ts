import { NextResponse } from "next/server";

import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import { allow } from "@/lib/rate-limit";

import {
  deleteCustomerData,
} from "@/lib/privacy-delete";

import {
  PrivacyPreviewError,
} from "@/lib/privacy-preview";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------


const MAX_BODY_BYTES = 16384;

// --------------------------------------------------
// SECURE RESPONSE
// --------------------------------------------------

function reply(
  body: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(body, {
    status,

    headers: {
      ...adminResponseHeaders,

      "Cache-Control":
        "private, no-store, max-age=0",

      "Referrer-Policy":
        "no-referrer",

      "X-Content-Type-Options":
        "nosniff",

      "X-Robots-Tag":
        "noindex, nofollow",
    },
  });
}

// --------------------------------------------------
// DELETION FEATURE FLAG
// --------------------------------------------------

function isPrivacyDeletionEnabled(): boolean {
  return (
    process.env.PRIVACY_DELETION_ENABLED ===
    "true"
  );
}

// --------------------------------------------------
// READ BOUNDED JSON REQUEST
// --------------------------------------------------

async function readRequestBody(
  req: Request
): Promise<unknown> {
  const contentType = (
    req.headers.get("content-type") ?? ""
  )
    .split(";")[0]
    .trim()
    .toLowerCase();

  if (contentType !== "application/json") {
    throw new PrivacyPreviewError(
      "INVALID_CONTENT_TYPE",
      "An application/json request is required.",
      415
    );
  }

  const contentLength =
    req.headers.get("content-length");

  if (contentLength !== null) {
    if (
      !/^\d+$/.test(contentLength) ||
      !Number.isSafeInteger(
        Number(contentLength)
      )
    ) {
      throw new PrivacyPreviewError(
        "INVALID_CONTENT_LENGTH",
        "Invalid request size.",
        400
      );
    }

    if (
      Number(contentLength) >
      MAX_BODY_BYTES
    ) {
      throw new PrivacyPreviewError(
        "REQUEST_TOO_LARGE",
        "The request is too large.",
        413
      );
    }
  }

  if (!req.body) {
    throw new PrivacyPreviewError(
      "EMPTY_REQUEST",
      "A request body is required.",
      400
    );
  }

  const reader =
    req.body.getReader();

  const chunks: Uint8Array[] = [];

  let totalBytes = 0;

  try {
    while (true) {
      const {
        done,
        value,
      } = await reader.read();

      if (done) {
        break;
      }

      if (!value) {
        continue;
      }

      totalBytes += value.byteLength;

      if (totalBytes > MAX_BODY_BYTES) {
        await reader.cancel().catch(
          () => undefined
        );

        throw new PrivacyPreviewError(
          "REQUEST_TOO_LARGE",
          "The request is too large.",
          413
        );
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    throw new PrivacyPreviewError(
      "EMPTY_REQUEST",
      "A request body is required.",
      400
    );
  }

  try {
    const text = Buffer.concat(
      chunks
    ).toString("utf8");

    return JSON.parse(text) as unknown;
  } catch {
    throw new PrivacyPreviewError(
      "INVALID_JSON",
      "The request contains invalid JSON.",
      400
    );
  }
}

// --------------------------------------------------
// ADMIN PRIVACY DELETION ENDPOINT
// --------------------------------------------------

export async function POST(
  req: Request
) {
  // ----------------------------------------------
  // ADMIN AUTHENTICATION AND ORIGIN VALIDATION
  // ----------------------------------------------

  const denied =
    guardAdminApi(req);

  if (denied) {
    return denied;
  }

  // ----------------------------------------------
  // FEATURE FLAG
  // ----------------------------------------------

  if (!isPrivacyDeletionEnabled()) {
    return reply(
      {
        ok: false,

        code: "PRIVACY_DELETION_DISABLED",

        error:
          "Customer privacy deletion is currently disabled.",
      },
      503
    );
  }

  try {
    // --------------------------------------------
    // STRICT RATE LIMIT
    // --------------------------------------------

    const permitted = await allow(
      req,
      "admin-privacy-delete",
      10,
      3600,
      {
        failClosed: true,
      }
    );

    if (!permitted) {
      return reply(
        {
          ok: false,

          code: "RATE_LIMITED",

          error:
            "Too many privacy deletion requests. Try again later.",
        },
        429
      );
    }

    // --------------------------------------------
    // READ REQUEST
    // --------------------------------------------

    const body =
      await readRequestBody(req);

    // --------------------------------------------
    // EXECUTE TRANSACTIONAL DELETION
    // --------------------------------------------

    const result =
      await deleteCustomerData(body);

    // --------------------------------------------
    // SUCCESS RESPONSE
    // --------------------------------------------

    return reply({
      ok: true,

      message:
        "The selected privacy records have been processed successfully.",

      result,
    });
  } catch (error) {
    // --------------------------------------------
    // EXPECTED VALIDATION ERRORS
    // --------------------------------------------

    if (
      error instanceof PrivacyPreviewError
    ) {
      return reply(
        {
          ok: false,

          code: error.code,

          error: error.message,
        },
        error.status
      );
    }

    // --------------------------------------------
    // DATABASE CONCURRENCY ERRORS
    // --------------------------------------------

    const databaseCode =
      error &&
      typeof error === "object" &&
      "code" in error &&
      typeof error.code === "string"
        ? error.code
        : null;

    if (
      databaseCode === "55P03" ||
      databaseCode === "40P01" ||
      databaseCode === "40001" ||
      databaseCode === "57014"
    ) {
      return reply(
        {
          ok: false,

          code: "PRIVACY_TRANSACTION_CONFLICT",

          error:
            "The privacy operation could not complete. Generate a fresh preview before trying again.",
        },
        409
      );
    }

    // --------------------------------------------
    // UNEXPECTED ERRORS
    // --------------------------------------------

    // Never log customer identifiers,
    // selected record IDs, review tokens,
    // SQL queries or personal information.

    console.error(
      "[admin-privacy-delete] Privacy operation failed."
    );

    return reply(
      {
        ok: false,

        code: "PRIVACY_DELETION_FAILED",

        error:
          "Unable to confirm the privacy operation. Verify the current records using a fresh preview before retrying.",
      },
      503
    );
  }
}