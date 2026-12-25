import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  createReportPublicReference,
  isReportPublicReference,
} from "@/lib/report-reference";
import {
  createReportWhatsAppLink,
} from "@/lib/whatsapp";

const HEX = "0123456789ABCDEF0123456789ABCDEF";

describe("report public references", () => {
  it("adds a sanitized customer name before the report ID", () => {
    expect(
      createReportPublicReference(
        "José O'Neil",
        HEX
      )
    ).toBe(
      `JOSE-ONEIL-PG-RPT-${HEX}`
    );
  });

  it("accepts old and customer-name report references", () => {
    expect(
      isReportPublicReference(
        `PG-RPT-${HEX}`
      )
    ).toBe(true);

    expect(
      isReportPublicReference(
        `JOHN-DOE-PG-RPT-${HEX}`
      )
    ).toBe(true);
  });

  it("rejects invalid report references", () => {
    expect(
      isReportPublicReference(
        `JOHN DOE-PG-RPT-${HEX}`
      )
    ).toBe(false);

    expect(
      isReportPublicReference(
        "JOHN-DOE-PG-RPT-INVALID"
      )
    ).toBe(false);
  });

  it("includes the customer-name reference in the WhatsApp message", () => {
    vi.stubEnv(
      "WHATSAPP_NUMBER_IN",
      "919876543210"
    );

    const reference =
      createReportPublicReference(
        "John Doe",
        HEX
      );
    const url =
      createReportWhatsAppLink({
        publicReference: reference,
        country: "IN",
      });
    const text =
      new URL(url).searchParams.get("text");

    expect(text).toContain(
      `Report ID: ${reference}`
    );
  });
});
