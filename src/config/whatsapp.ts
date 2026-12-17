
import "server-only";

import type { CountryCode } from "@/config/prices";

// Country-specific WhatsApp Business configuration.
// Server-side use only.

export function getWhatsAppNumber(
  country: CountryCode
): string {
  if (country !== "IN" && country !== "AE") {
    throw new Error("Invalid WhatsApp country");
  }

  const variable =
    country === "IN"
      ? "WHATSAPP_NUMBER_IN"
      : "WHATSAPP_NUMBER_AE";

  const number = process.env[variable]?.trim();

  if (!number) {
    throw new Error(`${variable} is not configured`);
  }

  const valid =
    country === "IN"
      ? /^91[6-9][0-9]{9}$/.test(number)
      : /^971[1-9][0-9]{7}$/.test(number);

  if (!valid) {
    throw new Error(
      `${variable} must contain a valid country-specific international phone number using digits only`
    );
  }

  return number;
}
