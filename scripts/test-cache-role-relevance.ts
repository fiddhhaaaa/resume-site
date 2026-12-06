import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { ROLES } from "../src/data/roles";

import {
  isApprovedCacheText,
} from "../src/lib/cache/approved-text";

import {
  isRelevanceCachePayload,
} from "../src/lib/cache/payload-schema";

import {
  passesCachePrivacyCheck,
} from "../src/lib/cache/payload-privacy";

import {
  extractResumeText,
} from "../src/lib/parsers";

import {
  runScoring,
} from "../src/lib/scoring";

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
  } catch (error) {
    failed++;

    console.error(`FAIL - ${name}`);

    if (error instanceof Error) {
      console.error(error.message);
    }
  }
}

function missing(
  title: string,
  labels: string
): string {
  return (
    `Skills asked for for ${title} roles that we couldn't find: ` +
    labels +
    ". Only add skills you genuinely have."
  );
}

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - ROLE RELEVANCE CACHE TESTS\n"
  );

  const cases = [
    {
      name: "RR01 - Software Developer group",
      value: missing(
        "Software Developer",
        "a programming language, a database, a framework"
      ),
      expected: true,
    },
    {
      name: "RR02 - Data Analyst grouped skills",
      value: missing(
        "Data Analyst",
        "a BI tool (Power BI, Tableau), Python or R"
      ),
      expected: true,
    },
    {
      name: "RR03 - Accountant comma-containing label",
      value: missing(
        "Accountant",
        "accounting software (Tally, QuickBooks, Zoho Books, SAP), excel"
      ),
      expected: true,
    },
    {
      name: "RR04 - Sales Executive grouped skills",
      value: missing(
        "Sales Executive",
        "a CRM tool, negotiation"
      ),
      expected: true,
    },
    {
      name: "RR05 - Digital Marketer skills",
      value: missing(
        "Digital Marketer",
        "seo, google ads"
      ),
      expected: true,
    },
    {
      name: "RR06 - Indian market skills",
      value: missing(
        "Accountant",
        "gst, tds"
      ),
      expected: true,
    },
    {
      name: "RR07 - UAE market skills",
      value: missing(
        "Accountant",
        "vat, ifrs, corporate tax"
      ),
      expected: true,
    },
    {
      name: "RR08 - Unknown role rejected",
      value: missing(
        "Private Candidate",
        "python"
      ),
      expected: false,
    },
    {
      name: "RR09 - Unknown label rejected",
      value: missing(
        "Software Developer",
        "Private Candidate"
      ),
      expected: false,
    },
    {
      name: "RR10 - Unrelated role skill rejected",
      value: missing(
        "Accountant",
        "react"
      ),
      expected: false,
    },
    {
      name: "RR11 - Modified grouped label rejected",
      value: missing(
        "Data Analyst",
        "a BI tool (Power BI, Private Candidate)"
      ),
      expected: false,
    },
    {
      name: "RR12 - Email rejected",
      value: missing(
        "Software Developer",
        "candidate@example.com"
      ),
      expected: false,
    },
    {
      name: "RR13 - Duplicate label rejected",
      value: missing(
        "Software Developer",
        "git, git"
      ),
      expected: false,
    },
    {
      name: "RR14 - Empty labels rejected",
      value: missing(
        "Software Developer",
        ""
      ),
      expected: false,
    },
    {
      name: "RR15 - Appended content rejected",
      value:
        missing("Accountant", "excel") +
        " Private Candidate",
      expected: false,
    },
    {
      name: "RR16 - Approved role coverage message",
      value:
        "Your resume covers the key skills for Data Analyst roles",
      expected: true,
    },
    {
      name: "RR17 - Unknown role coverage rejected",
      value:
        "Your resume covers the key skills for Private Candidate roles",
      expected: false,
    },
    {
      name: "RR18 - Excessive role labels rejected",
      value: missing(
        "Software Developer",
        "a programming language, git, rest api, a database, a framework, docker, ci/cd, unit testing, microservices, linux"
      ),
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

  const buffer = await readFile(
    path.join(
      process.cwd(),
      "tests",
      "fixtures",
      "resumes",
      "single-column",
      "T01_standard.pdf"
    )
  );

  const parsed = await extractResumeText(
    buffer,
    "T01_standard.pdf"
  );

  for (const role of ROLES) {
    for (const level of [
      "fresher",
      "experienced",
    ] as const) {
      for (const applyingTo of [
        "IN",
        "AE",
      ] as const) {
        test(
          `${role.title} - ${level} - ${applyingTo}`,
          () => {
            const baseline = runScoring({
              parsed,
              level,
              applyingTo,
              role: null,
              jobAd: "",
            });

            const result = runScoring({
              parsed,
              level,
              applyingTo,
              role: role.id,
              jobAd: "",
            });

            assert.equal(
              result.total,
              baseline.total,
              "Role changed quality score."
            );

            assert.ok(result.relevance);

            assert.equal(
              result.relevance.status,
              "available"
            );

            assert.equal(
              result.relevance.mode,
              "target-role"
            );

            assert.equal(
              passesCachePrivacyCheck(
                result.relevance
              ),
              true,
              "Privacy validation failed."
            );

            assert.equal(
              isRelevanceCachePayload(
                result.relevance
              ),
              true,
              "Schema validation failed."
            );
          }
        );
      }
    }
  }

  console.log(
    "\n========================================"
  );

  console.log(
    "FINAL ROLE RELEVANCE CACHE TEST SUMMARY"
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
}

main().catch(() => {
  console.error(
    "Role relevance test execution failed."
  );

  process.exitCode = 1;
});