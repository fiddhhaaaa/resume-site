import fs from "node:fs";
import { execFileSync } from "node:child_process";

const backendPath = "src/lib/admin/customers.ts";

const apiPath =
  "src/app/api/admin/reports/[id]/customer/route.ts";

const uiPath =
  "src/components/AdminReportActions.tsx";

const paths = [backendPath, apiPath, uiPath];

function fail(message) {
  throw new Error(message);
}

function replaceOnce(source, before, after, label) {
  const first = source.indexOf(before);

  if (
    first === -1 ||
    source.indexOf(before, first + before.length) !== -1
  ) {
    fail(`Expected exactly one match: ${label}`);
  }

  return source.replace(before, () => after);
}

function read(path) {
  return fs.readFileSync(path, "utf8");
}

try {
  const changes = execFileSync(
    "git",
    ["status", "--porcelain", "--", ...paths],
    { encoding: "utf8" }
  ).trim();

  if (changes) {
    fail("Target files have uncommitted changes.");
  }

  const originals = new Map(
    paths.map((path) => [path, read(path)])
  );

  const updated = new Map();

  // ==========================================
  // 1. Backend protection
  // ==========================================

  let backend = originals
    .get(backendPath)
    .replace(/\r\n/g, "\n");

  backend = replaceOnce(
    backend,
    "  billingCountry: unknown;",
    `  billingCountry: unknown;
  expectedBillingCountry?: unknown;
  confirmBillingCountryChange?: unknown;`,
    "Backend input type"
  );

  backend = replaceOnce(
    backend,
    `  status: ReportRequestStatus;
  market: string | null;`,
    `  status: ReportRequestStatus;
  billing_country: CountryCode | null;
  market: string | null;`,
    "Report request row type"
  );

  backend = replaceOnce(
    backend,
    `          rr.status,
          r.meta ->> 'applyingTo'`,
    `          rr.status,
          rr.billing_country,
          r.meta ->> 'applyingTo'`,
    "Locked report request query"
  );

  backend = replaceOnce(
    backend,
    `      // Do not modify converted requests.`,
    `      // Validate billing country against the locked
      // report request, not the customer's phone number
      // or historical billing country.

      const expectedCountry =
        input.expectedBillingCountry;

      const countryChangeConfirmed =
        input.confirmBillingCountryChange;

      if (
        expectedCountry !== undefined &&
        expectedCountry !== null &&
        expectedCountry !== "IN" &&
        expectedCountry !== "AE"
      ) {
        throw new CustomerManagementError(
          "Invalid original billing country.",
          400,
          "INVALID_EXPECTED_BILLING_COUNTRY"
        );
      }

      if (
        countryChangeConfirmed !== undefined &&
        typeof countryChangeConfirmed !== "boolean"
      ) {
        throw new CustomerManagementError(
          "Invalid billing country confirmation.",
          400,
          "INVALID_BILLING_COUNTRY_CONFIRMATION"
        );
      }

      if (
        expectedCountry !== undefined &&
        expectedCountry !== request.billing_country
      ) {
        throw new CustomerManagementError(
          "The billing country has changed. Refresh the page before saving.",
          409,
          "BILLING_COUNTRY_STALE"
        );
      }

      if (
        request.billing_country !== null &&
        request.billing_country !== billingCountry
      ) {
        if (
          expectedCountry !== request.billing_country ||
          countryChangeConfirmed !== true
        ) {
          throw new CustomerManagementError(
            "Confirm the billing country change before saving customer details.",
            409,
            "BILLING_COUNTRY_CHANGE_CONFIRMATION_REQUIRED"
          );
        }
      }

      // Do not modify converted requests.`,
    "Transactional billing country protection"
  );

  updated.set(backendPath, backend);

  // ==========================================
  // 2. Customer API
  // ==========================================

  let api = originals
    .get(apiPath)
    .replace(/\r\n/g, "\n");

  api = replaceOnce(
    api,
    `      "billingCountry",
      "notes",`,
    `      "billingCountry",
      "expectedBillingCountry",
      "confirmBillingCountryChange",
      "notes",`,
    "API allowed fields"
  );

  api = replaceOnce(
    api,
    `    // Save the customer and link the report.`,
    `    if (
      body.expectedBillingCountry !== null &&
      body.expectedBillingCountry !== "IN" &&
      body.expectedBillingCountry !== "AE"
    ) {
      return fail(
        "Refresh the page to confirm the original billing country.",
        400,
        "INVALID_EXPECTED_BILLING_COUNTRY"
      );
    }

    if (
      body.confirmBillingCountryChange !== undefined &&
      typeof body.confirmBillingCountryChange !== "boolean"
    ) {
      return fail(
        "Invalid billing country confirmation.",
        400,
        "INVALID_BILLING_COUNTRY_CONFIRMATION"
      );
    }

    // Save the customer and link the report.`,
    "API billing country validation"
  );

  api = replaceOnce(
    api,
    `         billingCountry:
           body.billingCountry,`.replace(/^ /gm, ""),
    `        billingCountry:
          body.billingCountry,

        expectedBillingCountry:
          body.expectedBillingCountry,

        confirmBillingCountryChange:
          body.confirmBillingCountryChange,`,
    "Forward billing country confirmation"
  );

  updated.set(apiPath, api);

  // ==========================================
  // 3. Admin customer interface
  // ==========================================

  let ui = originals
    .get(uiPath)
    .replace(/\r\n/g, "\n");

  ui = replaceOnce(
    ui,
    `  const [executiveNotes, setExecutiveNotes] =`,
    `  const originalBillingCountry =
    billingCountry === "IN" ||
    billingCountry === "AE"
      ? billingCountry
      : null;

  const billingCountryChanged =
    originalBillingCountry !== null &&
    country !== "" &&
    country !== originalBillingCountry;

  const [executiveNotes, setExecutiveNotes] =`,
    "Original billing country tracking"
  );

  ui = replaceOnce(
    ui,
    `    busy.current = true;

    setSaving(true);`,
    `    if (billingCountryChanged) {
      const originalLabel =
        originalBillingCountry === "AE"
          ? "UAE (AED)"
          : "India (INR)";

      const newLabel =
        country === "AE"
          ? "UAE (AED)"
          : "India (INR)";

      const confirmed = window.confirm(
        "Confirm billing country change?\\n\\n" +
          "Original: " + originalLabel + "\\n" +
          "New: " + newLabel + "\\n\\n" +
          "This changes the payment currency, " +
          "pricing and payment gateway.\\n\\n" +
          "Continue only if the customer has " +
          "confirmed this correction."
      );

      if (!confirmed) {
        return;
      }
    }

    busy.current = true;

    setSaving(true);`,
    "Explicit country change confirmation"
  );

  ui = replaceOnce(
    ui,
    `            billingCountry: country,`,
    `            billingCountry: country,

            expectedBillingCountry:
              originalBillingCountry,

            confirmBillingCountryChange:
              billingCountryChanged,`,
    "Submit country confirmation"
  );

  ui = replaceOnce(
    ui,
    `        result?.code ===
        "EXISTING_CUSTOMER_CONFIRMATION_REQUIRED"`,
    `        result?.code ===
        "EXISTING_CUSTOMER_CONFIRMATION_REQUIRED"`,
    "Existing customer confirmation preserved"
  );

  ui = replaceOnce(
    ui,
    `      if (
        result?.code ===
        "EXISTING_CUSTOMER_CONFIRMATION_REQUIRED"`,
    `      if (
        result?.code === "BILLING_COUNTRY_STALE"
      ) {
        setError(
          result.error ??
            "Billing country changed. Refresh the page."
        );

        setRefreshRequired(true);
        router.refresh();
        return;
      }

      if (
        result?.code ===
        "EXISTING_CUSTOMER_CONFIRMATION_REQUIRED"`,
    "Handle stale billing country"
  );

  ui = replaceOnce(
    ui,
    `                and target job market.
              </p>`,
    `                and target job market.
              </p>

              {originalBillingCountry && (
                <p className="mt-2 text-xs text-zinc-600">
                  Recorded billing country:{" "}
                  {originalBillingCountry === "AE"
                    ? "UAE (AED)"
                    : "India (INR)"}
                </p>
              )}

              {billingCountryChanged && (
                <div
                  role="alert"
                  className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
                >
                  You are changing the recorded billing
                  country. This affects pricing, currency
                  and the payment gateway. Confirm the
                  correction with the customer before saving.
                </div>
              )}`,
    "Billing country warning"
  );

  updated.set(uiPath, ui);

  // ==========================================
  // 4. Apply only after all checks succeed
  // ==========================================

  for (const path of paths) {
    if (read(path) !== originals.get(path)) {
      fail(`File changed during preparation: ${path}`);
    }
  }

  try {
    for (const path of paths) {
      let content = updated.get(path);

      if (originals.get(path).includes("\r\n")) {
        content = content.replace(/\n/g, "\r\n");
      }

      fs.writeFileSync(path, content, "utf8");
    }
  } catch (error) {
    for (const path of paths) {
      fs.writeFileSync(
        path,
        originals.get(path),
        "utf8"
      );
    }

    throw error;
  }

  console.log("");
  console.log("PASS: Backend billing country protection");
  console.log("PASS: Customer API validation");
  console.log("PASS: Admin confirmation interface");
  console.log("PASS: Existing workflow locks preserved");
  console.log("");
  console.log("Updated files:");

  for (const path of paths) {
    console.log(`  ${path}`);
  }

  console.log("");
  console.log("No database records modified.");
  console.log("Run TypeScript validation next.");
} catch (error) {
  console.error("");
  console.error("UPDATE FAILED:", error.message);
  process.exitCode = 1;
}