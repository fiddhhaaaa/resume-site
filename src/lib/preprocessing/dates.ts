import type {
  NormalizedLine,
  PreparedSection,
  PreparedDates,
  ResumeDate,
  DateRange,
  DateOccurrence,
} from "./types";

import {
  getSectionForLine,
} from "./sections";

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const YEAR =
  "(?:19\\d{2}|20\\d{2})";

const MONTH =
  "(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)";

const NAMED_DATE =
  `${MONTH}\\.?\\s+${YEAR}`;

const NUMERIC_DATE =
  `(?:0?[1-9]|1[0-2])[/.\\-]${YEAR}`;

const DATE_PATTERN =
  `(?:${NAMED_DATE}|${NUMERIC_DATE}|${YEAR})`;

const ONGOING_PATTERN =
  "(?:present|current|ongoing|now|till date|to date)";

const RANGE_PATTERN =
  `\\b(${DATE_PATTERN})\\s*` +
  `(?:[-–—]|\\bto\\b|\\buntil\\b)\\s*` +
  `(${DATE_PATTERN}|${ONGOING_PATTERN})\\b`;

function parseDate(
  raw: string
): ResumeDate | null {
  const value = raw.trim();

  if (
    new RegExp(
      `^${ONGOING_PATTERN}$`,
      "i"
    ).test(value)
  ) {
    return {
      raw: value,
      year: null,
      month: null,
      ongoing: true,
      precision: "ongoing",
    };
  }

  const named = value.match(
    new RegExp(
      `^(${MONTH})\\.?\\s+(${YEAR})$`,
      "i"
    )
  );

  if (named) {
    const month =
      MONTHS[
        named[1]
          .toLowerCase()
          .slice(0, 3)
      ];

    if (!month) {
      return null;
    }

    return {
      raw: value,
      year: Number(named[2]),
      month,
      ongoing: false,
      precision: "month",
    };
  }

  const numeric = value.match(
    /^(\d{1,2})[/.\-](\d{4})$/
  );

  if (numeric) {
    const month = Number(numeric[1]);
    const year = Number(numeric[2]);

    if (month < 1 || month > 12) {
      return null;
    }

    return {
      raw: value,
      year,
      month,
      ongoing: false,
      precision: "month",
    };
  }

  if (
    new RegExp(`^${YEAR}$`).test(value)
  ) {
    return {
      raw: value,
      year: Number(value),
      month: null,
      ongoing: false,
      precision: "year",
    };
  }

  return null;
}

function checkChronology(
  start: ResumeDate,
  end: ResumeDate
): boolean | null {
  if (start.year === null) {
    return null;
  }

  if (end.ongoing) {
    return null;
  }

  if (end.year === null) {
    return null;
  }

  if (start.year < end.year) {
    return true;
  }

  if (start.year > end.year) {
    return false;
  }

  if (
    start.month !== null &&
    end.month !== null
  ) {
    return start.month <= end.month;
  }

  return null;
}

export function extractDates(
  lines: readonly NormalizedLine[],
  sections: readonly PreparedSection[]
): PreparedDates {
  const ranges: DateRange[] = [];
  const occurrences: DateOccurrence[] = [];

  const relevantSections = new Set([
    "experience",
    "internships",
    "education",
    "projects",
    "certifications",
    "training",
    "volunteering",
    "publications",
    "achievements",
  ]);

  for (const line of lines) {
    const sectionId = getSectionForLine(
      sections,
      line.index
    );

    if (
      sectionId === null ||
      !relevantSections.has(sectionId)
    ) {
      continue;
    }

    const occupied: {
      start: number;
      end: number;
    }[] = [];

    const rangeRegex = new RegExp(
      RANGE_PATTERN,
      "gi"
    );

    for (const match of line.text.matchAll(
      rangeRegex
    )) {
      const start = parseDate(match[1]);
      const end = parseDate(match[2]);

      if (!start || !end) {
        continue;
      }

      const index = match.index ?? 0;

      occupied.push({
        start: index,
        end: index + match[0].length,
      });

      ranges.push({
        raw: match[0],
        start,
        end,
        lineIndex: line.index,
        sectionId,
        chronological: checkChronology(
          start,
          end
        ),
      });
    }

    const dateRegex = new RegExp(
      `\\b${DATE_PATTERN}\\b`,
      "gi"
    );

    for (const match of line.text.matchAll(
      dateRegex
    )) {
      const index = match.index ?? 0;

      const alreadyIncluded =
        occupied.some(
          (range) =>
            index < range.end &&
            index + match[0].length >
              range.start
        );

      if (alreadyIncluded) {
        continue;
      }

      const date = parseDate(match[0]);

      if (date) {
        occurrences.push({
          date,
          lineIndex: line.index,
          sectionId,
        });
      }
    }
  }

  return {
    ranges,
    occurrences,
  };
}