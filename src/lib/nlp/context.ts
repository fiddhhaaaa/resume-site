import { NLP_CONFIG } from "@/config/nlp";

import {
  tokenizeResumeText,
  isNumericToken,
} from "./tokenizer";

import type {
  NLPSectionInput,
  ContextualEvidence,
  EvidenceContext,
  PhraseCandidate,
  NLPToken,
} from "./types";

import type {
  VocabularyResult,
  VocabularyMatch,
} from "./vocabulary";

const ACTION_VERBS = new Set([
  "achieved",
  "administered",
  "analyzed",
  "analysed",
  "automated",
  "built",
  "calculated",
  "completed",
  "configured",
  "coordinated",
  "created",
  "delivered",
  "deployed",
  "designed",
  "developed",
  "documented",
  "established",
  "evaluated",
  "executed",
  "generated",
  "handled",
  "implemented",
  "improved",
  "increased",
  "integrated",
  "introduced",
  "launched",
  "led",
  "maintained",
  "managed",
  "migrated",
  "monitored",
  "negotiated",
  "operated",
  "optimized",
  "optimised",
  "organized",
  "organised",
  "performed",
  "planned",
  "prepared",
  "processed",
  "produced",
  "programmed",
  "reconciled",
  "reduced",
  "resolved",
  "reviewed",
  "saved",
  "scheduled",
  "secured",
  "streamlined",
  "supervised",
  "supported",
  "tested",
  "trained",
  "updated",
  "used",
  "utilized",
  "utilised",
  "validated",
  "verified",
  "wrote",
]);

const OUTCOME_VERBS = new Set([
  "achieved",
  "improved",
  "increased",
  "reduced",
  "saved",
  "optimized",
  "optimised",
  "streamlined",
  "accelerated",
  "decreased",
  "eliminated",
  "exceeded",
  "grew",
  "boosted",
]);

const PRACTICAL_SECTIONS = new Set([
  "experience",
  "projects",
  "achievements",
  "volunteer",
]);

const LEARNING_SECTIONS = new Set([
  "education",
  "certifications",
  "training",
]);

