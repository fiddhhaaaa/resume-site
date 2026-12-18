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

function isPrivatePage(
  pathname: string
): boolean {
  return (
    pathname === "/order" ||
    pathname.startsWith("/order/") ||
    pathname === "/report" ||
    pathname.startsWith("/report/")
  );
}

export async function proxy(
  req: NextRequest
) {
  const { pathname } = req.nextUrl;

  // Preserve administrator authentication.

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

  const response =
    NextResponse.next();

  // Prevent indexing of private customer pages.

  if (isPrivatePage(pathname)) {
    response.headers.set(
      "X-Robots-Tag",
      "noindex, nofollow, noarchive"
    );

    response.headers.set(
      "Cache-Control",
      "private, no-store, max-age=0"
    );

    response.headers.set(
      "Referrer-Policy",
      "no-referrer"
    );
  }

  // Preserve existing country detection.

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
    "/((?!_next|api|favicon.ico|robots\\.txt|sitemap\\.xml).*)",
  ],
};