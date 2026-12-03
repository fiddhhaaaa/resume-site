import {
  findPhoneNumbersInText,
} from "libphonenumber-js/max";

import type {
  HeaderField,
  NormalizedLine,
  PreparedHeader,
  PreparedSection,
} from "./types";

const MAX_HEADER_LINES = 12;

const EMAIL_RE =
  /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

const LINK_RE =
  /(?:https?:\/\/|www\.)[^\s|<>]+|(?:linkedin\.com|github\.com|gitlab\.com|behance\.net|dribbble\.com)\/[^\s|<>]+/gi;

const LOCATION_RE =
  /^[\p{L}][\p{L}\s.'’-]*,\s*[\p{L}][\p{L}\s,.'’-]*$/u;

const DOCUMENT_LABEL_RE =
  /^(?:resume|curriculum vitae|cv)$/i;

const LOCATION_NAMES = new Set([
  "dubai",
  "abu dhabi",
  "sharjah",
  "ajman",
  "fujairah",
  "ras al khaimah",
  "umm al quwain",
  "uae",
  "united arab emirates",
  "india",
  "kerala",
  "kochi",
  "calicut",
  "kozhikode",
  "malappuram",
  "trivandrum",
  "thiruvananthapuram",
  "bengaluru",
  "bangalore",
  "chennai",
  "mumbai",
  "delhi",
  "new delhi",
  "hyderabad",
  "pune",
]);

function maskEmails(text: string): string {
  return text.replace(
    EMAIL_RE,
    (match) => " ".repeat(match.length)
  );
}

function maskLinks(text: string): string {
  return text.replace(
    LINK_RE,
    (match) => " ".repeat(match.length)
  );
}

function extractPhones(
  text: string
): string[] {
  const cleaned = maskLinks(
    maskEmails(text)
  );

  const values = new Set<string>();

  for (const country of ["IN", "AE"] as const) {
    const matches = findPhoneNumbersInText(
      cleaned,
      country
    );

    for (const match of matches) {
      if (match.number.isValid()) {
        values.add(
          cleaned.slice(
            match.startsAt,
            match.endsAt
          )
        );
      }
    }
  }

  return [...values];
}

function looksLikeLocation(
  text: string
): boolean {
  return (
    LOCATION_RE.test(text) ||
    LOCATION_NAMES.has(text.toLowerCase())
  );
}

function looksLikeName(
  text: string
): boolean {
  if (
    text.length < 2 ||
    text.length > 65 ||
    DOCUMENT_LABEL_RE.test(text) ||
    looksLikeLocation(text)
  ) {
    return false;
  }

  const words = text.split(/\s+/);

  return (
    words.length >= 1 &&
    words.length <= 6 &&
    /^[\p{L}\p{M}][\p{L}\p{M}\s.'’-]*$/u.test(
      text
    )
  );
}

function looksLikeJobTitle(
  text: string
): boolean {
  return (
    text.length >= 2 &&
    text.length <= 100 &&
    /[\p{L}]/u.test(text) &&
    !DOCUMENT_LABEL_RE.test(text) &&
    !looksLikeLocation(text) &&
    !/@/.test(text) &&
    !/\b(?:linkedin|github|gitlab|portfolio)\b/i.test(
      text
    ) &&
    !/https?:\/\/|www\./i.test(text) &&
    extractPhones(text).length === 0
  );
}

function uniqueFields(
  fields: HeaderField[]
): HeaderField[] {
  const seen = new Set<string>();

  return fields.filter((field) => {
    const key =
      field.value.trim().toLowerCase();

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

export function extractHeader(
  lines: readonly NormalizedLine[],
  sections: readonly PreparedSection[]
): PreparedHeader {
  const firstHeading =
    sections[0]?.headingIndex ??
    lines.length;

  const headerLines = lines
    .filter(
      (line) => line.index < firstHeading
    )
    .slice(0, MAX_HEADER_LINES);

  const emails: HeaderField[] = [];
  const phones: HeaderField[] = [];
  const links: HeaderField[] = [];

  for (const line of headerLines) {
    for (const match of line.text.matchAll(
      EMAIL_RE
    )) {
      emails.push({
        value: match[0],
        lineIndex: line.index,
      });
    }

    for (const phone of extractPhones(
      line.text
    )) {
      phones.push({
        value: phone,
        lineIndex: line.index,
      });
    }

    for (const match of line.text.matchAll(
      LINK_RE
    )) {
      links.push({
        value: match[0].replace(
          /[),.;]+$/g,
          ""
        ),
        lineIndex: line.index,
      });
    }
  }

  const contactIndices = new Set([
    ...emails.map((field) => field.lineIndex),
    ...phones.map((field) => field.lineIndex),
    ...links.map((field) => field.lineIndex),
  ]);

  const candidates = headerLines.filter(
    (line) =>
      !contactIndices.has(line.index) &&
      !DOCUMENT_LABEL_RE.test(line.text)
  );

  let name: HeaderField | null = null;
  let jobTitle: HeaderField | null = null;
  let location: HeaderField | null = null;

  const nameLine = candidates
    .slice(0, 3)
    .find((line) =>
      looksLikeName(line.text)
    );

  if (nameLine) {
    name = {
      value: nameLine.text,
      lineIndex: nameLine.index,
    };
  }

  const locationLine = candidates.find(
    (line) =>
      line.index !== name?.lineIndex &&
      looksLikeLocation(line.text)
  );

  if (locationLine) {
    location = {
      value: locationLine.text,
      lineIndex: locationLine.index,
    };
  }

  if (name) {
    const titleLine = candidates
      .filter(
        (line) =>
          line.index > name!.lineIndex &&
          line.index !== location?.lineIndex &&
          (
            location === null ||
            line.index < location.lineIndex
          )
      )
      .slice(0, 2)
      .find((line) =>
        looksLikeJobTitle(line.text)
      );

    if (titleLine) {
      jobTitle = {
        value: titleLine.text,
        lineIndex: titleLine.index,
      };
    }
  }

  return {
    name,
    jobTitle,
    location,
    emails: uniqueFields(emails),
    phones: uniqueFields(phones),
    links: uniqueFields(links),
    lines: headerLines,
    endIndex:
      headerLines[headerLines.length - 1]
        ?.index ?? -1,
  };
}