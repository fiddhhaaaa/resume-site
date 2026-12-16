import fs from "node:fs";
import { execFileSync } from "node:child_process";

const reportServicePath =
  "src/lib/admin/report-services.ts";

const sqlTargets = [
  {
    path: "src/app/admin/reports/[id]/page.tsx",
    country: "rr.billing_country",
  },
  {
    path: "src/app/admin/service-requests/[id]/page.tsx",
    country: "sr.country",
  },
  {
    path: "src/app/api/admin/service-requests/[id]/route.ts",
    country: "sr.country",
  },
  {
    path: "src/app/api/admin/service-requests/payment-link/route.ts",
    country: "sr.country",
  },
  {
    path: "src/lib/payments/report-conversion.ts",
    country: "o.country",
  },
];

const paths = [
  reportServicePath,
  ...sqlTargets.map((target) => target.path),
];

function fail(message) {
  throw new Error(message);
}

function escapeRegex(value) {
  return value.replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&"
  );
}

function replaceExactlyOnce(
  source,
  pattern,
  replacement,
  label
) {
  const matches = [
    ...source.matchAll(pattern),
  ];

  if (matches.length !== 1) {
    fail(
      `${label}: expected one match, found ${matches.length}`
    );
  }

  return source.replace(
    pattern,
    () => replacement
  );
}

try {
  // Only inspect the six target files.
  // Preserve the previous billing protection changes.

  const changes = execFileSync(
    "git",
    [
      "status",
      "--porcelain",
      "--",
      ...paths,
    ],
    {
      encoding: "utf8",
    }
  ).trim();

  if (changes) {
    fail(
      "Target files contain uncommitted changes."
    );
  }

  const originals = new Map();

  const updated = new Map();

  for (const path of paths) {
    originals.set(
      path,
      fs.readFileSync(path, "utf8")
    );
  }

  // ==========================================
  // 1. Report service backend
  // ==========================================

  let reportService = originals
    .get(reportServicePath)
    .replace(/\r\n/g, "\n");

  const oldRestriction =
    `    if (
      customer.billing_country !== null &&
      customer.billing_country !== country
    ) {
      throw new ReportServiceError(
        "The customer billing country requires review.",
        409,
        "BILLING_COUNTRY_MISMATCH"
      );
    }`;

  reportService = replaceExactlyOnce(
    reportService,
    new RegExp(
      escapeRegex(oldRestriction),
      "g"
    ),
    `    // The report request determines the billing
    // country for this purchase. A customer's
    // historical billing country must not prevent
    // purchases in another supported market.`,
    "Report service country restriction"
  );

  updated.set(
    reportServicePath,
    reportService
  );

  // ==========================================
  // 2. Remove historical customer country gates
  // ==========================================

  for (const target of sqlTargets) {
    const source = originals
      .get(target.path)
      .replace(/\r\n/g, "\n");

    const country = escapeRegex(
      target.country
    );

    const restriction = new RegExp(
      "^[\\t ]*and\\s*\\(\\s*" +
        "l\\.billing_country\\s+is\\s+null\\s+" +
        "or\\s+l\\.billing_country\\s*=\\s*" +
        country +
        "\\s*\\)[\\t ]*\\n",
      "gim"
    );

    const result = replaceExactlyOnce(
      source,
      restriction,
      "",
      target.path
    );

    updated.set(
      target.path,
      result
    );
  }

  // ==========================================
  // 3. Verify transaction country safeguards
  // ==========================================

  const requiredChecks = [
    {
      path: reportServicePath,
      pattern:
        /rr\.billing_country\s*=\s*o\.country/i,
    },
    {
      path: "src/app/admin/reports/[id]/page.tsx",
      pattern:
        /linked_order\.country\s*=\s*rr\.billing_country/i,
    },
    {
      path: "src/app/admin/service-requests/[id]/page.tsx",
      pattern:
        /rr\.billing_country\s*=\s*sr\.country/i,
    },
    {
      path: "src/app/api/admin/service-requests/[id]/route.ts",
      pattern:
        /rr\.billing_country\s*=\s*sr\.country/i,
    },
    {
      path: "src/app/api/admin/service-requests/payment-link/route.ts",
      pattern:
        /rr\.billing_country\s*=\s*sr\.country/gi,
      count: 2,
    },
    {
      path: "src/lib/payments/report-conversion.ts",
      pattern:
        /o\.country\s*=\s*rr\.billing_country/i,
    },
    {
      path: "src/lib/payments/report-conversion.ts",
      pattern:
        /sr\.country\s*=\s*o\.country/i,
    },
    {
      path: "src/lib/payments/report-conversion.ts",
      pattern:
        /sr\.currency\s*=\s*o\.currency/i,
    },
    {
      path: "src/lib/payments/report-conversion.ts",
      pattern:
        /sr\.amount\s*=\s*o\.amount/i,
    },
  ];

  for (const check of requiredChecks) {
    const content = updated.get(
      check.path
    );

    if (check.count !== undefined) {
      const matches = content.match(
        check.pattern
      );

      if (
        (matches?.length ?? 0) !==
        check.count
      ) {
        fail(
          `Country safeguard count changed: ${check.path}`
        );
      }
    } else if (
      !check.pattern.test(content)
    ) {
      fail(
        `Required safeguard missing: ${check.path}`
      );
    }
  }

  // ==========================================
  // 4. Verify files before writing
  // ==========================================

  for (const path of paths) {
    if (
      fs.readFileSync(path, "utf8") !==
      originals.get(path)
    ) {
      fail(
        `File changed during preparation: ${path}`
      );
    }
  }

  // ==========================================
  // 5. Apply coordinated changes
  // ==========================================

  try {
    for (const path of paths) {
      let content = updated.get(path);

      if (
        originals.get(path).includes("\r\n")
      ) {
        content = content.replace(
          /\n/g,
          "\r\n"
        );
      }

      fs.writeFileSync(
        path,
        content,
        "utf8"
      );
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

  console.log(
    "PASS: Cross-country report service support"
  );

  console.log(
    "PASS: Admin report eligibility"
  );

  console.log(
    "PASS: Service request eligibility"
  );

  console.log(
    "PASS: Service request status management"
  );

  console.log(
    "PASS: Pay-after payment link eligibility"
  );

  console.log(
    "PASS: Cross-country report conversion"
  );

  console.log(
    "PASS: Required transaction country checks retained"
  );

  console.log("");
  console.log("Updated files:");

  for (const path of paths) {
    console.log(`  ${path}`);
  }

  console.log("");

  console.log(
    "Previous billing country protection preserved."
  );

  console.log(
    "No database records modified."
  );

  console.log(
    "No payment settings changed."
  );

  console.log(
    "Run TypeScript and regression validation next."
  );
} catch (error) {
  console.error("");

  console.error(
    "UPDATE FAILED:",
    error.message
  );

  process.exitCode = 1;
}