import type {
  NLPSection,
} from "@/config/nlp";

export type {
  NLPSection,
} from "@/config/nlp";

export type TokenKind =
  | "word"
  | "technical"
  | "number"
  | "percentage"
  | "currency"
  | "duration"
  | "date"
  | "email"
  | "url"
  | "punctuation"
  | "symbol";

export interface NLPToken {
  index: number;

  text: string;
  normalized: string;

  kind: TokenKind;

  start: number;
  end: number;

  line: number;
  column: number;

  section: NLPSection;
}

export interface TokenizationOptions {
  section?: NLPSection;
}

export interface TokenizationResult {
  version: string;

  tokens: NLPToken[];

  textLength: number;
  tokenCount: number;
  lineCount: number;
}

export interface NLPSectionInput {
  section: NLPSection;
  text: string;
}

export interface PhraseCandidate {
  text: string;
  normalized: string;

  section: NLPSection;

  start: number;
  end: number;

  tokenStart: number;
  tokenEnd: number;

  wordCount: number;
}

export type EvidenceContext =
  | "demonstrated"
  | "listed"
  | "studied"
  | "aspirational"
  | "negated"
  | "incidental"
  | "unknown";

export interface ContextualEvidence {
  text: string;

  section: NLPSection;

  start: number;
  end: number;

  context: EvidenceContext;

  actionVerbs: string[];

  numericExpressions: string[];

  negated: boolean;
}

export interface NLPWarning {
  code: string;
  message: string;
}

export interface NLPDocument {
  version: string;

  sections: NLPSectionInput[];

  tokens: NLPToken[];

  phrases: PhraseCandidate[];

  evidence: ContextualEvidence[];

  warnings: NLPWarning[];
}
