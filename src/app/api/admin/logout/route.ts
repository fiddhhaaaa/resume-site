import { NextResponse } from "next/server";

import {
  adminResponseHeaders,
  guardAdminApi,
} from "@/lib/admin-auth";

import {
  ADMIN_SESSION_COOKIE,
  adminSessionCookieOptions,
} from "@/lib/admin-session";

export async function POST(req: Request) {
  const denied = guardAdminApi(req);

  if (denied) {
    return denied;
  }

  const response = NextResponse.json(
    { ok: true },
    {
      headers: adminResponseHeaders(),
    }
  );

  response.cookies.set(
    ADMIN_SESSION_COOKIE,
    "",
    {
      ...adminSessionCookieOptions(),
      maxAge: 0,
      expires: new Date(0),
    }
  );

  return response;
}