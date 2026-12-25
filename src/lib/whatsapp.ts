
import "server-only";

import { getWhatsAppNumber } from "@/config/whatsapp";
import type { CountryCode } from "@/config/prices";
import { formatPrice } from "@/lib/pricing";
import {
  isReportPublicReference,
} from "@/lib/report-reference";

type ReportMessageInput = {
  publicReference: string;
  country: CountryCode;
};

type ServiceMessageInput = {
  publicReference: string;
  country: CountryCode;
};

function validateReference(
  reference: string,
  prefix: "PG-RPT" | "PG-REQ"
): void {
  if (
    prefix === "PG-RPT" &&
    isReportPublicReference(reference)
  ) {
    return;
  }

  const pattern = new RegExp(
    `^${prefix}-[A-F0-9]{32}$`
  );

  if (!pattern.test(reference)) {
    throw new Error("Invalid public reference");
  }
}

// Generate a country-specific WhatsApp link.
// The customer must manually send the message.

export function createWhatsAppLink(
  message: string,
  country: CountryCode
): string {
  const number = getWhatsAppNumber(country);

  const text = message.trim();

  if (!text || text.length > 2000) {
    throw new Error("Invalid WhatsApp message");
  }

  return `https://wa.me/${number}?text=${encodeURIComponent(
    text
  )}`;
}

// Free ATS report request.

export function createReportWhatsAppLink(
  input: ReportMessageInput
): string {
  validateReference(
    input.publicReference,
    "PG-RPT"
  );

  const message = [
    "Hi Posting Global!",
    "",
    "I would like to receive my complete free ATS resume report.",
    "",
    `Report ID: ${input.publicReference}`,
  ].join("\n");

  return createWhatsAppLink(
    message,
    input.country
  );
}

// Pay-after professional resume enquiry.

export function createServiceWhatsAppLink(
  input: ServiceMessageInput
): string {
  validateReference(
    input.publicReference,
    "PG-REQ"
  );

  if (
    input.country !== "IN" &&
    input.country !== "AE"
  ) {
    throw new Error("Invalid billing country");
  }

  const priceText = formatPrice(
    input.country,
    "pay_after"
  );

  const message = [
    "Hi Posting Global!",
    "",
    "I am interested in your professional ATS resume writing service with the Pay After option.",
    "",
    `Service Price: ${priceText}`,
    `Request ID: ${input.publicReference}`,
  ].join("\n");

  return createWhatsAppLink(
    message,
    input.country
  );
}
