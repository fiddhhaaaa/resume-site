import {
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

export const ADMIN_SESSION_COOKIE = "pg_admin_session";

export const ADMIN_SESSION_SECONDS = 8 * 60 * 60;

type SessionPayload = {
  v: 1;
  sub: string;
  iat: number;
  exp: number;
  nonce: string;
};

function sessionKey(): Buffer | null {
  const secret = process.env.ADMIN_SESSION_SECRET;
  const user = process.env.ADMIN_USER;
  const password = process.env.ADMIN_PASSWORD;

  if (
    !secret ||
    !/^[a-f0-9]{64}$/i.test(secret) ||
    !user ||
    !password
  ) {
    return null;
  }

  return createHmac(
    "sha256",
    Buffer.from(secret, "hex")
  )
    .update(
      JSON.stringify([
        "posting-global-admin-session-v1",
        user,
        password,
      ])
    )
    .digest();
}

export function isAdminSessionConfigured(): boolean {
  return sessionKey() !== null;
}

export function createAdminSession(): string {
  const key = sessionKey();

  if (!key) {
    throw new Error("Admin session unavailable.");
  }

  const now = Math.floor(Date.now() / 1000);

  const payload: SessionPayload = {
    v: 1,
    sub: "admin",
    iat: now,
    exp: now + ADMIN_SESSION_SECONDS,
    nonce: randomBytes(24).toString("hex"),
  };

  const encoded = Buffer.from(
    JSON.stringify(payload),
    "utf8"
  ).toString("base64url");

  const signature = createHmac("sha256", key)
    .update(encoded)
    .digest("base64url");

  return `${encoded}.${signature}`;
}

export function verifyAdminSession(
  token: string | null | undefined
): boolean {
  if (!token || token.length > 2048) {
    return false;
  }

  const key = sessionKey();

  if (!key) {
    return false;
  }

  const parts = token.split(".");

  if (parts.length !== 2) {
    return false;
  }

  const [encoded, signature] = parts;

  if (
    !/^[A-Za-z0-9_-]+$/.test(encoded) ||
    !/^[A-Za-z0-9_-]{43}$/.test(signature)
  ) {
    return false;
  }

  try {
    const expected = createHmac("sha256", key)
      .update(encoded)
      .digest();

    const supplied = Buffer.from(
      signature,
      "base64url"
    );

    if (
      supplied.length !== expected.length ||
      supplied.toString("base64url") !== signature ||
      !timingSafeEqual(supplied, expected)
    ) {
      return false;
    }

    const payload = JSON.parse(
      Buffer.from(encoded, "base64url")
        .toString("utf8")
    ) as SessionPayload;

    const now = Math.floor(Date.now() / 1000);

    return (
      payload.v === 1 &&
      payload.sub === "admin" &&
      Number.isSafeInteger(payload.iat) &&
      Number.isSafeInteger(payload.exp) &&
      payload.iat <= now &&
      payload.exp > now &&
      payload.exp - payload.iat ===
        ADMIN_SESSION_SECONDS &&
      typeof payload.nonce === "string" &&
      /^[a-f0-9]{48}$/.test(payload.nonce)
    );
  } catch {
    return false;
  }
}

export function readAdminSessionCookie(
  cookieHeader: string | null
): string | null {
  if (!cookieHeader) {
    return null;
  }

  const matches = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .filter((part) =>
      part.startsWith(`${ADMIN_SESSION_COOKIE}=`)
    );

  if (matches.length !== 1) {
    return null;
  }

  return matches[0].slice(
    ADMIN_SESSION_COOKIE.length + 1
  );
}

export function adminSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: ADMIN_SESSION_SECONDS,
  };
}