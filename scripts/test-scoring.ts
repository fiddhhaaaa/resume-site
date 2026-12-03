import { readFile } from "node:fs/promises";
import path from "node:path";

import { extractResumeText } from "../src/lib/parsers";

import {
  runScoring,
  getLayoutCaps,
  applyScoreCaps,
  assertScoringEligibility,
} from "../src/lib/scoring";

import { scoreStructure } from "../src/lib/scoring/structure";

import type {
  ScoreInput,
} from "../src/lib/scoring/types";

import type {
  ParsedResume,
} from "../src/lib/parsers/types";

let passed = 0;
let failed = 0;

function check(
  name: string,
  condition: boolean
): void {
  if (condition) {
    passed++;

    console.log(
      `PASS - ${name}`
    );
  } else {
    failed++;

    console.error(
      `FAIL - ${name}`
    );
  }
}

async function loadFixture(
  file: string
): Promise<ParsedResume> {
  const filePath = path.join(
    process.cwd(),
    "tests",
    "fixtures",
    "resumes",
    file
  );

  const buffer = await readFile(
    filePath
  );

  return extractResumeText(
    buffer,
    path.basename(filePath)
  );
}

function createInput(
  parsed: ParsedResume,
  level: ScoreInput["level"] = "experienced"
): ScoreInput {
  return {
    parsed,
    level,
    applyingTo: "IN",
    role: null,
    jobAd: "",
  };
}

function structurePassed(
  input: ScoreInput
): boolean {
  const result = scoreStructure(input);

  return (
    result.max > 0 &&
    result.points === result.max &&
    (result.caps?.length ?? 0) === 0
  );
}

function scoringBlocked(
  input: ScoreInput,
  expectedCode: string
): boolean {
  try {
    runScoring(input);

    return false;
  } catch (error) {
    return (
      error instanceof Error &&
      "code" in error &&
      error.code === expectedCode
    );
  }
}

function withLines(
  original: ParsedResume,
  lines: string[]
): ParsedResume {
  // Synthetic structure-only input.
  // This helper does not test PDF parsing.

  return {
    ...original,

    text: lines.join("\n"),

    lines: lines.map(
      (text, index) => ({
        text,
        page: 1,
        lineNumber: index + 1,
        x: 40,
        y: 800 - index * 17,
        width: 100,
        height: 10,
        items: [],
        source: "raw-text",
      })
    ),
  };
}

