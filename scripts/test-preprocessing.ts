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
  normalizeLine,
  normalizeText,
  normalizeHeading,
  normalizeForComparison,
  identifySectionHeading,
  getSectionsById,
  getSectionForLine,
} from "../src/lib/preprocessing";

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

/**
 * Synthetic input for isolated preprocessing tests.
 * These lines do not represent verified PDF geometry.
 */
function withLines(
  original: ParsedResume,
  values: string[]
): ParsedResume {
  const lines: ParsedLine[] = values.map(
    (text, index) => ({
      text,
      page: null,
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
    physicalLines: [],
    pageData: [],
    reliability: {
      ...original.reliability,
      status: "uncertain",
      physicalLinesVerified: false,
      readingOrderReliable: false,
      warnings: [],
    },
  };
}

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - PREPROCESSING TEST SUITE\n"
  );

  console.log("1. NORMALIZATION\n");

  const technicalTerms =
    "C++ C# .NET Node.js CI/CD Power BI";

  check(
    "N01 - Preserve technical terminology",
    normalizeLine(technicalTerms) ===
      technicalTerms
  );

  check(
    "N02 - Normalize repeated whitespace",
    normalizeLine("  Python   SQL\tExcel  ") ===
      "Python SQL Excel"
  );

  check(
    "N03 - Normalize non-breaking spaces",
    normalizeLine("Power\u00A0BI") ===
      "Power BI"
  );

  check(
    "N04 - Normalize ligatures",
    normalizeLine("e\uFB03ciency") ===
      "efficiency"
  );

  check(
    "N05 - Preserve meaningful punctuation",
    normalizeLine(
      "Python; SQL | REST APIs"
    ) === "Python; SQL | REST APIs"
  );

  check(
    "N06 - Normalize line endings",
    normalizeText(
      "Python\r\n\r\nSQL\rExcel"
    ) === "Python\nSQL\nExcel"
  );

  check(
    "N07 - Preserve original capitalization",
    normalizeLine("Power BI") ===
      "Power BI"
  );

  check(
    "N08 - Case-insensitive comparison",
    normalizeForComparison("Power BI") ===
      "power bi"
  );

  check(
    "N09 - Normalize heading punctuation",
    normalizeHeading(
      "Skills & Competencies:"
    ) === "skills and competencies"
  );

  check(
    "N10 - Preserve repeated content",
    normalizeText("Python\nPython") ===
      "Python\nPython"
  );

  console.log("\n2. STANDARD PDF FIXTURE\n");

  const standard = await loadFixture(
    "single-column/T01_standard.pdf"
  );

  const prepared = preprocessResume(standard);

  check(
    "P01 - Preserve original resume text",
    prepared.originalText === standard.text
  );

  check(
    "P02 - Preserve original parser result",
    prepared.original === standard
  );

  check(
    "P03 - Preserve logical line count",
    prepared.lineCount ===
      standard.lines.length
  );

  check(
    "P04 - Preserve logical line sequence",
    prepared.lines.every(
      (line, index) =>
        line.index === index &&
        line.originalText ===
          standard.lines[index].text
    )
  );

  check(
    "P05 - Normalized text available",
    prepared.normalizedText.length > 0
  );

  check(
    "P06 - Word count available",
    prepared.wordCount > 0
  );

  check(
    "P07 - Preprocessing version available",
    prepared.preprocessingVersion ===
      "1.0.0"
  );

  check(
    "P08 - Reliable source has no reliability warnings",
    !prepared.warnings.some(
      (warning) =>
        warning.code.startsWith("SOURCE_")
    )
  );

  console.log("\n3. HEADER EXTRACTION\n");

  check(
    "H01 - Candidate name",
    prepared.header.name?.value ===
      "ASHA TEST"
  );

  check(
    "H02 - Job title",
    prepared.header.jobTitle?.value ===
      "Data Analyst"
  );

  check(
    "H03 - Location",
    prepared.header.location?.value ===
      "Calicut, Kerala"
  );

  check(
    "H04 - Email address",
    prepared.header.emails.some(
      (field) =>
        field.value ===
          "asha.test@example.com"
    )
  );

  check(
    "H05 - Valid phone number",
    prepared.header.phones.length === 1
  );

  check(
    "H06 - Header boundary",
    prepared.header.endIndex === 3
  );

  const separateContact = preprocessResume(
    await loadFixture(
      "single-column/T10_wrong_contact.pdf"
    )
  );

  check(
    "H07 - Separate phone and email lines",
    separateContact.header.phones.length === 1 &&
      separateContact.header.emails.length === 1
  );

  check(
    "H08 - Preserve separate contact positions",
    separateContact.header.phones[0]
      ?.lineIndex === 3 &&
      separateContact.header.emails[0]
        ?.lineIndex === 4
  );

  const fresher = preprocessResume(
    withLines(standard, [
      "ASHA TEST",
      "Calicut, Kerala",
      "+91 98765 43210 | asha.test@example.com",
      "Professional Summary",
      "Recent graduate in data science.",
      "Technical Skills",
      "Python, SQL",
      "Education",
      "Bachelor of Technology, 2022",
    ])
  );

  check(
    "H09 - Fresher without job title",
    fresher.header.jobTitle === null
  );

  const linkedHeader = preprocessResume(
    withLines(standard, [
      "ASHA TEST",
      "Data Analyst",
      "Dubai, UAE",
      "+971 50 123 4567 | asha.test@example.com",
      "https://linkedin.com/in/asha-test",
      "https://github.com/asha-test",
      "Professional Summary",
      "Data analytics professional.",
    ])
  );

  check(
    "H10 - Extract professional links",
    linkedHeader.header.links.length === 2
  );

  check(
    "H11 - Extract UAE phone number",
    linkedHeader.header.phones.length === 1
  );

  check(
    "H12 - Preserve UAE location",
    linkedHeader.header.location?.value ===
      "Dubai, UAE"
  );

  console.log("\n4. SECTION EXTRACTION\n");

  check(
    "S01 - Professional summary",
    getSectionsById(
      prepared.sections,
      "summary"
    ).length === 1
  );

  check(
    "S02 - Technical skills",
    getSectionsById(
      prepared.sections,
      "skills"
    ).length === 1
  );

  check(
    "S03 - Professional experience",
    getSectionsById(
      prepared.sections,
      "experience"
    ).length === 1
  );

  check(
    "S04 - Education",
    getSectionsById(
      prepared.sections,
      "education"
    ).length === 1
  );

  check(
    "S05 - Certifications",
    getSectionsById(
      prepared.sections,
      "certifications"
    ).length === 1
  );

  check(
    "S06 - Languages",
    getSectionsById(
      prepared.sections,
      "languages"
    ).length === 1
  );

  check(
    "S07 - Recognize heading aliases",
    identifySectionHeading(
      "CORE COMPETENCIES:"
    ) === "skills" &&
      identifySectionHeading(
        "Career Objective"
      ) === "summary"
  );

  check(
    "S08 - Reject ordinary sentences as headings",
    identifySectionHeading(
      "Experienced in professional training."
    ) === null
  );

  check(
    "S09 - Preserve section order",
    prepared.sections
      .map((section) => section.id)
      .join(",") ===
      "summary,skills,experience,education,certifications,languages"
  );

  const experienceSection =
    getSectionsById(
      prepared.sections,
      "experience"
    )[0];

  check(
    "S10 - Associate lines with sections",
    experienceSection !== undefined &&
      getSectionForLine(
        prepared.sections,
        experienceSection.startIndex
      ) === "experience"
  );

  const duplicateSections = preprocessResume(
    withLines(standard, [
      "ASHA TEST",
      "Technical Skills",
      "Python",
      "Technical Skills",
      "SQL",
      "Education",
      "Bachelor of Technology",
    ])
  );

  check(
    "S11 - Preserve duplicate sections",
    getSectionsById(
      duplicateSections.sections,
      "skills"
    ).length === 2
  );

  const emptySection = preprocessResume(
    withLines(standard, [
      "ASHA TEST",
      "Professional Summary",
      "Technical Skills",
      "Python",
    ])
  );

  check(
    "S12 - Preserve empty sections",
    getSectionsById(
      emptySection.sections,
      "summary"
    )[0]?.lines.length === 0
  );

  console.log("\n5. DATE EXTRACTION\n");

  const dateFixture = preprocessResume(
    withLines(standard, [
      "ASHA TEST",
      "Professional Experience",
      "January 2023 - December 2025",
      "Jan 2023 - Present",
      "01/2020 - 12/2022",
      "Dec 2025 - Jan 2023",
      "Education",
      "2020 - 2024",
      "Graduated in 2022",
      "Certifications",
      "Completed in March 2025",
      "Technical Skills",
      "Microsoft Office 2019",
    ])
  );

  const ranges = dateFixture.dates.ranges;
  const occurrences =
    dateFixture.dates.occurrences;

  check(
    "D01 - Extract five date ranges",
    ranges.length === 5
  );

  check(
    "D02 - Named month extraction",
    ranges[0]?.start.month === 1 &&
      ranges[0]?.start.year === 2023 &&
      ranges[0]?.end.month === 12 &&
      ranges[0]?.end.year === 2025
  );

  check(
    "D03 - Ongoing employment",
    ranges[1]?.end.ongoing === true &&
      ranges[1]?.end.year === null
  );

  check(
    "D04 - Numeric month extraction",
    ranges[2]?.start.month === 1 &&
      ranges[2]?.start.year === 2020 &&
      ranges[2]?.end.month === 12 &&
      ranges[2]?.end.year === 2022
  );

  check(
    "D05 - Detect reversed chronology",
    ranges[3]?.chronological === false
  );

  check(
    "D06 - Preserve year-level precision",
    ranges[4]?.start.precision === "year" &&
      ranges[4]?.start.month === null
  );

  check(
    "D07 - Extract standalone graduation year",
    occurrences.some(
      (item) =>
        item.date.year === 2022 &&
        item.sectionId === "education"
    )
  );

  check(
    "D08 - Extract certification date",
    occurrences.some(
      (item) =>
        item.date.year === 2025 &&
        item.date.month === 3 &&
        item.sectionId === "certifications"
    )
  );

  check(
    "D09 - Ignore years in skills section",
    !occurrences.some(
      (item) => item.date.year === 2019
    )
  );

  check(
    "D10 - Avoid duplicate range dates",
    occurrences.length === 2
  );

  check(
    "D11 - Generate chronology warning",
    dateFixture.warnings.some(
      (warning) =>
        warning.code === "REVERSED_DATE_RANGE"
    )
  );

  console.log("\n6. PARSER RELIABILITY SAFEGUARDS\n");

  const overlapping = preprocessResume(
    await loadFixture(
      "invalid/T12_overlapping_text.pdf"
    )
  );

  check(
    "R01 - Preserve uncertain parsing status",
    overlapping.original.reliability.status ===
      "uncertain"
  );

  check(
    "R02 - Warn about unreliable extraction",
    overlapping.warnings.some(
      (warning) =>
        warning.code ===
          "SOURCE_EXTRACTION_UNRELIABLE"
    )
  );

  const unreadable = preprocessResume(
    await loadFixture(
      "invalid/T13_image_only.pdf"
    )
  );

  check(
    "R03 - Preserve unreadable status",
    unreadable.original.reliability.status ===
      "unreadable"
  );

  check(
    "R04 - Handle empty extracted content",
    unreadable.lineCount === 0 &&
      unreadable.normalizedText === ""
  );

  check(
    "R05 - Warn about missing logical lines",
    unreadable.warnings.some(
      (warning) =>
        warning.code === "NO_PREPARED_LINES"
    )
  );

  const docx = preprocessResume(
    await loadFixture(
      "docx/T14_standard.docx"
    )
  );

  check(
    "R06 - Preserve DOCX verification restriction",
    docx.original.reliability
      .physicalLinesVerified === false
  );

  check(
    "R07 - Warn about unverified DOCX lines",
    docx.warnings.some(
      (warning) =>
        warning.code ===
          "SOURCE_PHYSICAL_LINES_UNVERIFIED"
    )
  );

  const multiColumn = preprocessResume(
    await loadFixture(
      "multi-column/T04_two_columns.pdf"
    )
  );

  check(
    "R08 - Preserve multi-column classification",
    multiColumn.original.layoutKind ===
      "multi-column"
  );

  check(
    "R09 - Preserve column metadata",
    multiColumn.lines.some(
      (line) => line.columnIndex === 0
    ) &&
      multiColumn.lines.some(
        (line) => line.columnIndex === 1
      )
  );

  console.log(
    "\n7. DETERMINISTIC REPEATABILITY\n"
  );

  const repeated = preprocessResume(standard);

  check(
    "T01 - Identical repeated preprocessing",
    JSON.stringify(prepared) ===
      JSON.stringify(repeated)
  );

  console.log(
    "\n========================================"
  );

  console.log("FINAL PREPROCESSING TEST SUMMARY");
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
    "Preprocessing test execution failed:",
    error
  );

  process.exitCode = 1;
});