import { findSections } from "./sections";
import { scorePhone } from "./phone";
import { CAP } from "./caps";

import type {
  Cap,
  Issue,
  ModuleResult,
  ScoreInput,
} from "./types";

const EMAIL_RE =
  /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;

const PHONE_RE =
  /(?:\+\s*)?\d(?:[\s().-]*\d){7,14}/;

const PROFILE_RE =
  /\b(?:linkedin|github|gitlab|portfolio)\b|https?:\/\/|www\./i;

const LOCATION_RE =
  /^[\p{L}][\p{L}\s.'’-]*,\s*[\p{L}][\p{L}\s,.'’-]*$/u;

function looksLikeName(
  line: string
): boolean {
  if (!line || line.length > 65) {
    return false;
  }

  if (/resume|curriculum vitae|\bcv\b/i.test(line)) {
    return false;
  }

  if (findSections(line).marks.length > 0) {
    return false;
  }

  const words = line.trim().split(/\s+/);

  return (
    words.length >= 1 &&
    words.length <= 6 &&
    words.every((word) =>
      /^[\p{L}\p{M}.'’-]+$/u.test(word)
    )
  );
}

function looksLikeJobTitle(
  line: string
): boolean {
  if (!line || line.length > 100) {
    return false;
  }

  if (EMAIL_RE.test(line)) return false;
  if (PHONE_RE.test(line)) return false;
  if (LOCATION_RE.test(line)) return false;
  if (PROFILE_RE.test(line)) return false;

  if (findSections(line).marks.length > 0) {
    return false;
  }

  return /\p{L}/u.test(line);
}

function removeEmail(
  text: string
): string {
  return text.replace(
    new RegExp(EMAIL_RE.source, "gi"),
    (email) => " ".repeat(email.length)
  );
}

function looksLikeProfileLine(
  line: string
): boolean {
  if (!line) return false;

  return PROFILE_RE.test(
    removeEmail(line)
  );
}

function unverifiedStructure(): ModuleResult {
  return {
    id: "structure",
    label: "Resume structure",
    points: 0,
    max: 0,
    issues: [],
    passed: [],
    tips: [
      "Mandatory resume structure could not be reliably verified. Use a text-based PDF with clear physical lines and section headings.",
    ],
    caps: [],
  };
}

export function scoreStructure(
  input: ScoreInput
): ModuleResult {
  const {
    parsed,
    level,
    applyingTo,
  } = input;

  // Do not enforce mandatory structure
  // against unreliable extraction.

  if (
    parsed.reliability.status !== "reliable" ||
    !parsed.reliability.physicalLinesVerified ||
    !parsed.reliability.readingOrderReliable
  ) {
    return unverifiedStructure();
  }

  const issues: Issue[] = [];
  const passed: string[] = [];
  const tips: string[] = [];
  const caps: Cap[] = [];

  const lines = parsed.lines
    .map((line) => line.text.trim())
    .filter(Boolean);

  if (lines.length < 8) {
    return unverifiedStructure();
  }

  const { marks } = findSections(
    lines.join("\n")
  );

  let points = 0;
  let possible = 0;

  const violations: string[] = [];

  function check(
    ok: boolean,
    pts: number,
    success: string,
    failure: string
  ): void {
    possible += pts;

    if (ok) {
      points += pts;
      passed.push(success);
    } else {
      issues.push({
        message: failure,
        lost: pts,
      });

      violations.push(failure);
    }
  }

  // 1. Candidate name

  check(
    looksLikeName(lines[0] ?? ""),
    3,
    "Candidate name appears on the first line.",
    "Place your full name on the first line."
  );

  // 2. Job title

  let locationIndex = 1;

  if (level === "experienced") {
    check(
      looksLikeJobTitle(lines[1] ?? ""),
      3,
      "Job title appears directly below the name.",
      "Place your target job title directly below your name."
    );

    locationIndex = 2;
  } else if (
    !LOCATION_RE.test(lines[1] ?? "") &&
    looksLikeJobTitle(lines[1] ?? "")
  ) {
    // Optional job title for freshers.

    locationIndex = 2;
  }

  // 3. Location

  check(
    LOCATION_RE.test(
      lines[locationIndex] ?? ""
    ),
    3,
    "Location appears in the required position.",
    "Place your city and state or country on a separate line before your contact details."
  );

  // 4. Contact information
  //
  // Accepted:
  // Phone | Email
  //
  // Also accepted:
  // Phone
  // Email
  //
  // The separator character is not mandatory.

  const contactIndex = locationIndex + 1;

  const firstContactLine =
    lines[contactIndex] ?? "";

  const secondContactLine =
    lines[contactIndex + 1] ?? "";

  let contactText = firstContactLine;

  let lastContactIndex = contactIndex;

  const firstEmail =
    firstContactLine.match(EMAIL_RE);

  const firstPhoneValid = scorePhone(
    removeEmail(firstContactLine),
    applyingTo
  ).valid;

  const secondEmail =
    secondContactLine.match(EMAIL_RE);

  const secondPhoneValid = scorePhone(
    removeEmail(secondContactLine),
    applyingTo
  ).valid;

  // Read a second contact line when
  // the first line contains only one
  // of the required contact methods.

  if (
    (
      firstPhoneValid &&
      !firstEmail &&
      secondEmail
    ) ||
    (
      firstEmail &&
      !firstPhoneValid &&
      secondPhoneValid
    )
  ) {
    contactText =
      firstContactLine +
      "\n" +
      secondContactLine;

    lastContactIndex = contactIndex + 1;
  }

  const emailMatch =
    contactText.match(EMAIL_RE);

  const phoneText =
    removeEmail(contactText);

  const phoneMatch =
    phoneText.match(PHONE_RE);

  const validPhone = scorePhone(
    phoneText,
    applyingTo
  ).valid;

  check(
    Boolean(
      emailMatch &&
      phoneMatch &&
      validPhone
    ),
    3,
    "Phone and email appear in the resume header.",
    "Place a valid phone number and email address immediately below your location, on the same line or separate lines."
  );

  // 5. Contact order

  const correctContactOrder =
    emailMatch !== null &&
    phoneMatch !== null &&
    validPhone &&
    (phoneMatch.index ?? -1) <
      (emailMatch.index ?? -1);

  check(
    correctContactOrder,
    2,
    "Phone number appears before email.",
    "Place your phone number before your email address."
  );

  // 6. Optional professional profile links
  //
  // Links may follow email on the same
  // line or on subsequent header lines.

  let headerEndIndex = lastContactIndex;

  while (
    headerEndIndex + 1 < lines.length &&
    looksLikeProfileLine(
      lines[headerEndIndex + 1]
    ) &&
    !findSections(
      lines[headerEndIndex + 1]
    ).marks.length
  ) {
    headerEndIndex++;
  }

  const completeContactText = lines
    .slice(
      contactIndex,
      headerEndIndex + 1
    )
    .join("\n");

  const headerEmail =
    completeContactText.match(EMAIL_RE);

  const profileMatch =
    removeEmail(
      completeContactText
    ).match(PROFILE_RE);

  if (profileMatch) {
    check(
      headerEmail !== null &&
        (profileMatch.index ?? -1) >
          (headerEmail.index ?? -1),
      1,
      "Professional links appear after email.",
      "Place LinkedIn, GitHub or portfolio links after your email address."
    );
  }

  // 7. Find section positions

  function position(
    id: string
  ): number {
    return (
      marks.find(
        (mark) => mark.id === id
      )?.line ?? -1
    );
  }

  const summary = position("summary");
  const skills = position("skills");
  const experience = position("experience");
  const education = position("education");
  const projects = position("projects");
  const internships = position("internships");

  // 8. Professional summary

  check(
    summary === headerEndIndex + 1,
    3,
    "Professional summary follows the contact details.",
    "Place the Professional Summary section directly after your contact details and optional professional links."
  );

  // 9. Skills

  check(
    summary >= 0 &&
      skills > summary,
    3,
    "Skills appear after the professional summary.",
    "Place Skills or Core Competencies after your Professional Summary."
  );

  // 10. Professional experience

  if (level === "experienced") {
    check(
      skills >= 0 &&
        experience > skills,
      3,
      "Professional experience appears after skills.",
      "Place Professional Experience after Skills or Core Competencies."
    );
  }

  const practicalSections = [
    experience,
    projects,
    internships,
  ].filter(
    (index) => index >= 0
  );

  // Practical experience is optional
  // for fresher structure compliance.

  if (
    level === "fresher" &&
    practicalSections.length > 0
  ) {
    check(
      skills >= 0 &&
        practicalSections.every(
          (index) => index > skills
        ),
      3,
      "Practical experience appears after skills.",
      "Place Projects, Internships or Experience after your Skills section."
    );
  }

  // 11. Education

  const lastRequiredSection = Math.max(
    skills,
    ...practicalSections
  );

  check(
    skills >= 0 &&
      education > lastRequiredSection,
    3,
    "Education appears after skills and practical experience.",
    "Place Education after Skills and any Experience, Projects or Internships sections."
  );

  // MANDATORY STRUCTURE CAP

  if (violations.length > 0) {
    caps.push({
      max: CAP.majorGap,
      reason:
        "Your resume does not follow the required Posting Global Resume Structure Standard.",
    });
  }

  return {
    id: "structure",
    label: "Resume structure",
    points,
    max: possible,
    issues,
    passed,
    tips,
    caps,
  };
}