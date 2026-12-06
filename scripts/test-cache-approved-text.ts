import assert from "node:assert/strict";

import {
  isApprovedCacheText,
} from "../src/lib/cache/approved-text";

let passed = 0;
let failed = 0;

function test(
  name: string,
  callback: () => void
): void {
  try {
    callback();
    passed++;
    console.log(`PASS - ${name}`);
  } catch {
    failed++;
    console.error(`FAIL - ${name}`);
  }
}

console.log(
  "\nPOSTING GLOBAL - APPROVED CACHE TEXT TESTS\n"
);

const cases: {
  name: string;
  value: unknown;
  expected: boolean;
}[] = [
  {
    name: "A01 - Approved scoring name",
    value: "Posting Global Resume Quality Score",
    expected: true,
  },
  {
    name: "A02 - Approved quality status",
    value: "provisional",
    expected: true,
  },
  {
    name: "A03 - Approved criterion identifier",
    value: "QC_EMAIL",
    expected: true,
  },
  {
    name: "A04 - Approved structure identifier",
    value: "H11_CONTACT_ORDER",
    expected: true,
  },
  {
    name: "A05 - Approved section identifier",
    value: "experience",
    expected: true,
  },
  {
    name: "A06 - Approved contact message",
    value: "Email address identified in the header.",
    expected: true,
  },
  {
    name: "A07 - Approved skills count",
    value: "12 distinct skill-like entries identified.",
    expected: true,
  },
  {
    name: "A08 - Approved page recommendation",
    value: "Consider reducing the resume to 2 page(s) where appropriate.",
    expected: true,
  },
  {
    name: "A09 - Approved coverage warning",
    value: "6 of 100 configured points could not be assessed.",
    expected: true,
  },
  {
    name: "A10 - Approved provisional note",
    value: "This provisional score is based on 94% assessment coverage. Unassessed criteria are excluded from the score denominator.",
    expected: true,
  },
  {
    name: "A11 - Approved section template",
    value: "Include a recognizable professional summary section.",
    expected: true,
  },
  {
    name: "A12 - Approved combined messages",
    value: "Place the phone number before the email address. Place all professional links after the email address.",
    expected: true,
  },
  {
    name: "A13 - Personal name rejected",
    value: "Example Candidate",
    expected: false,
  },
  {
    name: "A14 - Personal name inside message rejected",
    value: "Candidate name identified as Example Candidate.",
    expected: false,
  },
  {
    name: "A15 - Email address rejected",
    value: "candidate@example.com",
    expected: false,
  },
  {
    name: "A16 - Phone number rejected",
    value: "+91 98765 43210",
    expected: false,
  },
  {
    name: "A17 - Personal location rejected",
    value: "Private residential address",
    expected: false,
  },
  {
    name: "A18 - Copied resume sentence rejected",
    value: "Worked at Example Company for three years.",
    expected: false,
  },
  {
    name: "A19 - Copied job description rejected",
    value: "We are hiring an experienced developer.",
    expected: false,
  },
  {
    name: "A20 - Appended private content rejected",
    value: "Candidate name identified. Example Candidate.",
    expected: false,
  },
  {
    name: "A21 - Unknown identifier rejected",
    value: "QC_PRIVATE_NAME",
    expected: false,
  },
  {
    name: "A22 - Invalid coverage rejected",
    value: "This provisional score is based on 150% assessment coverage. Unassessed criteria are excluded from the score denominator.",
    expected: false,
  },
  {
    name: "A23 - Arbitrary numerical message rejected",
    value: "Candidate earned 50000.",
    expected: false,
  },
  {
    name: "A24 - Empty text rejected",
    value: "",
    expected: false,
  },
  {
    name: "A25 - Null rejected",
    value: null,
    expected: false,
  },
  {
    name: "A26 - Number rejected",
    value: 96,
    expected: false,
  },
  {
    name: "A27 - Oversized text rejected",
    value: "a".repeat(2001),
    expected: false,
  },
  {
    name: "A28 - Approved relevance message",
    value: "Keyword relevance does not affect the resume quality score.",
    expected: true,
  },
  {
    name: "A29 - Approved matched skills count",
    value: "5 relevant skills found",
    expected: true,
  },
  {
    name: "A30 - Unknown version rejected",
    value: "999.999.999",
    expected: false,
  },
];

for (const item of cases) {
  test(item.name, () => {
    assert.equal(
      isApprovedCacheText(item.value),
      item.expected
    );
  });
}

console.log(
  "\n========================================"
);

console.log(
  "FINAL APPROVED CACHE TEXT TEST SUMMARY"
);

console.log(`Total: ${passed + failed}`);
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);

console.log(
  "========================================"
);

if (failed > 0) {
  process.exitCode = 1;
}