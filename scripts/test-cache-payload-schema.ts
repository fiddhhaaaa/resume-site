import assert from "node:assert/strict";

import {
  readFile,
} from "node:fs/promises";

import {
  extractResumeText,
} from "../src/lib/parsers";

import {
  runScoring,
} from "../src/lib/scoring";

import {
  isQualityCachePayload,
  isRelevanceCachePayload,
} from "../src/lib/cache/payload-schema";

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

    console.error(error);
  }
}

async function main() {
  console.log(
    "\nPOSTING GLOBAL - CACHE PAYLOAD SCHEMA TESTS\n"
  );

  const file =
    "tests/fixtures/resumes/single-column/T01_standard.pdf";

  const buffer = await readFile(file);

  const parsed = await extractResumeText(
    buffer,
    "T01_standard.pdf"
  );

  const result = runScoring({
    parsed,
    level: "experienced",
    applyingTo: "IN",
    role: null,
    jobAd: "",
  });

  assert.ok(result.quality);
  assert.ok(result.relevance);

  const quality = result.quality;
  const relevance = result.relevance;

  await test(
    "V01 - Actual quality result accepted",
    () => {
      assert.equal(
        isQualityCachePayload(quality),
        true
      );
    }
  );

  await test(
    "V02 - Actual relevance result accepted",
    () => {
      assert.equal(
        isRelevanceCachePayload(relevance),
        true
      );
    }
  );

  await test(
    "V03 - Raw resume field rejected",
    () => {
      assert.equal(
        isQualityCachePayload({
          ...quality,
          resumeText: "Private resume content",
        }),
        false
      );
    }
  );

  await test(
    "V04 - Nested candidate name rejected",
    () => {
      const copy = structuredClone(quality);

      Object.assign(copy.structure, {
        candidateName: "Example Candidate",
      });

      assert.equal(
        isQualityCachePayload(copy),
        false
      );
    }
  );

  await test(
    "V05 - Personal message rejected",
    () => {
      const copy = structuredClone(quality);

      copy.modules[0].criteria[0].message =
        "Worked at Example Company.";

      assert.equal(
        isQualityCachePayload(copy),
        false
      );
    }
  );

  await test(
    "V06 - Unexpected evidence field rejected",
    () => {
      const copy = structuredClone(quality);

      Object.assign(
        copy.modules[0].criteria[0].evidence,
        {
          text: "Private resume sentence",
        }
      );

      assert.equal(
        isQualityCachePayload(copy),
        false
      );
    }
  );

  await test(
    "V07 - Invalid score rejected",
    () => {
      assert.equal(
        isQualityCachePayload({
          ...quality,
          finalScore: 150,
        }),
        false
      );
    }
  );

  await test(
    "V08 - NaN score rejected",
    () => {
      assert.equal(
        isQualityCachePayload({
          ...quality,
          rawScore: NaN,
        }),
        false
      );
    }
  );

  await test(
    "V09 - Missing module rejected",
    () => {
      assert.equal(
        isQualityCachePayload({
          ...quality,
          modules: quality.modules.slice(1),
        }),
        false
      );
    }
  );

  await test(
    "V10 - Duplicate module rejected",
    () => {
      const copy = structuredClone(quality);

      copy.modules[1] = copy.modules[0];

      assert.equal(
        isQualityCachePayload(copy),
        false
      );
    }
  );

  await test(
    "V11 - Incorrect score aggregation rejected",
    () => {
      assert.equal(
        isQualityCachePayload({
          ...quality,
          earnedPoints: 0,
        }),
        false
      );
    }
  );

  await test(
    "V12 - Incorrect criterion points rejected",
    () => {
      const copy = structuredClone(quality);

      copy.modules[0].criteria[0].points =
        100;

      assert.equal(
        isQualityCachePayload(copy),
        false
      );
    }
  );

  await test(
    "V13 - Unknown scoring version rejected",
    () => {
      assert.equal(
        isQualityCachePayload({
          ...quality,
          version: "999.0.0",
        }),
        false
      );
    }
  );

  await test(
    "V14 - Unscorable result not cached",
    () => {
      assert.equal(
        isQualityCachePayload({
          ...quality,
          status: "unscorable",
          rawScore: null,
          finalScore: null,
        }),
        false
      );
    }
  );

  await test(
    "V15 - Null quality payload rejected",
    () => {
      assert.equal(
        isQualityCachePayload(null),
        false
      );
    }
  );

  await test(
    "V16 - Array quality payload rejected",
    () => {
      assert.equal(
        isQualityCachePayload([]),
        false
      );
    }
  );

  await test(
    "V17 - Job description field rejected",
    () => {
      assert.equal(
        isRelevanceCachePayload({
          ...relevance,
          jobAd: "Private job description",
        }),
        false
      );
    }
  );

  await test(
    "V18 - Invalid relevance score rejected",
    () => {
      assert.equal(
        isRelevanceCachePayload({
          ...relevance,
          score: 150,
        }),
        false
      );
    }
  );

  await test(
    "V19 - Inconsistent relevance rejected",
    () => {
      assert.equal(
        isRelevanceCachePayload({
          ...relevance,
          status: "available",
          score: 90,
        }),
        false
      );
    }
  );

  await test(
    "V20 - Private relevance note rejected",
    () => {
      assert.equal(
        isRelevanceCachePayload({
          ...relevance,
          notes: [
            "Contact candidate@example.com",
          ],
        }),
        false
      );
    }
  );

  await test(
    "V21 - Approved relevance result accepted",
    () => {
      assert.equal(
        isRelevanceCachePayload({
          status: "available",
          mode: "job-description",
          score: 80,
          version: "legacy-keywords-1.0.0",

          module: {
            id: "keywords",
            label: "Keywords and skills",
            points: 20,
            max: 25,
            issues: [],
            passed: [
              "5 relevant skills found",
            ],
            tips: [],
          },

          notes: [
            "Keyword relevance does not affect the resume quality score.",
          ],
        }),
        true
      );
    }
  );

  await test(
    "V22 - Incorrect relevance calculation rejected",
    () => {
      assert.equal(
        isRelevanceCachePayload({
          status: "available",
          mode: "job-description",
          score: 99,
          version: "legacy-keywords-1.0.0",

          module: {
            id: "keywords",
            label: "Keywords and skills",
            points: 20,
            max: 25,
            issues: [],
            passed: [],
            tips: [],
          },

          notes: [],
        }),
        false
      );
    }
  );

  await test(
    "V23 - Report credentials rejected",
    () => {
      assert.equal(
        isQualityCachePayload({
          ...quality,
          token: "private-report-token",
          claimId: "private-claim-id",
        }),
        false
      );
    }
  );

  await test(
    "V24 - JSON round trip preserves valid quality",
    () => {
      const restored = JSON.parse(
        JSON.stringify(quality)
      );

      assert.equal(
        isQualityCachePayload(restored),
        true
      );
    }
  );

  console.log(
    "\n========================================"
  );

  console.log(
    "FINAL CACHE PAYLOAD SCHEMA TEST SUMMARY"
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

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});