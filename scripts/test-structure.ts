import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  extractResumeText,
} from "../src/lib/parsers";

import type {
  ParsedResume,
  ParsedLine,
} from "../src/lib/parsers/types";

import {
  preprocessResume,
} from "../src/lib/preprocessing";

import {
  validateResumeStructure,
} from "../src/lib/structure";

import type {
  StructureValidationResult,
  StructureStatus,
} from "../src/lib/structure";

import type {
  Level,
  Market,
} from "../src/lib/types";

let passed = 0;
let failed = 0;

function check(
  name: string,
  condition: boolean
): void {
  if (condition) {
    passed++;
    console.log(`PASS - ${name}`);
  } else {
    failed++;
    console.error(`FAIL - ${name}`);
  }
}

async function loadFixture(
  relativePath: string
): Promise<ParsedResume> {
  const filePath = path.join(
    process.cwd(),
    "tests",
    "fixtures",
    "resumes",
    relativePath
  );

  const buffer = await readFile(filePath);

  return extractResumeText(
    buffer,
    path.basename(filePath)
  );
}

function validate(
  parsed: ParsedResume,
  level: Level = "experienced",
  applyingTo: Market = "IN"
): StructureValidationResult {
  return validateResumeStructure({
    prepared: preprocessResume(parsed),
    level,
    applyingTo,
  });
}

/**
 * Synthetic input for isolated structure tests.
 *
 * The original fixture's verified layout metadata
 * is retained deliberately to isolate logical rules.
 *
 * These synthetic lines do not independently prove
 * physical PDF geometry or extraction reliability.
 */
function withLines(
  original: ParsedResume,
  values: string[]
): ParsedResume {
  const lines: ParsedLine[] = values.map(
    (text, index) => ({
      text,
      page: 1,
      lineNumber: index + 1,
      x: null,
      y: null,
      width: null,
      height: null,
      items: [],
      source: "raw-text",
    })
  );

  return {
    ...original,
    text: values.join("\n"),
    lines,
  };
}

function hasViolation(
  result: StructureValidationResult,
  code: string
): boolean {
  return result.violations.some(
    (violation) =>
      violation.code === code
  );
}

