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

function applyAdminHeaders(
  response: NextResponse
): NextResponse {
  for (const [name, value] of Object.entries(
    adminResponseHeaders()
  )) {
    response.headers.set(name, value);
  }

  return response;
}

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

  // Preserve existing admin authentication.

  if (isAdminPath(pathname)) {
    const authorized = isAdminAuthorized(
      req.headers.get("cookie")
    );

    if (pathname === "/admin/login") {
      if (authorized) {
        const url = req.nextUrl.clone();

        url.pathname = "/admin";
        url.search = "";

        return applyAdminHeaders(
          NextResponse.redirect(url)
        );
      }

      return applyAdminHeaders(
        NextResponse.next()
      );
    }

    if (
      pathname === "/api/admin/login" &&
      req.method === "POST"
    ) {
      return applyAdminHeaders(
        NextResponse.next()
      );
    }

    if (!authorized) {
      if (
        pathname === "/api/admin" ||
        pathname.startsWith("/api/admin/") ||
        !["GET", "HEAD"].includes(req.method)
      ) {
        return adminUnauthorized();
      }

      const url = req.nextUrl.clone();

      url.pathname = "/admin/login";
      url.search = "";

      return applyAdminHeaders(
        NextResponse.redirect(url)
      );
    }

    return applyAdminHeaders(
      NextResponse.next()
    );
  }

  const response = NextResponse.next();

  // Preserve private customer page protection.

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

  // Prevent shared caching of regional pricing.

  if (pathname === "/pricing") {
    response.headers.set(
      "Cache-Control",
      "private, no-store, max-age=0"
    );

    response.headers.set(
      "CDN-Cache-Control",
      "no-store"
    );

    response.headers.set(
      "Vercel-CDN-Cache-Control",
      "no-store"
    );
  }

  // Remove the obsolete manually selected country.
  // Regional pricing now uses trusted server-side
  // visitor country detection.

  if (req.cookies.has("country")) {
    response.cookies.set("country", "", {
      path: "/",
      maxAge: 0,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  }

  return response;
}

export const config = {
  matcher: [
    "/api/admin/:path*",
    "/((?!_next|api|favicon.ico|robots\\.txt|sitemap\\.xml).*)",
  ],
};