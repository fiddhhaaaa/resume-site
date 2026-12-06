import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  isApprovedCacheText,
} from "../src/lib/cache/approved-text";

import {
  isApprovedRelevanceText,
} from "../src/lib/cache/relevance-text";

import {
  passesCachePrivacyCheck,
} from "../src/lib/cache/payload-privacy";

import {
  isRelevanceCachePayload,
} from "../src/lib/cache/payload-schema";

import {
  extractResumeText,
} from "../src/lib/parsers";

import {
  runScoring,
} from "../src/lib/scoring";

let passed = 0;
let failed = 0;

async function test(
  name: string,
  callback: () => void | Promise<void>
): Promise<void> {
  try {
    await callback();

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

function missingSkills(
  skills: string
): string {
  return (
    "Skills asked for in this job ad that we couldn't find: " +
    skills +
    ". Only add skills you genuinely have."
  );
}

function listOnly(
  count: number,
  skills: string
): string {
  return (
    `${count} ${count === 1 ? "skill" : "skills"}` +
    ` appear only in your Skills list (${skills}).` +
    " Show them in a project or job bullet too," +
    " for example “Built a REST API with Node.js and PostgreSQL”."
  );
}

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - RELEVANCE CACHE TEXT TESTS\n"
  );

  const cases: {
    name: string;
    value: unknown;
    expected: boolean;
  }[] = [
    {
      name: "R01 - Actual rejected message accepted",
      value: missingSkills(
        "javascript, rest api, postgresql"
      ),
      expected: true,
    },
    {
      name: "R02 - Single canonical skill accepted",
      value: missingSkills("python"),
      expected: true,
    },
    {
      name: "R03 - Multiple canonical skills accepted",
      value: missingSkills(
        "python, sql, javascript, git"
      ),
      expected: true,
    },
    {
      name: "R04 - Punctuation in canonical skills accepted",
      value: missingSkills(
        "c++, c#, .net, node.js, ci/cd"
      ),
      expected: true,
    },
    {
      name: "R05 - Nontechnical skills accepted",
      value: missingSkills(
        "financial reporting, bookkeeping, payroll"
      ),
      expected: true,
    },
    {
      name: "R06 - Nine canonical skills accepted",
      value: missingSkills(
        "python, java, javascript, typescript, sql, git, docker, aws, azure"
      ),
      expected: true,
    },
    {
      name: "R07 - Unknown skill rejected",
      value: missingSkills(
        "unknown private skill"
      ),
      expected: false,
    },
    {
      name: "R08 - Personal name rejected",
      value: missingSkills(
        "python, Example Candidate"
      ),
      expected: false,
    },
    {
      name: "R09 - Email rejected",
      value: missingSkills(
        "candidate@example.com"
      ),
      expected: false,
    },
    {
      name: "R10 - Phone number rejected",
      value: missingSkills(
        "+91 98765 43210"
      ),
      expected: false,
    },
    {
      name: "R11 - Private URL rejected",
      value: missingSkills(
        "https://example.com/private"
      ),
      expected: false,
    },
    {
      name: "R12 - Duplicate skills rejected",
      value: missingSkills(
        "python, python"
      ),
      expected: false,
    },
    {
      name: "R13 - Empty skill list rejected",
      value: missingSkills(""),
      expected: false,
    },
    {
      name: "R14 - Excessive skill count rejected",
      value: missingSkills(
        "python, java, javascript, typescript, sql, git, docker, aws, azure, linux"
      ),
      expected: false,
    },
    {
      name: "R15 - Appended private text rejected",
      value:
        missingSkills("python") +
        " Example Candidate",
      expected: false,
    },
    {
      name: "R16 - Modified template rejected",
      value:
        "Private information: python.",
      expected: false,
    },
    {
      name: "R17 - Noncanonical alias rejected",
      value: missingSkills("postgres"),
      expected: false,
    },
    {
      name: "R18 - Single list-only skill accepted",
      value: listOnly(1, "python"),
      expected: true,
    },
    {
      name: "R19 - Multiple list-only skills accepted",
      value: listOnly(
        3,
        "python, sql, git"
      ),
      expected: true,
    },
    {
      name: "R20 - Truncated list-only skills accepted",
      value: listOnly(
        6,
        "python, sql, git, docker"
      ),
      expected: true,
    },
    {
      name: "R21 - Incorrect displayed count rejected",
      value: listOnly(
        3,
        "python, sql"
      ),
      expected: false,
    },
    {
      name: "R22 - Private list-only content rejected",
      value: listOnly(
        2,
        "python, Example Candidate"
      ),
      expected: false,
    },
    {
      name: "R23 - Zero count rejected",
      value: listOnly(0, "python"),
      expected: false,
    },
    {
      name: "R24 - Duplicate list-only skills rejected",
      value: listOnly(
        2,
        "python, python"
      ),
      expected: false,
    },
    {
      name: "R25 - Invalid singular or plural rejected",
      value: listOnly(
        1,
        "python"
      ).replace(
        "1 skill appear",
        "1 skills appear"
      ),
      expected: false,
    },
    {
      name: "R26 - Null rejected",
      value: null,
      expected: false,
    },
    {
      name: "R27 - Oversized message rejected",
      value: "a".repeat(2001),
      expected: false,
    },
    {
      name: "R28 - Control characters rejected",
      value: missingSkills(
        "python\nsql"
      ),
      expected: false,
    },
  ];

  for (const item of cases) {
    await test(item.name, () => {
      assert.equal(
        isApprovedRelevanceText(item.value),
        item.expected
      );

      assert.equal(
        isApprovedCacheText(item.value),
        item.expected
      );
    });
  }

  const fixturePath = path.join(
    process.cwd(),
    "tests",
    "fixtures",
    "resumes",
    "single-column",
    "T01_standard.pdf"
  );

  const buffer = await readFile(fixturePath);

  const parsed = await extractResumeText(
    buffer,
    "T01_standard.pdf"
  );

  const result = runScoring({
    parsed,
    level: "experienced",
    applyingTo: "IN",
    role: null,
    jobAd:
      "Python SQL JavaScript PostgreSQL REST API Git",
  });

  await test(
    "R29 - Actual quality score remains 96",
    () => {
      assert.equal(result.total, 96);
    }
  );

  await test(
    "R30 - Actual relevance score remains 48",
    () => {
      assert.equal(
        result.relevance?.score,
        48
      );

      assert.equal(
        result.relevance?.status,
        "available"
      );
    }
  );

  await test(
    "R31 - Actual relevance passes privacy validation",
    () => {
      assert.equal(
        passesCachePrivacyCheck(
          result.relevance
        ),
        true
      );
    }
  );

  await test(
    "R32 - Actual relevance passes schema validation",
    () => {
      assert.equal(
        isRelevanceCachePayload(
          result.relevance
        ),
        true
      );
    }
  );

  await test(
    "R33 - Private content inside actual relevance rejected",
    () => {
      assert.ok(result.relevance);

      const modified = structuredClone(
        result.relevance
      );

      assert.ok(modified.module);
      assert.ok(
        modified.module.issues.length > 0
      );

      modified.module.issues[0].message =
        missingSkills(
          "python, Example Candidate"
        );

      assert.equal(
        isRelevanceCachePayload(modified),
        false
      );
    }
  );

  await test(
    "R34 - JSON round trip preserves valid relevance",
    () => {
      const restored = JSON.parse(
        JSON.stringify(result.relevance)
      );

      assert.equal(
        isRelevanceCachePayload(restored),
        true
      );
    }
  );

  await test(
    "R35 - Existing quality text remains approved",
    () => {
      assert.equal(
        isApprovedCacheText(
          "Posting Global Resume Quality Score"
        ),
        true
      );

      assert.equal(
        isApprovedCacheText("QC_EMAIL"),
        true
      );

      assert.equal(
        isApprovedCacheText(
          "Email address identified in the header."
        ),
        true
      );
    }
  );

  console.log(
    "\n========================================"
  );

  console.log(
    "FINAL RELEVANCE CACHE TEXT TEST SUMMARY"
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

main().catch((error: unknown) => {
  console.error(
    "Relevance cache test execution failed."
  );

  if (error instanceof Error) {
    console.error(error.message);
  }

  process.exitCode = 1;
});