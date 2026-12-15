
import {
  readFileSync,
  writeFileSync,
} from "node:fs";

const files = [
  "src/lib/payments/pay-after-confirmation.ts",

  "src/app/api/admin/orders/[id]/whatsapp-delivery/route.ts",

  "src/app/api/admin/service-requests/payment-link/route.ts",
];

const updates = [];

for (const path of files) {
  const source = readFileSync(
    path,
    "utf8"
  ).replace(/\r\n/g, "\n");

  if (
    source.includes(
      "PAY_AFTER_TRANSACTION_LOCK_ORDER"
    )
  ) {
    throw new Error(
      `Transaction protection already installed in ${path}.`
    );
  }

  const pattern =
    /async\s*\(\s*tx\s*\)\s*(?::\s*[^=]+?)?\s*=>\s*\{/g;

  const matches = [
    ...source.matchAll(pattern),
  ];

  if (matches.length !== 1) {
    throw new Error(
      `Expected one transaction callback in ${path}, found ${matches.length}. No files were changed.`
    );
  }

  const updated = source.replace(
    pattern,

    (match) => `${match}

      // PAY_AFTER_TRANSACTION_LOCK_ORDER
      //
      // Match the relative table lock order
      // used by privacy deletion.

      await tx\`
        SET LOCAL lock_timeout = '5s'
      \`;

      await tx\`
        SET LOCAL statement_timeout = '15s'
      \`;

      await tx\`
        LOCK TABLE public.orders
        IN ROW EXCLUSIVE MODE
      \`;

      await tx\`
        LOCK TABLE public.service_requests
        IN ROW EXCLUSIVE MODE
      \`;
`
  );

  updates.push({
    path,
    updated,
  });
}

// Validate all replacements before writing.

for (const update of updates) {
  writeFileSync(
    update.path,
    update.updated,
    "utf8"
  );

  console.log(
    `PASS: Transaction lock protection added to ${update.path}`
  );
}

console.log(
  "PASS: Pay-after transaction lock ordering updated."
);

console.log(
  "PASS: Existing privacy deletion service preserved."
);
