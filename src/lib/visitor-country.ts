import "server-only";

import { headers } from "next/headers";

import type { CountryCode } from "@/config/prices";

export function detectVisitorCountry(
  requestHeaders: Pick<Headers, "get">
): CountryCode | null {
  // Trust Vercel's country header only on Vercel.
  if (process.env.VERCEL === "1") {
    const country = requestHeaders
      .get("x-vercel-ip-country")
      ?.trim()
      .toUpperCase();

    if (country === "IN" || country === "AE") {
      return country;
    }

    return null;
  }

  // Allow local development testing only.
  if (process.env.NODE_ENV === "development") {
    const country = process.env.LOCAL_VISITOR_COUNTRY
      ?.trim()
      .toUpperCase();

    if (country === "IN" || country === "AE") {
      return country;
    }
  }

  return null;
}

export async function getVisitorCountry(): Promise<CountryCode | null> {
  const requestHeaders = await headers();

  return detectVisitorCountry(requestHeaders);
}