import "server-only";

import { createHash } from "node:crypto";
import { db } from "@/lib/db";

type RateLimitOptions = {
  failClosed?: boolean;
};

// Generate a hashed visitor identifier instead
// of storing the original IP address.

function visitorKey(req: Request): string {
  const forwarded = req.headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    ?.trim();

  const ip =
    forwarded ||
    req.headers.get("x-real-ip") ||
    "unknown";

  return createHash("sha256")
    .update(`${process.env.RATE_SALT ?? ""}|${ip}`)
    .digest("hex")
    .slice(0, 32);
}

// true: request permitted.
// false: rate limit exceeded or strict verification failed.

export async function allow(
  req: Request,
  kind: string,
  max: number,
  windowSeconds: number,
  options: RateLimitOptions = {}
): Promise<boolean> {
  if (
    !kind ||
    !Number.isSafeInteger(max) ||
    max <= 0 ||
    !Number.isSafeInteger(windowSeconds) ||
    windowSeconds <= 0
  ) {
    return false;
  }

  try {
    const sql = db();
    const key = visitorKey(req);

    const lockKey = `rate-limit:${kind}:${key}`;

    return await sql.begin(async (tx) => {
      // Serialize rate-limit checks for the
      // same visitor and request category.

      await tx`
        SELECT pg_advisory_xact_lock(
          hashtextextended(${lockKey}, 0)
        )
      `;

      const rows = await tx<{ n: number }[]>`
        SELECT COUNT(*)::int AS n
        FROM public.rate_events
        WHERE kind = ${kind}
          AND key = ${key}
          AND at > now()
            - ${windowSeconds} * interval '1 second'
      `;

      const count = rows[0]?.n;

      if (
        typeof count !== "number" ||
        count >= max
      ) {
        return false;
      }

      await tx`
        INSERT INTO public.rate_events (
          kind,
          key
        )
        VALUES (
          ${kind},
          ${key}
        )
      `;

      return true;
    });
  } catch {
    console.error("Rate limit verification failed.");

    // Preserve existing API behavior unless
    // strict rate limiting is explicitly enabled.

    return options.failClosed !== true;
  }
}