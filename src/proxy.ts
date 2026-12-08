import {
  NextResponse,
  type NextRequest,
} from "next/server";

import {
  isAdminAuthorized,
  isAdminPath,
  adminResponseHeaders,
  adminUnauthorized,
} from "@/lib/admin-auth";

import {
  checkAdminFailure,
} from "@/lib/admin-rate-limit";

export async function proxy(
  req: NextRequest
) {
  const { pathname } = req.nextUrl;

  if (isAdminPath(pathname)) {
    const authorization =
      req.headers.get("authorization");

    if (
      !isAdminAuthorized(authorization)
    ) {
      if (authorization !== null) {
        const status =
          await checkAdminFailure(req);

        if (status === "limited") {
          return new NextResponse(
            "Too many login attempts. Please try again later.",
            {
              status: 429,

              headers: {
                ...adminResponseHeaders(),

                "Retry-After": "900",
              },
            }
          );
        }

        if (status === "unavailable") {
          return new NextResponse(
            "Admin authentication temporarily unavailable.",
            {
              status: 503,

              headers:
                adminResponseHeaders(),
            }
          );
        }
      }

      return adminUnauthorized();
    }

    const response =
      NextResponse.next();

    for (
      const [name, value] of
      Object.entries(
        adminResponseHeaders()
      )
    ) {
      response.headers.set(
        name,
        value
      );
    }

    return response;
  }

  // Preserve existing country detection.

  const response =
    NextResponse.next();

  if (req.cookies.get("country")) {
    return response;
  }

  const detected =
    req.headers.get(
      "x-vercel-ip-country"
    );

  const country =
    detected === "AE"
      ? "AE"
      : "IN";

  response.cookies.set(
    "country",
    country,
    {
      path: "/",
      maxAge:
        60 * 60 * 24 * 365,
    }
  );

  return response;
}

export const config = {
  matcher: [
    "/api/admin/:path*",
    "/((?!_next|api|favicon.ico).*)",
  ],
};