function hasStatus(
  result: StructureValidationResult,
  status: StructureStatus
): boolean {
  const expectedMaximum =
    status === "pass"
      ? 100
      : status === "fail"
        ? 79
        : null;

  return (
    result.status === status &&
    result.maximumScore ===
      expectedMaximum &&
    result.eligibleForHigherScore ===
      (status === "pass")
  );
}

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - STRUCTURE VALIDATION TEST SUITE\n"
  );

  const standard = await loadFixture(
    "single-column/T01_standard.pdf"
  );

  const standardResult = validate(standard);

  const base = [
    "ASHA TEST",
    "Data Analyst",
    "Calicut, Kerala",
    "+91 98765 43210 | asha.test@example.com",
    "Professional Summary",
    "Data analyst with experience in reporting.",
    "Technical Skills",
    "Python, SQL, Excel, Power BI",
    "Professional Experience",
    "Data Analyst, Example Company",
    "January 2023 - December 2025",
    "Developed business intelligence dashboards.",
    "Education",
    "Bachelor of Technology, 2022",
  ];

  function synthetic(
    values: string[],
    level: Level = "experienced",
    market: Market = "IN"
  ): StructureValidationResult {
    return validate(
      withLines(standard, values),
      level,
      market
    );
  }

  console.log("1. STANDARD STRUCTURE\n");

  check(
    "A01 - Standard PDF passes",
    hasStatus(standardResult, "pass")
  );

  check(
    "A02 - All 34 rules evaluated",
    standardResult.rules.length === 34
  );

  check(
    "A03 - No standard PDF violations",
    standardResult.violations.length === 0
  );

  check(
    "A04 - No standard PDF uncertainties",
    standardResult.uncertainties.length === 0
  );

  check(
    "A05 - Rule identifiers are unique",
    new Set(
      standardResult.rules.map(
        (rule) => rule.id
      )
    ).size === standardResult.rules.length
  );

  check(
    "A06 - Rule counts are consistent",
    standardResult.passedRules +
      standardResult.failedRules +
      standardResult.uncertainRules +
      standardResult.notApplicableRules ===
      standardResult.rules.length
  );

  check(
    "A07 - Standard version available",
    standardResult.standardVersion ===
      "1.0.0"
  );

  check(
    "A08 - Synthetic standard passes",
    hasStatus(synthetic(base), "pass")
  );

  console.log("\n2. HEADER AND CONTACT RULES\n");

  const separateContact = [
    ...base.slice(0, 3),
    "+91 98765 43210",
    "asha.test@example.com",
    ...base.slice(4),
  ];

  check(
    "H01 - Same-line contact accepted",
    hasStatus(synthetic(base), "pass")
  );

  check(
    "H02 - Separate-line contact accepted",
    hasStatus(
      synthetic(separateContact),
      "pass"
    )
  );

  const reversedSameLine = [...base];

  reversedSameLine[3] =
    "asha.test@example.com | +91 98765 43210";

  check(
    "H03 - Reversed same-line contact fails",
    hasViolation(
      synthetic(reversedSameLine),
      "H11_CONTACT_ORDER"
    )
  );

  const reversedSeparate = [
    ...base.slice(0, 3),
    "asha.test@example.com",
    "+91 98765 43210",
    ...base.slice(4),
  ];

  check(
    "H04 - Reversed separate contact fails",
    hasViolation(
      synthetic(reversedSeparate),
      "H11_CONTACT_ORDER"
    )
  );

  const missingPhone = [...base];

  missingPhone[3] =
    "asha.test@example.com";

  check(
    "H05 - Missing phone fails",
    hasViolation(
      synthetic(missingPhone),
      "H07_PHONE"
    )
  );

  const missingEmail = [...base];

  missingEmail[3] =
    "+91 98765 43210";

  check(
    "H06 - Missing email fails",
    hasViolation(
      synthetic(missingEmail),
      "H08_EMAIL"
    )
  );

  const noTitle = base.filter(
    (_, index) => index !== 1
  );

  check(
    "H07 - Experienced title required",
    hasViolation(
      synthetic(noTitle),
      "H03_JOB_TITLE"
    )
  );

  check(
    "H08 - Fresher title optional",
    hasStatus(
      synthetic(noTitle, "fresher"),
      "pass"
    )
  );

  const noLocation = base.filter(
    (_, index) => index !== 2
  );

  check(
    "H09 - Missing location fails",
    hasViolation(
      synthetic(noLocation),
      "H05_LOCATION"
    )
  );

  const documentLabel = [
    "CURRICULUM VITAE",
    ...base,
  ];

  check(
    "H10 - Name must appear first",
    hasViolation(
      synthetic(documentLabel),
      "H02_NAME_POSITION"
    )
  );

  const correctLinks = [
    ...base.slice(0, 4),
    "https://linkedin.com/in/asha-test",
    "https://github.com/asha-test",
    ...base.slice(4),
  ];

  check(
    "H11 - Links after email accepted",
    hasStatus(
      synthetic(correctLinks),
      "pass"
    )
  );

  const incorrectLinks = [
    ...base.slice(0, 3),
    "https://linkedin.com/in/asha-test",
    ...base.slice(3),
  ];

  check(
    "H12 - Links before email fail",
    hasViolation(
      synthetic(incorrectLinks),
      "H12_LINK_ORDER"
    )
  );

  const inlineLink = [...base];

  inlineLink[3] +=
    " | https://github.com/asha-test";

  check(
    "H13 - Same-line link after email accepted",
    hasStatus(
      synthetic(inlineLink),
      "pass"
    )
  );

  const inlineWrongLink = [...base];

  inlineWrongLink[3] =
    "+91 98765 43210 | https://github.com/asha-test | asha.test@example.com";

  check(
    "H14 - Same-line link before email fails",
    hasViolation(
      synthetic(inlineWrongLink),
      "H12_LINK_ORDER"
    )
  );

  const interruptedContact = [
    ...base.slice(0, 3),
    "+91 98765 43210",
    "Available immediately",
    "asha.test@example.com",
    ...base.slice(4),
  ];

  check(
    "H15 - Nonconsecutive contact lines fail",
    hasViolation(
      synthetic(interruptedContact),
      "H10_CONTACT_FORMAT"
    )
  );

  const noSeparator = [...base];

  noSeparator[3] =
    "+91 98765 43210 asha.test@example.com";

  check(
    "H16 - Pipe separator is not mandatory",
    hasStatus(
      synthetic(noSeparator),
      "pass"
    )
  );

  const uaeHeader = [...base];

  uaeHeader[2] = "Dubai, UAE";

  uaeHeader[3] =
    "+971 50 123 4567 | asha.test@example.com";

  check(
    "H17 - UAE contact format accepted",
    hasStatus(
      synthetic(
        uaeHeader,
        "experienced",
        "AE"
      ),
      "pass"
    )
  );

  const headerGap = [
    ...base.slice(0, 4),
    "Available immediately",
    ...base.slice(4),
  ];

  check(
    "H18 - Unexpected line before summary fails",
    hasViolation(
      synthetic(headerGap),
      "H13_HEADER_BOUNDARY"
    )
  );

  console.log("\n3. SECTION PRESENCE AND CONTENT\n");

  const noSummary = [
    ...base.slice(0, 4),
    ...base.slice(6),
  ];

  check(
    "S01 - Missing summary fails",
    hasViolation(
      synthetic(noSummary),
      "S01_SUMMARY_PRESENCE"
    )
  );

  const noSkills = [
    ...base.slice(0, 6),
    ...base.slice(8),
  ];

  check(
    "S02 - Missing skills fails",
    hasViolation(
      synthetic(noSkills),
      "S02_SKILLS_PRESENCE"
    )
  );

  const noExperience = [
    ...base.slice(0, 8),
    ...base.slice(12),
  ];

  check(
    "S03 - Experienced resume requires experience",
    hasViolation(
      synthetic(noExperience),
      "S03_EXPERIENCE_PRESENCE"
    )
  );

  check(
    "S04 - Fresher experience is optional",
    hasStatus(
      synthetic(noExperience, "fresher"),
      "pass"
    )
  );

  const noEducation = base.slice(0, 12);

  check(
    "S05 - Missing education fails",
    hasViolation(
      synthetic(noEducation),
      "S04_EDUCATION_PRESENCE"
    )
  );

  const emptySummary = base.filter(
    (_, index) => index !== 5
  );

  check(
    "S06 - Empty summary fails",
    hasViolation(
      synthetic(emptySummary),
      "S01_SUMMARY_CONTENT"
    )
  );

  const emptySkills = base.filter(
    (_, index) => index !== 7
  );

  check(
    "S07 - Empty skills fails",
    hasViolation(
      synthetic(emptySkills),
      "S02_SKILLS_CONTENT"
    )
  );

  const emptyExperience = [
    ...base.slice(0, 9),
    ...base.slice(12),
  ];

  check(
    "S08 - Empty experience fails",
    hasViolation(
      synthetic(emptyExperience),
      "S03_EXPERIENCE_CONTENT"
    )
  );

  const emptyEducation = base.slice(0, 13);

  check(
    "S09 - Empty education fails",
    hasViolation(
      synthetic(emptyEducation),
      "S04_EDUCATION_CONTENT"
    )
  );

  const aliases = [...base];

  aliases[4] = "Career Objective";
  aliases[6] = "Core Competencies";
  aliases[8] = "Employment History";
  aliases[12] = "Academic Qualifications";

  check(
    "S10 - Equivalent headings accepted",
    hasStatus(synthetic(aliases), "pass")
  );

  const optionalProjects = [
    ...base.slice(0, 12),
    "Academic Projects",
    "Developed a sales analytics application.",
    ...base.slice(12),
  ];

  check(
    "S11 - Optional projects accepted",
    hasStatus(
      synthetic(optionalProjects),
      "pass"
    )
  );

  const emptyProjects = [
    ...base.slice(0, 12),
    "Projects",
    ...base.slice(12),
  ];

  check(
    "S12 - Empty optional projects fail",
    hasViolation(
      synthetic(emptyProjects),
      "S11_OPTIONAL_PRACTICAL_CONTENT"
    )
  );

  console.log("\n4. SECTION ORDERING\n");

  const skillsBeforeSummary = [
    ...base.slice(0, 4),
    ...base.slice(6, 8),
    ...base.slice(4, 6),
    ...base.slice(8),
  ];

  check(
    "O01 - Summary must precede skills",
    hasViolation(
      synthetic(skillsBeforeSummary),
      "S05_SUMMARY_BEFORE_SKILLS"
    )
  );

  const experienceBeforeSkills = [
    ...base.slice(0, 6),
    ...base.slice(8, 12),
    ...base.slice(6, 8),
    ...base.slice(12),
  ];

  check(
    "O02 - Skills must precede experience",
    hasViolation(
      synthetic(experienceBeforeSkills),
      "S06_SKILLS_BEFORE_PRACTICAL"
    )
  );

  const educationBeforeSkills = [
    ...base.slice(0, 6),
    ...base.slice(12),
    ...base.slice(6, 12),
  ];

  check(
    "O03 - Education must follow skills",
    hasViolation(
      synthetic(educationBeforeSkills),
      "S07_EDUCATION_AFTER_SKILLS"
    )
  );

  const educationBeforeExperience = [
    ...base.slice(0, 8),
    ...base.slice(12),
    ...base.slice(8, 12),
  ];

  check(
    "O04 - Education must follow experience",
    hasViolation(
      synthetic(educationBeforeExperience),
      "S08_EDUCATION_AFTER_PRACTICAL"
    )
  );

  const additionalCorrect = [
    ...base,
    "Certifications",
    "Data Analytics Fundamentals",
    "Languages",
    "English, Malayalam",
  ];

  check(
    "O05 - Additional sections after education accepted",
    hasStatus(
      synthetic(additionalCorrect),
      "pass"
    )
  );

  const additionalWrong = [
    ...base.slice(0, 12),
    "Certifications",
    "Data Analytics Fundamentals",
    ...base.slice(12),
  ];

  check(
    "O06 - Additional sections before education fail",
    hasViolation(
      synthetic(additionalWrong),
      "S09_ADDITIONAL_AFTER_EDUCATION"
    )
  );

  check(
    "O07 - Summary must be first section",
    hasViolation(
      synthetic(skillsBeforeSummary),
      "S10_SUMMARY_FIRST"
    )
  );

  const projectsAfterEducation = [
    ...base,
    "Projects",
    "Developed an analytics dashboard.",
  ];

  check(
    "O08 - Projects must precede education",
    hasViolation(
      synthetic(projectsAfterEducation),
      "S08_EDUCATION_AFTER_PRACTICAL"
    )
  );

  const fresherProjects = [
    ...base.slice(0, 8),
    "Academic Projects",
    "Developed a reporting application.",
    ...base.slice(12),
  ];

  check(
    "O09 - Fresher projects before education accepted",
    hasStatus(
      synthetic(fresherProjects, "fresher"),
      "pass"
    )
  );

  const duplicateSkills = [
    ...base.slice(0, 8),
    "Core Competencies",
    "Data visualization",
    ...base.slice(8),
  ];

  check(
    "O10 - Consecutive populated skills sections accepted",
    hasStatus(
      synthetic(duplicateSkills),
      "pass"
    )
  );

  console.log("\n5. ACTUAL PDF LAYOUT FIXTURES\n");

  const fixtures: {
    id: string;
    file: string;
    expected: StructureStatus;
  }[] = [
    {
      id: "T01",
      file: "single-column/T01_standard.pdf",
      expected: "pass",
    },
    {
      id: "T02",
      file: "single-column/T02_right_aligned_dates.pdf",
      expected: "pass",
    },
    {
      id: "T03",
      file: "single-column/T03_centered_header.pdf",
      expected: "pass",
    },
    {
      id: "T04",
      file: "multi-column/T04_two_columns.pdf",
      expected: "fail",
    },
    {
      id: "T05",
      file: "multi-column/T05_narrow_sidebar.pdf",
      expected: "fail",
    },
    {
      id: "T06",
      file: "multi-column/T06_three_columns.pdf",
      expected: "fail",
    },
    {
      id: "T07",
      file: "mixed-layout/T07_mixed_header.pdf",
      expected: "fail",
    },
    {
      id: "T08",
      file: "multi-column/T08_staggered_columns.pdf",
      expected: "fail",
    },
    {
      id: "T10",
      file: "single-column/T10_wrong_contact.pdf",
      expected: "pass",
    },
    {
      id: "T11",
      file: "mixed-layout/T11_mixed_pages.pdf",
      expected: "fail",
    },
  ];

  for (const fixture of fixtures) {
    const parsed = await loadFixture(
      fixture.file
    );

    const result = validate(parsed);

    check(
      `${fixture.id} - Expected structure status`,
      hasStatus(result, fixture.expected)
    );

    if (fixture.expected === "fail") {
      check(
        `${fixture.id} - Verified layout violation`,
        hasViolation(
          result,
          "L06_SINGLE_COLUMN"
        ) &&
          result.rules.length === 6
      );
    }

    if (
      result.status !== fixture.expected
    ) {
      console.log(
        JSON.stringify(
          {
            fixture: fixture.id,
            status: result.status,
            violations: result.violations,
            uncertainties: result.uncertainties,
          },
          null,
          2
        )
      );
    }
  }

  console.log("\n6. RELIABILITY SAFEGUARDS\n");

  const overlapping = validate(
    await loadFixture(
      "invalid/T12_overlapping_text.pdf"
    )
  );

  check(
    "R01 - Overlapping PDF is uncertain",
    hasStatus(overlapping, "uncertain")
  );

  check(
    "R02 - Unreliable PDF skips header and sections",
    overlapping.rules.every(
      (rule) => rule.category === "layout"
    )
  );

  const imageOnly = validate(
    await loadFixture(
      "invalid/T13_image_only.pdf"
    )
  );

  check(
    "R03 - Image-only PDF is uncertain",
    hasStatus(imageOnly, "uncertain")
  );

  const docx = validate(
    await loadFixture(
      "docx/T14_standard.docx"
    )
  );

  check(
    "R04 - Unverified DOCX is uncertain",
    hasStatus(docx, "uncertain")
  );

  const unknownLayout = validate({
    ...standard,
    layoutKind: "unknown",
    columnCount: null,
    detailedLayout: {
      ...standard.detailedLayout,
      columns: {
        status: "unknown",
        count: null,
      },
    },
  });

  check(
    "R05 - Unknown layout is uncertain",
    hasStatus(unknownLayout, "uncertain")
  );

  check(
    "R06 - Unknown layout does not create speculative violation",
    !hasViolation(
      unknownLayout,
      "L06_SINGLE_COLUMN"
    )
  );

  const unverifiedReadingOrder = validate({
    ...standard,
    reliability: {
      ...standard.reliability,
      readingOrderReliable: false,
    },
  });

  check(
    "R07 - Unverified reading order blocks structure decision",
    hasStatus(
      unverifiedReadingOrder,
      "uncertain"
    )
  );

  const unverifiedPhysicalLines = validate({
    ...standard,
    reliability: {
      ...standard.reliability,
      physicalLinesVerified: false,
    },
  });

  check(
    "R08 - Unverified physical lines block structure decision",
    hasStatus(
      unverifiedPhysicalLines,
      "uncertain"
    )
  );

  const insufficientLines = synthetic([
    "ASHA TEST",
    "Data Analyst",
    "Calicut, Kerala",
  ]);

  check(
    "R09 - Insufficient lines are uncertain",
    hasStatus(
      insufficientLines,
      "uncertain"
    )
  );

  const inconsistentLayout = validate({
    ...standard,
    columnCount: 2,
  });

  check(
    "R10 - Inconsistent column metadata is uncertain",
    hasStatus(
      inconsistentLayout,
      "uncertain"
    )
  );

  console.log("\n7. RESULT CONTRACT\n");

  const failedStructure =
    synthetic(reversedSameLine);

  check(
    "C01 - Failed structure maximum is 79",
    hasStatus(failedStructure, "fail")
  );

  check(
    "C02 - Failed structure includes violations",
    failedStructure.violations.length > 0
  );

  check(
    "C03 - Violations contain rule identifiers",
    failedStructure.violations.every(
      (violation) =>
        violation.code.length > 0 &&
        violation.message.length > 0
    )
  );

  check(
    "C04 - Contact violation includes line evidence",
    failedStructure.violations.some(
      (violation) =>
        violation.code ===
          "H11_CONTACT_ORDER" &&
        violation.lineIndices.includes(3)
    )
  );

  check(
    "C05 - Uncertain structure has no maximum score",
    unknownLayout.maximumScore === null
  );

  check(
    "C06 - Uncertain structure includes uncertainty evidence",
    unknownLayout.uncertainties.length > 0
  );

  check(
    "C07 - Passing structure is eligible for higher scores",
    standardResult.eligibleForHigherScore
  );

  check(
    "C08 - Failing structure is not eligible for higher scores",
    !failedStructure.eligibleForHigherScore
  );

  check(
    "C09 - Deterministic repeatability",
    JSON.stringify(validate(standard)) ===
      JSON.stringify(standardResult)
  );

  console.log(
    "\n========================================"
  );

  console.log(
    "FINAL STRUCTURE VALIDATION TEST SUMMARY"
  );

  console.log(`Total: ${passed + failed}`);
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);

  console.log(
    `Pass rate: ${
      (
        (passed / (passed + failed)) *
        100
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
    "Structure validation tests failed:",
    error
  );

  process.exitCode = 1;
});