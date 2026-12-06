import assert from "node:assert/strict";

import { readFile } from "node:fs/promises";

import path from "node:path";

import {
  extractResumeText,
} from "../src/lib/parsers";

import {
  preprocessResume,
} from "../src/lib/preprocessing";

import {
  validateResumeStructure,
} from "../src/lib/structure";

import {
  QUALITY_CONFIG,
} from "../src/config/quality";

import {
  scoreQualityStructure,
} from "../src/lib/quality/structure";

import {
  scoreQualityReadability,
} from "../src/lib/quality/readability";

import {
  scoreQualityContact,
} from "../src/lib/quality/contact";

import {
  scoreQualitySections,
} from "../src/lib/quality/sections";

import {
  scoreQualitySummary,
} from "../src/lib/quality/summary";

import {
  scoreQualitySkills,
  extractQualitySkillEntries,
} from "../src/lib/quality/skills";

import {
  scoreQualityAchievements,
  extractQualityStatements,
} from "../src/lib/quality/achievements";

import type {
  QualityInput,
  QualityModuleResult,
} from "../src/lib/quality/types";

import type {
  Level,
} from "../src/lib/types";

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
    console.error(error);
  }
}

async function loadInput(
  relativePath: string,
  level: Level = "experienced"
): Promise<QualityInput> {
  const filePath = path.join(
    process.cwd(),
    "tests",
    "fixtures",
    "resumes",
    relativePath
  );

  const buffer =
    await readFile(filePath);

  const parsed =
    await extractResumeText(
      buffer,
      path.basename(filePath)
    );

  const prepared =
    preprocessResume(parsed);

  const structure =
    validateResumeStructure({
      prepared,
      level,
      applyingTo: "IN",
    });

  return {
    prepared,
    structure,
    level,
    applyingTo: "IN",
  };
}

function withLines(
  input: QualityInput,
  lines: string[],
  level: Level = input.level
): QualityInput {
  // Synthetic content tests retain the
  // verified fixture layout metadata.
  // They do not test PDF geometry.

  const parsed = {
    ...input.prepared.original,

    text: lines.join("\n"),

    lines: lines.map(
      (text, index) => ({
        text,
        page: 1,
        lineNumber: index + 1,
        x: null,
        y: null,
        width: null,
        height: null,
        items: [],
        source: "raw-text" as const,
      })
    ),
  };

  const prepared =
    preprocessResume(parsed);

  return {
    ...input,
    level,
    prepared,

    structure:
      validateResumeStructure({
        prepared,
        level,
        applyingTo: input.applyingTo,
      }),
  };
}

function scoreAll(
  input: QualityInput
): QualityModuleResult[] {
  return [
    scoreQualityStructure(input),
    scoreQualityReadability(input),
    scoreQualityContact(input),
    scoreQualitySections(input),
    scoreQualitySummary(input),
    scoreQualitySkills(input),
    scoreQualityAchievements(input),
  ];
}

