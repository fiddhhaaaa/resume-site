import "server-only";

import { db } from "@/lib/db";

export async function recordWebsiteVisit() {
  const sql = db();

  await sql`
    INSERT INTO public.website_visits (
      visit_date,
      visit_count
    )
    VALUES (
      (now() AT TIME ZONE 'UTC')::date,
      1
    )
    ON CONFLICT (visit_date)
    DO UPDATE SET
      visit_count =
        website_visits.visit_count + 1
  `;
}

export async function getWebsiteVisits():
  Promise<number> {
  const sql = db();

  const rows = await sql<
    { total: string }[]
  >`
    SELECT
      COALESCE(
        SUM(visit_count),
        0
      )::text AS total

    FROM public.website_visits
  `;

  const total = Number(
    rows[0]?.total ?? "0"
  );

  if (
    !Number.isSafeInteger(total) ||
    total < 0
  ) {
    throw new Error(
      "Invalid website visit count."
    );
  }

  return total;
}