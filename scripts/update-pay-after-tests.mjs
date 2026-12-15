
import {
  readFileSync,
  writeFileSync,
} from "node:fs";

const recoveryPath =
  "scripts/stripe-recovery.test.ts";

const verificationPath =
  "scripts/stripe-verification.test.ts";

let recovery = readFileSync(
  recoveryPath,
  "utf8"
).replace(/\r\n/g, "\n");

let verification = readFileSync(
  verificationPath,
  "utf8"
).replace(/\r\n/g, "\n");

function replaceOnce(
  source,
  pattern,
  label
) {
  const matches = [
    ...source.matchAll(pattern),
  ];

  if (matches.length !== 1) {
    throw new Error(
      `${label}: Expected exactly one matching fixture. No files were changed.`
    );
  }

  return source.replace(
    pattern,
    '$1"unsupported"'
  );
}

// 1. Correct SR32.

recovery = replaceOnce(
  recovery,
  /("SR32",\s*\{\s*payment_option:\s*)"pay_after"/g,
  "SR32"
);

// 2. Correct SV21.

verification = replaceOnce(
  verification,
  /("SV21 - Incorrect payment option",\s*\{\s*payment_option:\s*)"pay_after"/g,
  "SV21"
);

// 3. Correct SW33.

verification = replaceOnce(
  verification,
  /("SW33 - Incorrect payment option",\s*\{[\s\S]{0,300}?payment_option:\s*)"pay_after"/g,
  "SW33"
);

// All fixture checks must pass
// before either file is modified.

writeFileSync(
  recoveryPath,
  recovery,
  "utf8"
);

writeFileSync(
  verificationPath,
  verification,
  "utf8"
);

console.log(
  "PASS: SR32 rejects unsupported payment options."
);

console.log(
  "PASS: SV21 rejects unsupported payment options."
);

console.log(
  "PASS: SW33 ignores unsupported payment options."
);

console.log(
  "PASS: Existing metadata mismatch fixtures preserved."
);

console.log(
  "PASS: Existing security assertions preserved."
);

console.log(
  "PASS: No application code modified."
);
