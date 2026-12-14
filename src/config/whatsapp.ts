// WhatsApp Business configuration.
//
// A single WhatsApp Business number is used
// for both India and UAE customers.
//
// This configuration must only be used
// on the server.

import "server-only";

export function getWhatsAppNumber(): string {
  const number = process.env.WHATSAPP_NUMBER?.trim();

  if (!number) {
    throw new Error("WHATSAPP_NUMBER is not configured");
  }

  if (!/^[1-9][0-9]{7,14}$/.test(number)) {
    throw new Error(
      "WHATSAPP_NUMBER must contain a valid international number using digits only"
    );
  }

  return number;
}