function criterion(
  module: QualityModuleResult,
  id: string
) {
  const result =
    module.criteria.find(
      (item) => item.id === id
    );

  assert.ok(
    result,
    `Criterion not found: ${id}`
  );

  return result;
}

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - QUALITY MODULE TESTS\n"
  );

  const standard = await loadInput(
    "single-column/T01_standard.pdf"
  );

  const separate = await loadInput(
    "single-column/T10_wrong_contact.pdf"
  );

  const mixed = await loadInput(
    "mixed-layout/T11_mixed_pages.pdf"
  );

  const modules = scoreAll(standard);

  const baseLines = [
    "ASHA TEST",
    "Data Analyst",
    "Calicut, Kerala",
    "+91 98765 43210 | asha.test@example.com",
    "Professional Summary",
    "Data analyst with experience in business reporting and data preparation. Skilled in SQL, Python and Excel, with a focus on developing dashboards and improving the clarity of business performance reports.",
    "Technical Skills",
    "Python, SQL, Excel, Power BI, C++, C#, .NET, Node.js",
    "Professional Experience",
    "Data Analyst, Example Company",
    "January 2023 - December 2025",
    "Developed dashboards using Python and SQL.",
    "Automated reporting processes and improved efficiency.",
    "Prepared analytical reports using Excel.",
    "Improved reporting efficiency by 25 percent.",
    "Education",
    "Bachelor of Technology, Example University, 2022",
  ];

  const synthetic =
    withLines(standard, baseLines);

  // MODULE CONTRACTS

  test("M01 - Seven quality modules", () => {
    assert.equal(modules.length, 7);
  });

  test("M02 - Configured total is 100", () => {
    assert.equal(
      modules.reduce(
        (sum, module) =>
          sum + module.max,
        0
      ),
      100
    );
  });

  for (const module of modules) {
    test(
      `M03 - ${module.id} configured weight`,
      () => {
        assert.equal(
          module.max,
          QUALITY_CONFIG.weights[
            module.id
          ]
        );
      }
    );

    test(
      `M04 - ${module.id} score boundaries`,
      () => {
        assert.ok(
          Number.isFinite(module.points)
        );

        assert.ok(module.points >= 0);

        assert.ok(
          module.points <=
            module.assessedMax
        );

        assert.equal(
          module.assessedMax +
            module.unassessedMax,
          module.max
        );
      }
    );

    test(
      `M05 - ${module.id} criterion identifiers`,
      () => {
        assert.equal(
          new Set(
            module.criteria.map(
              (item) => item.id
            )
          ).size,
          module.criteria.length
        );
      }
    );
  }

  test("M06 - Deterministic modules", () => {
    assert.deepEqual(
      scoreAll(standard),
      modules
    );
  });

  // STRUCTURE

  test("S01 - Standard structure earns 10", () => {
    assert.equal(
      scoreQualityStructure(standard).points,
      10
    );
  });

  test("S02 - Separate contact lines accepted", () => {
    assert.equal(
      scoreQualityStructure(separate).points,
      10
    );
  });

  test("S03 - Mixed header and sections unassessed", () => {
    const result =
      scoreQualityStructure(mixed);

    assert.equal(result.assessedMax, 0);
    assert.equal(result.unassessedMax, 10);
  });

  // READABILITY

  test("R01 - Single-column layout earns 3", () => {
    assert.equal(
      criterion(
        scoreQualityReadability(standard),
        "QR_COLUMNS"
      ).points,
      3
    );
  });

  test("R02 - Mixed-column layout earns zero", () => {
    assert.equal(
      criterion(
        scoreQualityReadability(mixed),
        "QR_COLUMNS"
      ).points,
      0
    );
  });

  test("R03 - Unknown tables not awarded points", () => {
    const input: QualityInput = {
      ...standard,

      prepared: {
        ...standard.prepared,

        original: {
          ...standard.prepared.original,

          detailedLayout: {
            ...standard.prepared.original
              .detailedLayout,

            tables: {
              status: "unknown",
              count: null,
            },
          },
        },
      },
    };

    assert.equal(
      criterion(
        scoreQualityReadability(input),
        "QR_TABLES_TEXTBOXES"
      ).points,
      null
    );
  });

  // CONTACT

  test("C01 - Standard contact earns 10", () => {
    assert.equal(
      scoreQualityContact(standard).points,
      10
    );
  });

  test("C02 - Separate contact earns same points", () => {
    assert.equal(
      scoreQualityContact(separate).points,
      scoreQualityContact(standard).points
    );
  });

  test("C03 - Email outside header does not count", () => {
    const lines = baseLines.map(
      (line, index) =>
        index === 3
          ? "+91 98765 43210"
          : line
    );

    lines.push(
      "References",
      "reference@example.com"
    );

    assert.equal(
      criterion(
        scoreQualityContact(
          withLines(standard, lines)
        ),
        "QC_EMAIL"
      ).points,
      0
    );
  });

  // SECTION COMPLETENESS

  test("E01 - Populated education recognized", () => {
    assert.equal(
      criterion(
        scoreQualitySections(synthetic),
        "QSE_EDUCATION"
      ).points,
      3
    );
  });

  test("E02 - Employment dates recognized", () => {
    assert.equal(
      criterion(
        scoreQualitySections(synthetic),
        "QSE_DATES"
      ).points,
      3
    );
  });

  test("E03 - Empty education loses points", () => {
    const lines =
      baseLines.slice(0, -1);

    assert.equal(
      criterion(
        scoreQualitySections(
          withLines(standard, lines)
        ),
        "QSE_EDUCATION"
      ).points,
      0
    );
  });

  // SUMMARY

  test("U01 - Populated summary recognized", () => {
    assert.equal(
      criterion(
        scoreQualitySummary(synthetic),
        "QSU_PRESENCE"
      ).points,
      2
    );
  });

  test("U02 - Missing summary earns zero", () => {
    const lines = baseLines.filter(
      (_, index) =>
        index !== 4 &&
        index !== 5
    );

    assert.equal(
      scoreQualitySummary(
        withLines(standard, lines)
      ).points,
      0
    );
  });

  test("U03 - Generic phrases reduce specificity", () => {
    const lines = [...baseLines];

    lines[5] =
      "Hardworking team player seeking a challenging position.";

    assert.equal(
      criterion(
        scoreQualitySummary(
          withLines(standard, lines)
        ),
        "QSU_CLARITY"
      ).points,
      0
    );
  });

  // SKILLS

  test("K01 - Technical punctuation preserved", () => {
    assert.deepEqual(
      extractQualitySkillEntries([
        "Programming: C++, C#, .NET, Node.js, CI/CD, Power BI",
      ]),
      [
        "C++",
        "C#",
        ".NET",
        "Node.js",
        "CI/CD",
        "Power BI",
      ]
    );
  });

  test("K02 - Duplicate skills lose points", () => {
    const lines = [...baseLines];

    lines[7] =
      "Python, Python, SQL, SQL";

    assert.ok(
      criterion(
        scoreQualitySkills(
          withLines(standard, lines)
        ),
        "QSK_DUPLICATION"
      ).points! < 2
    );
  });

  test("K03 - Unknown skills accepted as entries", () => {
    const lines = [...baseLines];

    lines[7] =
      "ExampleTool, ExampleFramework, ExamplePlatform, ExampleMethod, ExampleSystem";

    assert.equal(
      criterion(
        scoreQualitySkills(
          withLines(standard, lines)
        ),
        "QSK_ENTRIES"
      ).points,
      3
    );
  });

  // ACHIEVEMENTS

  test("A01 - Repeated statements counted once", () => {
    const repeated = [
      ...baseLines.slice(0, 15),
      baseLines[11],
      ...baseLines.slice(15),
    ];

    assert.equal(
      extractQualityStatements(
        withLines(standard, repeated)
      ).length,
      extractQualityStatements(
        synthetic
      ).length
    );
  });

  test("A02 - Contextual numbers recognized", () => {
    assert.ok(
      criterion(
        scoreQualityAchievements(synthetic),
        "QA_QUANTIFICATION"
      ).points! > 0
    );
  });

  test("A03 - Dates alone are not quantification", () => {
    const lines = baseLines.filter(
      (line) =>
        !line.includes("25 percent")
    );

    assert.equal(
      criterion(
        scoreQualityAchievements(
          withLines(standard, lines)
        ),
        "QA_QUANTIFICATION"
      ).points,
      0
    );
  });

  test("A04 - Missing numbers do not erase other points", () => {
    const lines = baseLines.filter(
      (line) =>
        !line.includes("25 percent")
    );

    assert.ok(
      scoreQualityAchievements(
        withLines(standard, lines)
      ).points > 0
    );
  });

  test("A05 - Fresher achievement weight remains 25", () => {
    assert.equal(
      scoreQualityAchievements(
        withLines(
          standard,
          baseLines,
          "fresher"
        )
      ).max,
      25
    );
  });

  test("A06 - Fresher section weight remains 15", () => {
    assert.equal(
      scoreQualitySections(
        withLines(
          standard,
          baseLines,
          "fresher"
        )
      ).max,
      15
    );
  });

  // FINAL SUMMARY

  const total = passed + failed;

  console.log(
    "\n========================================"
  );

  console.log(
    "FINAL QUALITY MODULE TEST SUMMARY"
  );

  console.log(`Total: ${total}`);
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);

  console.log(
    `Pass rate: ${
      total === 0
        ? "0.00"
        : (
            (passed / total) * 100
          ).toFixed(2)
    }%`
  );

  console.log(
    "========================================"
  );

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(
    "Quality module test failed:",
    error
  );

  process.exitCode = 1;
});