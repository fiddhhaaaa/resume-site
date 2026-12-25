const REPORT_REFERENCE_RE =
  /^(?:[A-Z0-9]+(?:-[A-Z0-9]+)*-)?PG-RPT-[A-F0-9]{32}$/;

const UNIQUE_HEX_RE = /^[A-F0-9]{32}$/;

export function sanitizeCustomerName(
  name: string | null | undefined
): string {
  if (!name) {
    return "";
  }

  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "")
    .toUpperCase();
}

export function createReportPublicReference(
  customerName: string | null | undefined,
  uniqueHex: string
): string {
  const normalizedHex =
    uniqueHex.toUpperCase();

  if (!UNIQUE_HEX_RE.test(normalizedHex)) {
    throw new Error(
      "Invalid report reference identifier."
    );
  }

  const customerPrefix =
    sanitizeCustomerName(customerName);

  return (
    (customerPrefix ? `${customerPrefix}-` : "") +
    `PG-RPT-${normalizedHex}`
  );
}

export function isReportPublicReference(
  value: string
): boolean {
  return REPORT_REFERENCE_RE.test(value);
}
