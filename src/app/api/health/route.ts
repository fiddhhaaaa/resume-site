import { connection } from "next/server";
import { lookup } from "node:dns/promises";
import { db } from "@/lib/db";

function safeErrorCode(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    /^[A-Z0-9_]{1,40}$/.test(error.code)
  ) {
    return error.code;
  }

  return "UNKNOWN";
}

export async function GET() {
  await connection();

  const startedAt = Date.now();
  let stage = "configuration";

  try {
    const url = process.env.DATABASE_URL;

    if (!url) {
      throw new Error("Missing database configuration");
    }

    const hostname = new URL(url).hostname;

    // Temporary diagnostics for Preview only.
    if (process.env.VERCEL_ENV === "preview") {
      stage = "dns-lookup";

      await lookup(hostname);

      console.info("Database DNS lookup passed.", {
        durationMs: Date.now() - startedAt,
      });
    }

    stage = "database-query";

    const sql = db();

    await sql`select 1`;

    return Response.json(
      { ok: true },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    if (process.env.VERCEL_ENV === "preview") {
      console.error("Database health check failed.", {
        stage,
        code: safeErrorCode(error),
        durationMs: Date.now() - startedAt,
      });
    }

    return Response.json(
      { ok: false },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }
}