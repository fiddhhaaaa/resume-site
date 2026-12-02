
import { findSections } from "./sections";
import { scorePhone } from "./phone";
import type { Cap, Issue, ModuleResult, ScoreInput } from "./types";

const EMAIL_RE =
  /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;

const PHONE_RE =
  /(?:\+\s*)?\d(?:[\s().-]*\d){7,14}/;

const PROFILE_RE =
  /linkedin|github|gitlab|portfolio|https?:\/\/|www\./i;

const LOCATION_RE =
  /^[\p{L}][\p{L}\s.'’-]*,\s*[\p{L}][\p{L}\s,.'’-]*$/u;

function looksLikeName(line: string): boolean {
  if (!line || line.length > 65) return false;

  if (/resume|curriculum vitae|\bcv\b/i.test(line)) {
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

function looksLikeJobTitle(line: string): boolean {
  if (!line || line.length > 100) return false;

  if (EMAIL_RE.test(line)) return false;
  if (PHONE_RE.test(line)) return false;
  if (LOCATION_RE.test(line)) return false;
  if (PROFILE_RE.test(line)) return false;

  if (
    /^(summary|professional summary|skills|education|experience|career objective)$/i.test(
      line
    )
  ) {
    return false;
  }

  return /\p{L}/u.test(line);
}

export function scoreStructure(
  input: ScoreInput
): ModuleResult {
  const { parsed, level, applyingTo } = input;

  const issues: Issue[] = [];
  const passed: string[] = [];
  const tips: string[] = [];
  const caps: Cap[] = [];

  const lines = parsed.text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const { marks } = findSections(lines.join("\n"));

  let points = 0;
  let possible = 0;

  const violations: string[] = [];

  function check(
    ok: boolean,
    pts: number,
    success: string,
    failure: string
  ) {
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

  // Avoid enforcing line order when extraction
  // does not provide enough reliable line breaks.

  if (lines.length < 8) {
    return {
      id: "structure",
      label: "Resume structure",
      points: 0,
      max: 0,
      issues: [],
      passed: [],
      tips: [
        "Resume structure could not be reliably verified. Use a document with clear, separate lines and section headings.",
      ],
      caps: [],
    };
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
    // Job title is optional for freshers.
    locationIndex = 2;
  }

  // 3. Location

  check(
    LOCATION_RE.test(lines[locationIndex] ?? ""),
    3,
    "Location appears in the required position.",
    "Place your city and state or country on a separate line before your contact details."
  );

  // 4. Contact information

  const contactIndex = locationIndex + 1;
  const contactLine = lines[contactIndex] ?? "";

  const emailMatch = contactLine.match(EMAIL_RE);
  const phoneMatch = contactLine.match(PHONE_RE);

  const validPhone = scorePhone(
    contactLine,
    applyingTo
  ).valid;

  check(
    Boolean(emailMatch && phoneMatch && validPhone),
    3,
    "Phone and email appear together below the location.",
    "Place your phone number and email address together on the line below your location."
  );

  const correctContactOrder =
    emailMatch !== null &&
    phoneMatch !== null &&
    (phoneMatch.index ?? -1) <
      (emailMatch.index ?? -1);

  check(
    correctContactOrder,
    2,
    "Phone number appears before email.",
    "Arrange your contact details in this order: Phone | Email | Professional links."
  );

  // 5. Professional profile links

  const profileMatch = contactLine.match(PROFILE_RE);

  if (profileMatch) {
    check(
      emailMatch !== null &&
        (profileMatch.index ?? -1) >
          (emailMatch.index ?? -1),
      1,
      "Professional links appear after email.",
      "Place LinkedIn, GitHub or portfolio links after your email address."
    );
  }

  // 6. Find section positions

  function position(id: string): number {
    return marks.find((mark) => mark.id === id)?.line ?? -1;
  }

  const summary = position("summary");
  const skills = position("skills");
  const experience = position("experience");
  const education = position("education");
  const projects = position("projects");
  const internships = position("internships");

  // 7. Professional summary

  check(
    summary === contactIndex + 1,
    3,
    "Professional summary follows the contact details.",
    "Place the Professional Summary section directly after your contact details."
  );

  // 8. Skills

  check(
    summary >= 0 && skills > summary,
    3,
    "Skills appear after the professional summary.",
    "Place Skills or Core Competencies after your Professional Summary."
  );

  // 9. Experience and practical work

  if (level === "experienced") {
    check(
      skills >= 0 && experience > skills,
      3,
      "Professional experience appears after skills.",
      "Place Professional Experience after Skills or Core Competencies."
    );
  }

  const practicalSections = [
    experience,
    projects,
    internships,
  ].filter((index) => index >= 0);

  if (level === "fresher" && practicalSections.length > 0) {
    check(
      skills >= 0 &&
        practicalSections.every((index) => index > skills),
      3,
      "Practical experience appears after skills.",
      "Place Projects, Internships or Experience after your Skills section."
    );
  }

  // 10. Education

  const lastRequiredSection = Math.max(
    skills,
    ...practicalSections
  );

  check(
    skills >= 0 && education > lastRequiredSection,
    3,
    "Education appears after skills and practical experience.",
    "Place Education after Skills and any Experience, Projects or Internships sections."
  );

  // Strict structure cap

  if (violations.length > 0) {
    caps.push({
      max: 79,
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
