import { db } from "@/lib/db";

// --------------------------------------------------
// SCORING CACHE RETENTION
// --------------------------------------------------

// All cache reads and writes are managed by
// scoring-service.ts.
//
// That service validates payloads, encrypts stored
// data and creates report associations within
// a database transaction.
//
// This module is restricted to retention cleanup.

export async function deleteExpiredScoringCache():
  Promise<number> {
  const sql = db();

  const result = await sql`
    DELETE FROM public.scoring_cache
    WHERE expires_at <= now()
  `;

  return result.count;
}