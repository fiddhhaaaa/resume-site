import { NextResponse } from "next/server";

import {
  adminResponseHeaders,
  isTrustedAdminOrigin,
  verifyAdminCredentials,
} from "@/lib/admin-auth";

import {
  ADMIN_SESSION_COOKIE,
  adminSessionCookieOptions,
  createAdminSession,
  isAdminSessionConfigured,
} from "@/lib/admin-session";

import {
  checkAdminFailure,
} from "@/lib/admin-rate-limit";

function errorResponse(
  message: string,
  status: number
) {
  return NextResponse.json(
    { error: message },
    {
      status,
      headers: {
        ...adminResponseHeaders(),
        ...(status === 429
          ? { "Retry-After": "900" }
          : {}),
      },
    }
  );
}

async function readLoginBody(
  req: Request
): Promise<unknown> {
  const MAX_BYTES = 8192;

  const declaredLength = Number(
    req.headers.get("content-length") ?? 0
  );

  if (
    !Number.isFinite(declaredLength) ||
    declaredLength < 0 ||
    declaredLength > MAX_BYTES ||
    !req.body
  ) {
    throw new Error("Invalid request size.");
  }

  const reader = req.body.getReader();

  const chunks: Uint8Array[] = [];

  let total = 0;

  try {
    while (true) {
      const { done, value } =
        await reader.read();

      if (done) {
        break;
      }

      total += value.byteLength;

      if (total > MAX_BYTES) {
        await reader.cancel();

        throw new Error(
          "Invalid request size."
        );
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = Buffer.concat(chunks);

  return JSON.parse(
    new TextDecoder("utf-8", {
      fatal: true,
    }).decode(body)
  );
}

export async function POST(req: Request) {
  if (!isTrustedAdminOrigin(req)) {
    return errorResponse("Forbidden.", 403);
  }

  if (!isAdminSessionConfigured()) {
    return errorResponse(
      "Login temporarily unavailable.",
      503
    );
  }

  const contentType =
    req.headers.get("content-type") ?? "";

  if (
    contentType
      .split(";")[0]
      .trim()
      .toLowerCase() !== "application/json"
  ) {
    return errorResponse(
      "Invalid request.",
      415
    );
  }

  // Count login attempts before checking credentials.
  // Fail closed if the rate limiter is unavailable.

  const limit = await checkAdminFailure(req);

  if (limit === "limited") {
    return errorResponse(
      "Too many login attempts. Try again in 15 minutes.",
      429
    );
  }

  if (limit === "unavailable") {
    return errorResponse(
      "Login temporarily unavailable.",
      503
    );
  }

  let body: unknown;

  try {
    body = await readLoginBody(req);
  } catch {
    return errorResponse(
      "Invalid login request.",
      400
    );
  }

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    return errorResponse(
      "Invalid login request.",
      400
    );
  }

  const { username, password } = body as {
    username?: unknown;
    password?: unknown;
  };

  if (
    typeof username !== "string" ||
    typeof password !== "string" ||
    !verifyAdminCredentials(
      username,
      password
    )
  ) {
    return errorResponse(
      "Incorrect username or password.",
      401
    );
  }

  try {
    const token = createAdminSession();

    const response = NextResponse.json(
      { ok: true },
      {
        headers: adminResponseHeaders(),
      }
    );

    response.cookies.set(
      ADMIN_SESSION_COOKIE,
      token,
      adminSessionCookieOptions()
    );

    return response;
  } catch {
    return errorResponse(
      "Login temporarily unavailable.",
      503
    );
  }
}