import { SKILLS } from "@/data/skills";
import { ROLES, type Item } from "@/data/roles";

// --------------------------------------------------
// TRUSTED APPLICATION-CONTROLLED SKILLS
// --------------------------------------------------

const APPROVED_SKILLS = new Set<string>(
  Object.keys(SKILLS)
);

function getLabel(item: Item): string {
  return typeof item === "string"
    ? item
    : item.label;
}

// --------------------------------------------------
// TRUSTED ROLE DEFINITIONS
// --------------------------------------------------

const ROLE_LABELS = new Map<
  string,
  Set<string>
>();

for (const role of ROLES) {
  const labels = new Set<string>();

  for (const level of [
    "fresher",
    "experienced",
  ] as const) {
    const list = role[level];

    for (const item of [
      ...list.core,
      ...list.common,
    ]) {
      labels.add(getLabel(item));
    }
  }

  for (const skill of [
    ...role.market.IN,
    ...role.market.AE,
  ]) {
    labels.add(skill);
  }

  ROLE_LABELS.set(role.title, labels);
}

// --------------------------------------------------
// CANONICAL SKILL LIST VALIDATION
// --------------------------------------------------

function validateSkillList(
  value: string,
  maximum: number,
  allowDuplicates = false
): boolean {
  const skills = value.split(", ");

  if (
    skills.length === 0 ||
    skills.length > maximum
  ) {
    return false;
  }

  if (
    !allowDuplicates &&
    new Set(skills).size !== skills.length
  ) {
    return false;
  }

  return skills.every(
    (skill) => APPROVED_SKILLS.has(skill)
  );
}

// --------------------------------------------------
// ROLE LABEL LIST VALIDATION
// --------------------------------------------------

// Some trusted role labels contain commas.
// Match complete labels rather than splitting
// every comma into a separate skill.

function validateRoleLabelList(
  value: string,
  labels: Set<string>,
  maximum = 9
): boolean {
  if (!value) {
    return false;
  }

  const ordered = [...labels].sort(
    (a, b) => b.length - a.length
  );

  const used = new Set<string>();

  function visit(
    remaining: string,
    count: number
  ): boolean {
    if (count >= maximum) {
      return false;
    }

    for (const label of ordered) {
      if (used.has(label)) {
        continue;
      }

      if (remaining === label) {
        return true;
      }

      const prefix = `${label}, `;

      if (!remaining.startsWith(prefix)) {
        continue;
      }

      used.add(label);

      const valid = visit(
        remaining.slice(prefix.length),
        count + 1
      );

      used.delete(label);

      if (valid) {
        return true;
      }
    }

    return false;
  }

  return visit(value, 0);
}

// --------------------------------------------------
// MISSING SKILL RECOMMENDATIONS
// --------------------------------------------------

const MISSING_SKILLS_PREFIX =
  "Skills asked for in this job ad that we couldn't find: ";

const MISSING_SKILLS_SUFFIX =
  ". Only add skills you genuinely have.";

function isApprovedMissingSkillsMessage(
  value: string
): boolean {
  if (
    !value.startsWith(MISSING_SKILLS_PREFIX) ||
    !value.endsWith(MISSING_SKILLS_SUFFIX)
  ) {
    return false;
  }

  const skills = value.slice(
    MISSING_SKILLS_PREFIX.length,
    value.length - MISSING_SKILLS_SUFFIX.length
  );

  return validateSkillList(skills, 9);
}

// --------------------------------------------------
// ROLE-SPECIFIC MISSING SKILLS
// --------------------------------------------------

function isApprovedRoleMissingSkillsMessage(
  value: string
): boolean {
  if (!value.endsWith(MISSING_SKILLS_SUFFIX)) {
    return false;
  }

  for (const [title, labels] of ROLE_LABELS) {
    const prefix =
      `Skills asked for for ${title} roles that we couldn't find: `;

    if (!value.startsWith(prefix)) {
      continue;
    }

    const missing = value.slice(
      prefix.length,
      value.length - MISSING_SKILLS_SUFFIX.length
    );

    return validateRoleLabelList(
      missing,
      labels
    );
  }

  return false;
}

// --------------------------------------------------
// ROLE COVERAGE MESSAGES
// --------------------------------------------------

function isApprovedRoleCoverageMessage(
  value: string
): boolean {
  for (const title of ROLE_LABELS.keys()) {
    if (
      value ===
      `Your resume covers the key skills for ${title} roles`
    ) {
      return true;
    }
  }

  return false;
}

// --------------------------------------------------
// SKILLS WITHOUT CONTEXTUAL EVIDENCE
// --------------------------------------------------

const LIST_ONLY_SUFFIX =
  "). Show them in a project or job bullet too, for example “Built a REST API with Node.js and PostgreSQL”.";

function isApprovedListOnlyMessage(
  value: string
): boolean {
  if (!value.endsWith(LIST_ONLY_SUFFIX)) {
    return false;
  }

  const body = value.slice(
    0,
    value.length - LIST_ONLY_SUFFIX.length
  );

  const match = body.match(
    /^([1-9]\d{0,5}) (skill|skills) appear only in your Skills list \((.+)$/
  );

  if (!match) {
    return false;
  }

  const count = Number(match[1]);
  const noun = match[2];
  const skillList = match[3];

  if (
    !Number.isSafeInteger(count) ||
    count < 1 ||
    count > APPROVED_SKILLS.size
  ) {
    return false;
  }

  if (
    (count === 1 && noun !== "skill") ||
    (count > 1 && noun !== "skills")
  ) {
    return false;
  }

  if (!validateSkillList(skillList, 4)) {
    return false;
  }

  const displayedCount =
    skillList.split(", ").length;

  return displayedCount === Math.min(count, 4);
}

// --------------------------------------------------
// PUBLIC VALIDATOR
// --------------------------------------------------

export function isApprovedRelevanceText(
  value: unknown
): value is string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 2000
  ) {
    return false;
  }

  return (
    isApprovedMissingSkillsMessage(value) ||
    isApprovedRoleMissingSkillsMessage(value) ||
    isApprovedRoleCoverageMessage(value) ||
    isApprovedListOnlyMessage(value)
  );
}