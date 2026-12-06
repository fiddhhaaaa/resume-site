import assert from "node:assert/strict";

import {
  passesCachePrivacyCheck,
} from "../src/lib/cache/payload-privacy";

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
  "\nPOSTING GLOBAL - CACHE PRIVACY TESTS\n"
);

test("P01 - Approved numerical fields accepted", () => {
  assert.equal(
    passesCachePrivacyCheck({
      rawScore: 96,
      finalScore: 96,
      coverage: 94,
    }),
    true
  );
});

test("P02 - Approved scoring message accepted", () => {
  assert.equal(
    passesCachePrivacyCheck({
      message:
        "Resume text was reliably extracted.",
    }),
    true
  );
});

test("P03 - Nested evidence accepted", () => {
  assert.equal(
    passesCachePrivacyCheck({
      evidence: {
        lineIndices: [0, 1, 2],
        sectionId: "summary",
      },
    }),
    true
  );
});

test("P04 - Raw resume text field rejected", () => {
  assert.equal(
    passesCachePrivacyCheck({
      rawText: "Private resume content",
    }),
    false
  );
});

test("P05 - Job description field rejected", () => {
  assert.equal(
    passesCachePrivacyCheck({
      jobAd: "Private job description",
    }),
    false
  );
});

test("P06 - Email field rejected", () => {
  assert.equal(
    passesCachePrivacyCheck({
      email: "candidate@example.com",
    }),
    false
  );
});

test("P07 - Email inside message rejected", () => {
  assert.equal(
    passesCachePrivacyCheck({
      message:
        "Contact candidate@example.com",
    }),
    false
  );
});

test("P08 - Phone number inside message rejected", () => {
  assert.equal(
    passesCachePrivacyCheck({
      message: "Phone +91 98765 43210",
    }),
    false
  );
});

test("P09 - Personal URL rejected", () => {
  assert.equal(
    passesCachePrivacyCheck({
      message:
        "https://example.com/profile",
    }),
    false
  );
});

test("P10 - Nested unexpected field rejected", () => {
  assert.equal(
    passesCachePrivacyCheck({
      evidence: {
        lineIndices: [1, 2],
        originalText: "Private content",
      },
    }),
    false
  );
});

test("P11 - Resume buffer field rejected", () => {
  assert.equal(
    passesCachePrivacyCheck({
      buffer: Buffer.from("resume"),
    }),
    false
  );
});

test("P12 - Report token rejected", () => {
  assert.equal(
    passesCachePrivacyCheck({
      token: "private-report-token",
    }),
    false
  );
});

test("P13 - Claim ID rejected", () => {
  assert.equal(
    passesCachePrivacyCheck({
      claimId: "private-claim-id",
    }),
    false
  );
});

test("P14 - NaN rejected", () => {
  assert.equal(
    passesCachePrivacyCheck({
      score: NaN,
    }),
    false
  );
});

test("P15 - Infinity rejected", () => {
  assert.equal(
    passesCachePrivacyCheck({
      score: Infinity,
    }),
    false
  );
});

test("P16 - Circular object rejected", () => {
  const payload: Record<
    string,
    unknown
  > = {};

  payload.structure = payload;

  assert.equal(
    passesCachePrivacyCheck(payload),
    false
  );
});

test("P17 - Oversized message rejected", () => {
  assert.equal(
    passesCachePrivacyCheck({
      message: "a".repeat(2001),
    }),
    false
  );
});

test("P18 - Null root rejected", () => {
  assert.equal(
    passesCachePrivacyCheck(null),
    false
  );
});

test("P19 - Array root rejected", () => {
  assert.equal(
    passesCachePrivacyCheck([]),
    false
  );
});

test("P20 - Nullable score accepted", () => {
  assert.equal(
    passesCachePrivacyCheck({
      score: null,
      status: "not-requested",
    }),
    true
  );
});

test("P21 - Shared evidence references accepted", () => {
  const evidence = {
    lineIndices: [1, 2],
  };

  assert.equal(
    passesCachePrivacyCheck({
      criteria: [
        { evidence },
        { evidence },
      ],
    }),
    true
  );
});

test("P22 - Control characters rejected", () => {
  assert.equal(
    passesCachePrivacyCheck({
      message: "Invalid\u0000message",
    }),
    false
  );
});

test("P23 - Approved percentage message accepted", () => {
  assert.equal(
    passesCachePrivacyCheck({
      message:
        "This provisional score is based on 94% assessment coverage.",
    }),
    true
  );
});

test("P24 - Unknown personal field rejected", () => {
  assert.equal(
    passesCachePrivacyCheck({
      candidateName: "Example Candidate",
    }),
    false
  );
});

console.log(
  "\n========================================"
);

console.log(
  "FINAL CACHE PRIVACY TEST SUMMARY"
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