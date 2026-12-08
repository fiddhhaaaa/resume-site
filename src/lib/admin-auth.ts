import {
  createHash,
  timingSafeEqual,
} from "node:crypto";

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

export function isAdminAuthorized(
  authHeader: string | null
): boolean {
  const user = process.env.ADMIN_USER;
  const pass = process.env.ADMIN_PASSWORD;

  if (!user || !pass) {
    return false;
  }

  if (
    !authHeader ||
    authHeader.length > 4096
  ) {
    return false;
  }

  const match =
    /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(
      authHeader
    );

  if (!match) {
    return false;
  }

  let decoded: string;

  try {
    const binary = atob(match[1]);

    const bytes = Uint8Array.from(
      binary,
      (character) =>
        character.charCodeAt(0)
    );

    decoded = new TextDecoder(
      "utf-8",
      { fatal: true }
    ).decode(bytes);
  } catch {
    return false;
  }

  const separator = decoded.indexOf(":");

  if (separator === -1) {
    return false;
  }

  const suppliedUser =
    decoded.slice(0, separator);

  const suppliedPassword =
    decoded.slice(separator + 1);

  const userOk =
    safeEqual(suppliedUser, user);

  const passwordOk =
    safeEqual(suppliedPassword, pass);

  return userOk && passwordOk;
}

export function adminResponseHeaders():
  Record<string, string> {
  return {
    "Cache-Control":
      "private, no-store, max-age=0",

    "X-Robots-Tag":
      "noindex, nofollow",

    "Referrer-Policy":
      "no-referrer",

    "X-Content-Type-Options":
      "nosniff",
  };
}

export function adminUnauthorized():
  Response {
  return new Response(
    "Unauthorized",
    {
      status: 401,

      headers: {
        ...adminResponseHeaders(),

        "WWW-Authenticate":
          'Basic realm="Admin", charset="UTF-8"',
      },
    }
  );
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

export function guardAdminApi(
  req: Request
): Response | null {
  if (
    !isAdminAuthorized(
      req.headers.get("authorization")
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
    )
  ) {
    const origin =
      req.headers.get("origin");

    let expectedOrigin: string;

    try {
      expectedOrigin = new URL(
        process.env.SITE_URL ?? ""
      ).origin;
    } catch {
      return new Response(
        "Forbidden",
        {
          status: 403,
          headers: adminResponseHeaders(),
        }
      );
    }

    if (
      !origin ||
      origin !== expectedOrigin
    ) {
      return new Response(
        "Forbidden",
        {
          status: 403,
          headers: adminResponseHeaders(),
        }
      );
    }
  }

  return null;
}