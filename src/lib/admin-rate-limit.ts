import {
  createHmac,
} from "node:crypto";

import { db } from "@/lib/db";

const MAX_ATTEMPTS = 10;
const WINDOW_SECONDS = 900;

const RATE_KIND =
  "admin-auth-failure";

export type AdminRateLimitResult =
  | "allowed"
  | "limited"
  | "unavailable";

function visitorKey(
  req: Request
): string {
  const forwarded =
    req.headers
      .get("x-forwarded-for")
      ?.split(",")[0]
      ?.trim();

  const ip =
    forwarded ||
    req.headers.get("x-real-ip") ||
    "unknown";

  const secret =
    process.env.RATE_SALT ||
    process.env.ADMIN_PASSWORD;

  if (!secret) {
    throw new Error(
      "Admin rate limiter secret unavailable."
    );
  }

  return createHmac(
    "sha256",
    secret
  )
    .update("admin-auth|" + ip)
    .digest("hex")
    .slice(0, 32);
}

export async function checkAdminFailure(
  req: Request
): Promise<AdminRateLimitResult> {
  try {
    const sql = db();

    const key = visitorKey(req);

    return await sql.begin(
      async (transaction) => {
        await transaction`
          select pg_advisory_xact_lock(
            hashtext(${RATE_KIND}),
            hashtext(${key})
          )
        `;

        const rows =
          await transaction<{ n: number }[]>`
            select count(*)::int as n
            from rate_events
            where kind = ${RATE_KIND}
              and key = ${key}
              and at >
                now() -
                ${WINDOW_SECONDS} *
                interval '1 second'
          `;

        if (
          rows[0].n >= MAX_ATTEMPTS
        ) {
          return "limited" as const;
        }

        await transaction`
          insert into rate_events (
            kind,
            key
          )
          values (
            ${RATE_KIND},
            ${key}
          )
        `;

        return "allowed" as const;
      }
    );
  } catch {
    console.error(
      "Admin authentication rate limiter unavailable."
    );

    return "unavailable";
  }
}