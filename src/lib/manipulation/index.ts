export {
  MANIPULATION_CONFIG,
} from "@/config/manipulation";

export type * from "./types";

export {
  normalizeManipulationText,
  normalizeManipulationToken,
  tokenizeManipulationText,
  normalizeManipulationLine,
} from "./normalization";

export {
  isRepetitionCandidate,
  countRepeatedTokens,
  findConsecutiveRepetitions,
} from "./repetition";

export {
  compareFindingPriority,
  finalizeManipulationFindings,
  summarizeManipulationFindings,
} from "./findings";

export {
  detectKeywordStuffing,
} from "./keyword-stuffing";

export type {
  KeywordAnalysisInput,
} from "./keyword-stuffing";

export {
  findDuplicateContent,
  detectDuplicateContent,
} from "./duplicate-content";

export type {
  DuplicateContentLine,
  DuplicateContentGroup,
} from "./duplicate-content";

export {
  calculateSkillRepetition,
  detectRepeatedSkills,
} from "./repeated-skills";

export type {
  RecognizedSkillOccurrence,
  SkillRepetitionInput,
  SkillRepetitionStatistics,
} from "./repeated-skills";

export {
  extractMetricOccurrences,
  detectSuspiciousMetrics,
} from "./metrics";

export type {
  MetricAnalysisLine,
  MetricOccurrence,
  MetricAnalysisInput,
} from "./metrics";

export {
  hasMeaningfulSectionContent,
  detectEmptySections,
} from "./empty-sections";

export type {
  IntegritySection,
  EmptySectionAnalysisInput,
} from "./empty-sections";

export {
  detectHiddenText,
} from "./hidden-text";

export type {
  HiddenTextMethod,
  HiddenTextEvidence,
  HiddenTextAnalysisInput,
  HiddenTextAnalysisResult,
} from "./hidden-text";