const NEGATION_PATTERNS = [
  /\bno\s+(?:prior\s+|previous\s+|practical\s+|hands-on\s+)?(?:experience|knowledge|exposure|proficiency)\b/i,
  /\b(?:never|not)\s+(?:used|worked|trained|studied|learned)\b/i,
  /\b(?:without|lack of|lacking)\s+(?:any\s+)?(?:experience|knowledge|exposure)\b/i,
  /\b(?:unfamiliar with|unable to use)\b/i,
  /\b(?:do not|don't|did not|didn't|have not|haven't)\s+(?:use|know|learn|study|work|used|worked)\b/i,
];

const ASPIRATIONAL_PATTERNS = [
  /\binterested in\s+(?:learning|studying|using|developing)\b/i,
  /\b(?:want|hope|plan|intend|aim|aspire)\s+to\s+(?:learn|study|use|master)\b/i,
  /\b(?:seeking|looking for)\s+(?:an?\s+)?opportunity\s+to\s+(?:learn|use|study)\b/i,
  /\bwilling to learn\b/i,
  /\beager to learn\b/i,
];

const LEARNING_PATTERNS = [
  /\b(?:studied|learned|learnt)\b/i,
  /\b(?:training|trained|coursework|course)\s+(?:in|on|for)\b/i,
  /\bcompleted\s+(?:a\s+)?(?:course|training|certification)\b/i,
  /\bcurrently learning\b/i,
  /\bcurrently studying\b/i,
  /\bacademic knowledge\b/i,
  /\btheoretical knowledge\b/i,
  /\bcertified in\b/i,
];

const INCIDENTAL_PATTERNS = [
  /\b(?:collaborated|coordinated|communicated|liaised)\s+with\b/i,
  /\bworked alongside\b/i,
  /\bworked with\s+(?:the\s+)?(?:team|department)\b/i,
  /\b(?:observed|watched)\b/i,
  /\b(?:team|department|colleagues)\s+(?:used|managed|developed|implemented)\b/i,
];

const INCIDENTAL_SUFFIX_PATTERNS = [
  /^\s+(?:development\s+)?team\b/i,
  /^\s+department\b/i,
  /^\s+developers\b/i,
  /^\s+specialists\b/i,
  /^\s+engineers\b/i,
];

const PROFICIENCY_PATTERNS = [
  /\bproficient in\b/i,
  /\bskilled in\b/i,
  /\bfamiliar with\b/i,
  /\bknowledge of\b/i,
  /\bexperience with\b/i,
  /\bexperience in\b/i,
];

const CONTRAST_WORDS = new Set([
  "but",
  "however",
  "although",
  "whereas",
  "yet",
]);

export interface EvidenceStatement {
  text: string;
  section: NLPSectionInput["section"];
  start: number;
  end: number;
  tokens: NLPToken[];
}

export interface NumericEvidence {
  text: string;
  normalized: string;
  kind: NLPToken["kind"];
  start: number;
  end: number;
  achievementCandidate: boolean;
}

export interface SkillEvidence {
  phrase: PhraseCandidate;
  vocabulary: VocabularyMatch["matches"];
  evidence: ContextualEvidence;
  numericEvidence: NumericEvidence[];
}

export interface ContextAnalysisResult {
  version: string;
  section: NLPSectionInput["section"];
  statementCount: number;
  evidenceCount: number;
  evidence: SkillEvidence[];
  counts: Record<EvidenceContext, number>;
  truncated: boolean;
}

function matchesAny(
  text: string,
  patterns: readonly RegExp[]
): boolean {
  return patterns.some(
    (pattern) => pattern.test(text)
  );
}

function isStatementBoundary(
  token: NLPToken
): boolean {
  return (
    token.kind === "punctuation" &&
    [".", ";", "!", "?"].includes(
      token.text
    )
  );
}

export function splitEvidenceStatements(
  input: NLPSectionInput
): EvidenceStatement[] {
  const result = tokenizeResumeText(
    input.text,
    {
      section: input.section,
    }
  );

  const statements: EvidenceStatement[] = [];

  let current: NLPToken[] = [];

  function flush(): void {
    if (current.length === 0) {
      return;
    }

    const first = current[0];

    const last =
      current[current.length - 1];

    statements.push({
      text: input.text.slice(
        first.start,
        last.end
      ),

      section: input.section,

      start: first.start,
      end: last.end,

      tokens: current,
    });

    current = [];
  }

  for (const token of result.tokens) {
    const previous =
      current[current.length - 1];

    if (
      previous &&
      token.line !== previous.line
    ) {
      flush();
    }

    if (
      CONTRAST_WORDS.has(
        token.normalized
      )
    ) {
      flush();
      continue;
    }

    if (isStatementBoundary(token)) {
      flush();
      continue;
    }

    current.push(token);
  }

  flush();

  return statements;
}

export function extractActionVerbs(
  tokens: readonly NLPToken[]
): string[] {
  const actions = new Set<string>();

  for (const token of tokens) {
    if (
      ACTION_VERBS.has(
        token.normalized
      )
    ) {
      actions.add(
        token.normalized
      );
    }
  }

  return Array.from(actions);
}

function isLikelyPhoneNumber(
  text: string
): boolean {
  const digits = text.replace(
    /\D/g,
    ""
  );

  return (
    digits.length >= 9 &&
    digits.length <= 15 &&
    /^[+\d\s()-]+$/.test(text)
  );
}

function isLikelyCalendarYear(
  token: NLPToken
): boolean {
  if (
    token.kind !== "number" ||
    !/^\d{4}$/.test(token.text)
  ) {
    return false;
  }

  const year = Number(token.text);

  return year >= 1900 && year <= 2100;
}

function isExperienceDuration(
  token: NLPToken
): boolean {
  return (
    token.kind === "duration" &&
    /\b(?:years?|yrs?|months?|mos?)\b/i.test(
      token.text
    )
  );
}

export function extractNumericEvidence(
  statement: EvidenceStatement
): NumericEvidence[] {
  const result: NumericEvidence[] = [];

  if (
    statement.section === "header" ||
    statement.section === "languages"
  ) {
    return result;
  }

  const hasOutcomeVerb =
    statement.tokens.some(
      (token) =>
        OUTCOME_VERBS.has(
          token.normalized
        )
    );

  const practical =
    PRACTICAL_SECTIONS.has(
      statement.section
    );

  for (const token of statement.tokens) {
    if (!isNumericToken(token)) {
      continue;
    }

    if (
      isLikelyPhoneNumber(token.text) ||
      isLikelyCalendarYear(token)
    ) {
      continue;
    }

    result.push({
      text: token.text,

      normalized: token.normalized,

      kind: token.kind,

      start: token.start,
      end: token.end,

      achievementCandidate:
        practical &&
        hasOutcomeVerb &&
        !isExperienceDuration(token),
    });
  }

  return result;
}

function getPhraseWindow(
  statement: EvidenceStatement,
  phrase: PhraseCandidate
): {
  before: string;
  after: string;
  tokens: NLPToken[];
} {
  const tokens = statement.tokens;

  const firstIndex = tokens.findIndex(
    (token) =>
      token.start === phrase.start
  );

  const lastIndex = tokens.findIndex(
    (token) =>
      token.end === phrase.end
  );

  if (
    firstIndex < 0 ||
    lastIndex < firstIndex
  ) {
    return {
      before: "",
      after: "",
      tokens: [],
    };
  }

  const windowStart = Math.max(
    0,
    firstIndex -
      NLP_CONFIG.context.evidenceWindow
  );

  const windowEnd = Math.min(
    tokens.length,
    lastIndex +
      NLP_CONFIG.context.evidenceWindow +
      1
  );

  const before = tokens
    .slice(windowStart, firstIndex)
    .map((token) => token.text)
    .join(" ");

  const after = tokens
    .slice(lastIndex + 1, windowEnd)
    .map((token) => token.text)
    .join(" ");

  return {
    before,
    after,
    tokens: tokens.slice(
      windowStart,
      windowEnd
    ),
  };
}

export function classifyEvidenceContext(
  statement: EvidenceStatement,
  phrase: PhraseCandidate
): EvidenceContext {
  const window = getPhraseWindow(
    statement,
    phrase
  );

  const before = window.before;

  const after = window.after;

  if (
    matchesAny(
      before,
      NEGATION_PATTERNS
    )
  ) {
    return "negated";
  }

  if (
    matchesAny(
      before,
      ASPIRATIONAL_PATTERNS
    )
  ) {
    return "aspirational";
  }

  if (
    matchesAny(
      before,
      INCIDENTAL_PATTERNS
    ) ||
    matchesAny(
      " " + after,
      INCIDENTAL_SUFFIX_PATTERNS
    )
  ) {
    return "incidental";
  }

  if (
    matchesAny(
      before,
      LEARNING_PATTERNS
    )
  ) {
    return "studied";
  }

  if (
    LEARNING_SECTIONS.has(
      statement.section
    )
  ) {
    return "studied";
  }

  if (
    statement.section === "skills"
  ) {
    return "listed";
  }

  const actions = extractActionVerbs(
    window.tokens.filter(
      (token) =>
        token.end <= phrase.start
    )
  );

  if (
    PRACTICAL_SECTIONS.has(
      statement.section
    ) &&
    actions.length > 0
  ) {
    return "demonstrated";
  }

  if (
    matchesAny(
      before,
      PROFICIENCY_PATTERNS
    )
  ) {
    return "listed";
  }

  if (
    statement.section === "summary"
  ) {
    return "listed";
  }

  return "unknown";
}

export function analyzeSectionContext(
  input: NLPSectionInput,
  vocabulary: VocabularyResult
): ContextAnalysisResult {
  const statements =
    splitEvidenceStatements(input);

  const evidence: SkillEvidence[] = [];

  const counts: Record<
    EvidenceContext,
    number
  > = {
    demonstrated: 0,
    listed: 0,
    studied: 0,
    aspirational: 0,
    negated: 0,
    incidental: 0,
    unknown: 0,
  };

  for (const match of vocabulary.matches) {
    const phrase = match.phrase;

    if (
      phrase.section !== input.section ||
      phrase.start < 0 ||
      phrase.end > input.text.length ||
      phrase.start >= phrase.end ||
      input.text.slice(
        phrase.start,
        phrase.end
      ) !== phrase.text
    ) {
      continue;
    }

    const statement = statements.find(
      (item) =>
        phrase.start >= item.start &&
        phrase.end <= item.end
    );

    if (!statement) {
      continue;
    }

    const context =
      classifyEvidenceContext(
        statement,
        phrase
      );

    const window = getPhraseWindow(
      statement,
      phrase
    );

    const numericEvidence =
      extractNumericEvidence(
        statement
      ).map((item) => ({
        ...item,

        achievementCandidate:
          item.achievementCandidate &&
          context === "demonstrated",
      }));

    const maximumLength =
      NLP_CONFIG.limits.maximumEvidenceLength;

    const evidenceStart = Math.max(
      statement.start,
      phrase.end - maximumLength
    );

    const evidenceEnd = Math.min(
      statement.end,
      evidenceStart + maximumLength
    );

    evidence.push({
      phrase,

      vocabulary: match.matches,

      evidence: {
        text: input.text.slice(
          evidenceStart,
          evidenceEnd
        ),

        section: input.section,

        start: evidenceStart,
        end: evidenceEnd,

        context,

        actionVerbs:
          extractActionVerbs(
            window.tokens
          ),

        numericExpressions:
          numericEvidence.map(
            (item) => item.text
          ),

        negated:
          context === "negated",
      },

      numericEvidence,
    });

    counts[context]++;
  }

  return {
    version: NLP_CONFIG.version,

    section: input.section,

    statementCount: statements.length,

    evidenceCount: evidence.length,

    evidence,

    counts,

    truncated: vocabulary.truncated,
  };
}