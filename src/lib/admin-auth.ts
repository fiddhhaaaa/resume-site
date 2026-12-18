import {
  createHash,
  timingSafeEqual,
} from "node:crypto";

import {
  readAdminSessionCookie,
  verifyAdminSession,
} from "@/lib/admin-session";

function safeEqual(
  a: string,
  b: string
): boolean {
  const first = createHash("sha256")
    .update(a, "utf8")
    .digest();

  const second = createHash("sha256")
    .update(b, "utf8")
    .digest();

  return timingSafeEqual(first, second);
}

export function verifyAdminCredentials(
  username: string,
  password: string
): boolean {
  const expectedUser = process.env.ADMIN_USER;
  const expectedPassword =
    process.env.ADMIN_PASSWORD;

  if (
    !expectedUser ||
    !expectedPassword ||
    typeof username !== "string" ||
    typeof password !== "string" ||
    username.length > 256 ||
    password.length > 1024
  ) {
    return false;
  }

  const userOk = safeEqual(
    username,
    expectedUser
  );

  const passwordOk = safeEqual(
    password,
    expectedPassword
  );

  return userOk && passwordOk;
}

export function isAdminAuthorized(
  cookieHeader: string | null
): boolean {
  return verifyAdminSession(
    readAdminSessionCookie(cookieHeader)
  );
}

export function adminResponseHeaders():
  Record<string, string> {
  return {
    "Cache-Control":
      "private, no-store, max-age=0",

    "X-Robots-Tag":
      "noindex, nofollow, noarchive",

    "Referrer-Policy":
      "no-referrer",

    "X-Content-Type-Options":
      "nosniff",

    "X-Frame-Options":
      "DENY",
  };
}

export function adminUnauthorized(): Response {
  return new Response("Unauthorized", {
    status: 401,
    headers: adminResponseHeaders(),
  });
}

export function isAdminPath(
  pathname: string
): boolean {
  return (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/api/admin" ||
    pathname.startsWith("/api/admin/")
  );
}

export function isTrustedAdminOrigin(
  req: Request
): boolean {
  const origin = req.headers.get("origin");

  if (!origin) {
    return false;
  }

  const allowed = new Set<string>();

  try {
    if (process.env.SITE_URL) {
      allowed.add(
        new URL(process.env.SITE_URL).origin
      );
    }
  } catch {
    return false;
  }

  if (
    process.env.VERCEL_ENV === "preview" &&
    process.env.VERCEL_URL
  ) {
    try {
      allowed.add(
        new URL(
          `https://${process.env.VERCEL_URL}`
        ).origin
      );
    } catch {
      return false;
    }
  }

  if (
    process.env.NODE_ENV === "development" &&
    !process.env.VERCEL_ENV
  ) {
    allowed.add("http://localhost:3000");
    allowed.add("http://127.0.0.1:3000");
  }

  return allowed.has(origin);
}

export function guardAdminApi(
  req: Request
): Response | null {
  if (
    !isAdminAuthorized(
      req.headers.get("cookie")
    )
  ) {
    return adminUnauthorized();
  }

  const safeMethods = [
    "GET",
    "HEAD",
    "OPTIONS",
  ];

  if (
    !safeMethods.includes(
      req.method.toUpperCase()
    ) &&
    !isTrustedAdminOrigin(req)
  ) {
    return new Response("Forbidden", {
      status: 403,
      headers: adminResponseHeaders(),
    });
  }

  return null;
}