async function main(): Promise<void> {
  console.log(
    "POSTING GLOBAL - SCORING INTEGRATION TESTS"
  );

  console.log(
    "\n1. SCORE CAP CALCULATION"
  );

  check(
    "S01: Raw score 95 is capped at 79",
    applyScoreCaps(
      95,
      [{ max: 79, reason: "Layout" }]
    ) === 79
  );

  check(
    "S02: Raw score 70 remains 70",
    applyScoreCaps(
      70,
      [{ max: 79, reason: "Layout" }]
    ) === 70
  );

  check(
    "S03: Raw score 79 remains 79",
    applyScoreCaps(
      79,
      [{ max: 79, reason: "Layout" }]
    ) === 79
  );

  check(
    "S04: No cap preserves raw score",
    applyScoreCaps(95, []) === 95
  );

  check(
    "S05: Lowest applicable cap wins",
    applyScoreCaps(
      95,
      [
        { max: 79, reason: "Layout" },
        { max: 69, reason: "Contact" },
      ]
    ) === 69
  );

  console.log(
    "\n2. VERIFIED PDF LAYOUTS"
  );

  const fixtures = [
    {
      id: "T01",
      file: "single-column/T01_standard.pdf",
      capped: false,
    },
    {
      id: "T02",
      file: "single-column/T02_right_aligned_dates.pdf",
      capped: false,
    },
    {
      id: "T03",
      file: "single-column/T03_centered_header.pdf",
      capped: false,
    },
    {
      id: "T04",
      file: "multi-column/T04_two_columns.pdf",
      capped: true,
    },
    {
      id: "T05",
      file: "multi-column/T05_narrow_sidebar.pdf",
      capped: true,
    },
    {
      id: "T06",
      file: "multi-column/T06_three_columns.pdf",
      capped: true,
    },
    {
      id: "T07",
      file: "mixed-layout/T07_mixed_header.pdf",
      capped: true,
    },
    {
      id: "T08",
      file: "multi-column/T08_staggered_columns.pdf",
      capped: true,
    },
    {
      id: "T10",
      file: "single-column/T10_wrong_contact.pdf",
      capped: false,
    },
    {
      id: "T11",
      file: "mixed-layout/T11_mixed_pages.pdf",
      capped: true,
    },
  ];

  for (const fixture of fixtures) {
    const parsed = await loadFixture(
      fixture.file
    );

    const input = createInput(parsed);

    const layoutCaps =
      getLayoutCaps(input);

    const result =
      runScoring(input);

    check(
      `${fixture.id}: Correct layout cap`,
      fixture.capped
        ? layoutCaps.some(
            (cap) => cap.max === 79
          )
        : layoutCaps.length === 0
    );

    check(
      `${fixture.id}: Score within permitted range`,
      Number.isFinite(result.total) &&
        result.total >= 0 &&
        result.total <= 100 &&
        result.total <= result.rawTotal &&
        (
          !fixture.capped ||
          result.total <= 79
        )
    );

    console.log({
      fixture: fixture.id,
      layout: parsed.layoutKind,
      rawScore: result.rawTotal,
      finalScore: result.total,
    });
  }

  console.log(
    "\n3. CONTACT AND STRUCTURE RULES"
  );

  const original = await loadFixture(
    "single-column/T01_standard.pdf"
  );

  const sameLine = [
    "ASHA TEST",
    "Data Analyst",
    "Calicut, Kerala",
    "+91 98765 43210 | asha.test@example.com",
    "Professional Summary",
    "Data analyst with experience in reporting.",
    "Core Competencies",
    "SQL, Python, Excel, Power BI",
    "Professional Experience",
    "Data Analyst, Example Company",
    "Jan 2022 - Present",
    "Prepared reports and analyzed sales data.",
    "Education",
    "Bachelor of Technology, 2021",
  ];

  const separateLines = [
    ...sameLine.slice(0, 3),
    "+91 98765 43210",
    "asha.test@example.com",
    ...sameLine.slice(4),
  ];

  const sameLineInput = createInput(
    withLines(original, sameLine)
  );

  const separateLinesInput = createInput(
    withLines(original, separateLines)
  );

  check(
    "S06: Same-line contact accepted",
    structurePassed(sameLineInput)
  );

  check(
    "S07: Separate-line contact accepted",
    structurePassed(separateLinesInput)
  );

  const sameResult =
    scoreStructure(sameLineInput);

  const separateResult =
    scoreStructure(separateLinesInput);

  check(
    "S08: Both contact formats receive equal structure points",
    sameResult.points === separateResult.points &&
      sameResult.max === separateResult.max
  );

  const emailFirst = [
    ...sameLine.slice(0, 3),
    "asha.test@example.com | +91 98765 43210",
    ...sameLine.slice(4),
  ];

  check(
    "S09: Email before phone fails structure",
    !structurePassed(
      createInput(
        withLines(original, emailFirst)
      )
    )
  );

  const emailFirstSeparate = [
    ...sameLine.slice(0, 3),
    "asha.test@example.com",
    "+91 98765 43210",
    ...sameLine.slice(4),
  ];

  check(
    "S10: Separate lines with reversed order fail",
    !structurePassed(
      createInput(
        withLines(
          original,
          emailFirstSeparate
        )
      )
    )
  );

  const noEmail = [
    ...sameLine.slice(0, 3),
    "+91 98765 43210",
    ...sameLine.slice(4),
  ];

  check(
    "S11: Missing email fails structure",
    !structurePassed(
      createInput(
        withLines(original, noEmail)
      )
    )
  );

  const noPhone = [
    ...sameLine.slice(0, 3),
    "asha.test@example.com",
    ...sameLine.slice(4),
  ];

  check(
    "S12: Missing phone fails structure",
    !structurePassed(
      createInput(
        withLines(original, noPhone)
      )
    )
  );

  const sameLineProfile = [
    ...sameLine.slice(0, 3),
    "+91 98765 43210 | asha.test@example.com | linkedin.com/in/asha",
    ...sameLine.slice(4),
  ];

  check(
    "S13: Profile link after email accepted",
    structurePassed(
      createInput(
        withLines(
          original,
          sameLineProfile
        )
      )
    )
  );

  const separateProfile = [
    ...separateLines.slice(0, 5),
    "linkedin.com/in/asha",
    "github.com/asha",
    ...separateLines.slice(5),
  ];

  check(
    "S14: Separate professional links accepted",
    structurePassed(
      createInput(
        withLines(
          original,
          separateProfile
        )
      )
    )
  );

  const wrongProfileOrder = [
    ...sameLine.slice(0, 3),
    "+91 98765 43210 | linkedin.com/in/asha | asha.test@example.com",
    ...sameLine.slice(4),
  ];

  check(
    "S15: Profile link before email fails",
    !structurePassed(
      createInput(
        withLines(
          original,
          wrongProfileOrder
        )
      )
    )
  );

  const noTitle = sameLine.filter(
    (_, index) => index !== 1
  );

  check(
    "S16: Experienced resume requires job title",
    !structurePassed(
      createInput(
        withLines(original, noTitle)
      )
    )
  );

  check(
    "S17: Fresher resume accepts optional job title",
    structurePassed(
      createInput(
        withLines(original, noTitle),
        "fresher"
      )
    )
  );

  const wrongSections = [
    ...sameLine.slice(0, 6),
    "Education",
    "Bachelor of Technology, 2021",
    ...sameLine.slice(6, 12),
  ];

  check(
    "S18: Incorrect section order fails",
    !structurePassed(
      createInput(
        withLines(
          original,
          wrongSections
        )
      )
    )
  );

  check(
    "S19: Structure violation creates 79-point cap",
    scoreStructure(
      createInput(
        withLines(original, emailFirst)
      )
    ).caps?.some(
      (cap) => cap.max === 79
    ) === true
  );

  const t01 = await loadFixture(
    "single-column/T01_standard.pdf"
  );

  const t10 = await loadFixture(
    "single-column/T10_wrong_contact.pdf"
  );

  const t01Structure = scoreStructure(
    createInput(t01)
  );

  const t10Structure = scoreStructure(
    createInput(t10)
  );

  check(
    "S20: Actual PDF contact formats receive equal structure scores",
    t01Structure.points === t10Structure.points &&
      t01Structure.max === t10Structure.max &&
      t01Structure.max > 0
  );

  console.log(
    "\n4. UNRELIABLE DOCUMENT PROTECTION"
  );

  const overlapping = await loadFixture(
    "invalid/T12_overlapping_text.pdf"
  );

  check(
    "S21: Overlapping text cannot receive score",
    scoringBlocked(
      createInput(overlapping),
      "UNRELIABLE_EXTRACTION"
    )
  );

  const imageOnly = await loadFixture(
    "invalid/T13_image_only.pdf"
  );

  check(
    "S22: Image-only PDF cannot receive score",
    scoringBlocked(
      createInput(imageOnly),
      "UNREADABLE_DOCUMENT"
    )
  );

  const docx = await loadFixture(
    "docx/T14_standard.docx"
  );

  check(
    "S23: Unverified DOCX cannot receive score",
    scoringBlocked(
      createInput(docx),
      "UNRELIABLE_EXTRACTION"
    )
  );

  const unknownLayout: ParsedResume = {
    ...original,

    layoutKind: "unknown",

    columnCount: null,

    detailedLayout: {
      ...original.detailedLayout,

      columns: {
        status: "unknown",
        count: null,
      },
    },
  };

  check(
    "S24: Unknown layout cannot receive score",
    scoringBlocked(
      createInput(unknownLayout),
      "UNRELIABLE_EXTRACTION"
    )
  );

  check(
    "S25: Unknown layout does not create speculative cap",
    getLayoutCaps(
      createInput(unknownLayout)
    ).length === 0
  );

  let eligible = false;

  try {
    assertScoringEligibility(
      createInput(original)
    );

    eligible = true;
  } catch {
    eligible = false;
  }

  check(
    "S26: Standard verified PDF eligible for scoring",
    eligible
  );

  console.log(
    "\n" + "=".repeat(60)
  );

  console.log(
    "FINAL SCORING TEST SUMMARY"
  );

  console.log(
    "=".repeat(60)
  );

  console.log(
    "Total assertions:",
    passed + failed
  );

  console.log(
    "Passed assertions:",
    passed
  );

  console.log(
    "Failed assertions:",
    failed
  );

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(
    "SCORING TEST EXECUTION ERROR",
    error
  );

  process.exitCode = 1;
});