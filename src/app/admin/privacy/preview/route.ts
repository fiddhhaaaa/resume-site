import { NextResponse } from "next/server";

import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import { allow } from "@/lib/rate-limit";

import {
  previewCustomerData,
  PrivacyPreviewError,
} from "@/lib/privacy-preview";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------


const MAX_BODY_BYTES = 2048;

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
// VALIDATE REQUEST STRUCTURE
// --------------------------------------------------

function validateRequest(
  input: unknown
): {
  type: unknown;
  value: unknown;
} {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    throw new PrivacyPreviewError(
      "INVALID_REQUEST",
      "Provide a valid customer identifier.",
      400
    );
  }

  const candidate =
    input as Record<string, unknown>;

  const allowedFields = new Set([
    "type",
    "value",
  ]);

  for (const key of Object.keys(candidate)) {
    if (!allowedFields.has(key)) {
      throw new PrivacyPreviewError(
        "UNKNOWN_REQUEST_FIELD",
        "An unsupported request field was supplied.",
        400
      );
    }
  }

  return {
    type: candidate.type,
    value: candidate.value,
  };
}

// --------------------------------------------------
// ADMIN PRIVACY PREVIEW ENDPOINT
// --------------------------------------------------

export async function POST(
  req: Request
) {
  const denied =
    guardAdminApi(req);

  if (denied) {
    return denied;
  }

  try {
    // --------------------------------------------
    // RATE LIMIT
    // --------------------------------------------

    const permitted = await allow(
      req,
      "admin-privacy-preview",
      30,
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
            "Too many privacy preview requests. Try again later.",
        },
        429
      );
    }

    // --------------------------------------------
    // VALIDATE REQUEST
    // --------------------------------------------

    const body =
      await readRequestBody(req);

    const identifier =
      validateRequest(body);

    // --------------------------------------------
    // GENERATE READ-ONLY PREVIEW
    // --------------------------------------------

    const preview =
      await previewCustomerData(
        identifier
      );

    return reply({
      ok: true,
      preview,
    });
  } catch (error) {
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

    // Never log customer identifiers,
    // review tokens, database queries
    // or personal information.

    console.error(
      "[admin-privacy-preview] Preview generation failed."
    );

    return reply(
      {
        ok: false,

        code: "PREVIEW_UNAVAILABLE",

        error:
          "Unable to generate the privacy preview. Please try again.",
      },
      503
    );
  }
}