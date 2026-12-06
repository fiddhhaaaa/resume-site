export {
  NLP_CONFIG,
} from "@/config/nlp";

export type * from "./types";

export {
  tokenizeResumeText,
  isLexicalToken,
  isNumericToken,
  isContactToken,
  getLexicalTokens,
  getNumericTokens,
} from "./tokenizer";

export {
  extractSectionPhrases,
  getUniquePhraseTerms,
} from "./phrases";

export type {
  PhraseExtractionResult,
} from "./phrases";

export {
  createLookupBatches,
  matchVocabulary,
  matchSectionVocabulary,
} from "./vocabulary";

export type {
  VocabularyMatch,
  VocabularyResult,
  VocabularyLookup,
} from "./vocabulary";

export {
  splitEvidenceStatements,
  extractActionVerbs,
  extractNumericEvidence,
  classifyEvidenceContext,
  analyzeSectionContext,
} from "./context";

export type {
  EvidenceStatement,
  NumericEvidence,
  SkillEvidence,
  ContextAnalysisResult,
} from "./context";

export {
  resolveVocabularyOverlaps,
} from "./overlaps";

export type {
  OverlapResolutionResult,
} from "./overlaps";

export {
  analyzeResumeSection,
} from "./analyze";

export type {
  SectionAnalysisResult,
} from "./analyze";

export {
  mapPreparedSection,
  createDocumentSections,
  aggregateDocumentSkills,
  analyzeResumeDocument,
  analyzePreparedResume,
} from "./document";

export type {
  DocumentSectionInput,
  DocumentSectionResult,
  DocumentEvidenceOccurrence,
  AggregatedSkillEvidence,
  DocumentCoverage,
  DocumentAnalysisResult,
} from "./document";