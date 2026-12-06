import {
  ROLE_DETECTION_CONFIG,
} from "@/config/role-detection";

import {
  normalizeKnowledgeTerm,
} from "@/lib/knowledge";

import {
  tokenizeResumeText,
  isLexicalToken,
} from "@/lib/nlp";

import type {
  PreparedResume,
  SectionId,
} from "@/lib/preprocessing";

import type {
  RoleEvidenceSource,
  RoleEvidenceIntent,
  RoleEvidenceLine,
  RoleTitlePhrase,
  RoleEvidenceResult,
} from "./types";

const LIMITS =
  ROLE_DETECTION_CONFIG.limits;

const SECTION_MAP: Partial<
  Record<SectionId, RoleEvidenceSource>
> = {
  summary: "summary",
  experience: "experience",
  internships: "internships",
  projects: "projects",
  education: "education",
  training: "training",
};

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "of",
  "to",
  "in",
  "for",
  "with",
  "at",
  "by",
  "from",
  "as",
  "on",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "have",
  "has",
  "had",
  "my",
  "our",
  "their",
  "this",
  "that",
  "using",
  "used",
  "worked",
  "working",
  "responsible",
  "experienced",
  "seeking",
  "looking",
  "currently",
  "previously",
]);

const GENERIC_TITLES = new Set([
  "professional",
  "employee",
  "worker",
  "staff",
  "team",
  "member",
  "graduate",
  "student",
  "fresher",
  "candidate",
  "intern",
  "trainee",
  "manager",
  "developer",
  "engineer",
  "analyst",
  "assistant",
  "executive",
  "officer",
  "specialist",
  "consultant",
  "experience",
  "skills",
  "education",
  "training",
  "projects",
]);

const ASPIRATIONAL_PATTERN =
  /\b(?:seeking|aspiring|looking\s+for|interested\s+in|aiming\s+to|career\s+objective|want\s+to\s+become)\b/i;

const NEGATED_ROLE_PATTERN =
  /\b(?:not\s+(?:an?\s+)?|never\s+worked\s+as|no\s+experience\s+as)\b/i;

function getIntent(
  source: RoleEvidenceSource,
  text: string
): RoleEvidenceIntent {
  if (ASPIRATIONAL_PATTERN.test(text)) {
    return "aspirational";
  }

  if (source === "header") {
    return "declared";
  }

  if (
    source === "experience" ||
    source === "internships"
  ) {
    return "historical";
  }

  return "contextual";
}

function sourceStrength(
  source: RoleEvidenceSource
): number {
  return ROLE_DETECTION_CONFIG
    .evidenceStrength[source];
}

function createEvidenceLine(
  source: RoleEvidenceSource,
  text: string,
  lineIndex: number
): RoleEvidenceLine {
  return {
    source,
    intent: getIntent(source, text),
    text,
    lineIndex,
    strength: sourceStrength(source),
  };
}

function isEligiblePhrase(
  term: string,
  wordCount: number
): boolean {
  if (
    !term ||
    term.length >
      LIMITS.maximumTermLength
  ) {
    return false;
  }

  if (
    wordCount === 1 &&
    (
      STOP_WORDS.has(term) ||
      GENERIC_TITLES.has(term)
    )
  ) {
    return false;
  }

  return true;
}

export function extractRoleTitlePhrases(
  line: RoleEvidenceLine
): RoleTitlePhrase[] {
  if (
    !line.text.trim() ||
    NEGATED_ROLE_PATTERN.test(line.text)
  ) {
    return [];
  }

  const tokenized = tokenizeResumeText(
    line.text
  );

  const tokens = tokenized.tokens;

  const phrases: RoleTitlePhrase[] = [];

  for (
    let startIndex = 0;
    startIndex < tokens.length;
    startIndex++
  ) {
    const first = tokens[startIndex];

    if (
      !isLexicalToken(first) ||
      STOP_WORDS.has(first.normalized)
    ) {
      continue;
    }

    for (
      let endIndex = startIndex;
      endIndex < tokens.length &&
      endIndex - startIndex <
        LIMITS.maximumTitleWords;
      endIndex++
    ) {
      const last = tokens[endIndex];

      if (
        !isLexicalToken(last) ||
        last.line !== first.line
      ) {
        break;
      }

      if (
        STOP_WORDS.has(last.normalized)
      ) {
        continue;
      }

      const text = line.text.slice(
        first.start,
        last.end
      );

      const normalizedTerm =
        normalizeKnowledgeTerm(text);

      const wordCount =
        endIndex - startIndex + 1;

      if (
        !isEligiblePhrase(
          normalizedTerm,
          wordCount
        )
      ) {
        continue;
      }

      phrases.push({
        text,
        normalizedTerm,
        source: line.source,
        intent: line.intent,
        lineIndex: line.lineIndex,
        start: first.start,
        end: last.end,
        strength: line.strength,
        wholeLine:
          normalizedTerm ===
          normalizeKnowledgeTerm(
            line.text
          ),
      });
    }
  }

  return phrases;
}

export function extractRoleEvidence(
  prepared: PreparedResume
): RoleEvidenceResult {
  const lines: RoleEvidenceLine[] = [];
  const warnings: string[] = [];

  let truncated = false;

  const headerTitle =
    prepared.header.jobTitle;

  if (headerTitle?.value.trim()) {
    if (
      headerTitle.value.length <=
      LIMITS.maximumEvidenceLineLength
    ) {
      lines.push(
        createEvidenceLine(
          "header",
          headerTitle.value,
          headerTitle.lineIndex
        )
      );
    } else {
      truncated = true;
    }
  }

  for (const section of prepared.sections) {
    const source = SECTION_MAP[section.id];

    if (!source) {
      continue;
    }

    for (const line of section.lines) {
      if (!line.text.trim()) {
        continue;
      }

      if (
        line.text.length >
        LIMITS.maximumEvidenceLineLength
      ) {
        truncated = true;
        continue;
      }

      lines.push(
        createEvidenceLine(
          source,
          line.text,
          line.index
        )
      );
    }
  }

  lines.sort(
    (a, b) =>
      b.strength - a.strength ||
      a.lineIndex - b.lineIndex
  );

  if (
    lines.length >
    LIMITS.maximumEvidenceLines
  ) {
    truncated = true;
  }

  const selectedLines = lines.slice(
    0,
    LIMITS.maximumEvidenceLines
  );

  const allPhrases =
    selectedLines.flatMap(
      extractRoleTitlePhrases
    );

  allPhrases.sort(
    (a, b) =>
      b.strength - a.strength ||
      Number(b.wholeLine) -
        Number(a.wholeLine) ||
      b.text.length - a.text.length ||
      a.lineIndex - b.lineIndex ||
      a.start - b.start
  );

  const terms = new Set<string>();

  const phrases: RoleTitlePhrase[] = [];

  for (const phrase of allPhrases) {
    if (
      !terms.has(phrase.normalizedTerm) &&
      terms.size >=
        LIMITS.maximumLookupTerms
    ) {
      truncated = true;
      continue;
    }

    terms.add(phrase.normalizedTerm);
    phrases.push(phrase);
  }

  if (truncated) {
    warnings.push(
      "Role evidence exceeded configured processing limits."
    );
  }

  if (phrases.length === 0) {
    warnings.push(
      "No eligible occupation title evidence was identified."
    );
  }

  return {
    lines: selectedLines,
    phrases,
    lookupTerms: Array.from(terms),
    truncated,
    warnings,
  };
}