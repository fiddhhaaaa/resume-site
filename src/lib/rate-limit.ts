import "server-only";

import { createHash } from "node:crypto";
import { db } from "@/lib/db";

type RateLimitOptions = {
  failClosed?: boolean;
};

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
      await tx`
        SET LOCAL lock_timeout = '5s'
      `;

      await tx`
        SET LOCAL statement_timeout = '10s'
      `;

      await tx`
        SELECT pg_advisory_xact_lock(
          hashtextextended(${lockKey}::text, 0)
        )
      `;

      const rows = await tx<{ n: number }[]>`
        SELECT COUNT(*)::int AS n
        FROM public.rate_events
        WHERE kind = ${kind}
          AND key = ${key}
          AND at > now()
            - ${windowSeconds}::integer
              * interval '1 second'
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
  } catch (error) {
    console.error(
      "Rate limit verification failed."
    );

    if (process.env.NODE_ENV === "development") {
      const diagnostic = error as {
        code?: string;
        name?: string;
        constraint_name?: string;
        table_name?: string;
      };

      console.error("Rate limit diagnostic:", {
        kind,
        code: diagnostic?.code,
        errorType: diagnostic?.name,
        constraint: diagnostic?.constraint_name,
        table: diagnostic?.table_name,
      });
    }

    return options.failClosed !== true;
  }
}