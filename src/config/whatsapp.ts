import "server-only";

import type { CountryCode } from "@/config/prices";

// Market-specific WhatsApp Business configuration.
// Both markets may use the same business number.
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

  const validIndianNumber =
    /^91[6-9][0-9]{9}$/.test(number);

  const validUAENumber =
    /^9715[024568][0-9]{7}$/.test(number);

  if (!validIndianNumber && !validUAENumber) {
    throw new Error(
      `${variable} must contain a valid Indian or UAE international mobile number using digits only`
    );
  }

  return number;
}