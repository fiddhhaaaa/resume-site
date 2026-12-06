import { NLP_CONFIG } from "@/config/nlp";

import {
  findSkillsBatch,
} from "@/lib/knowledge";

import type {
  SkillMatch,
} from "@/lib/knowledge";

import {
  extractSectionPhrases,
  getUniquePhraseTerms,
} from "./phrases";

import {
  createLookupBatches,
  matchVocabulary,
} from "./vocabulary";

import {
  resolveVocabularyOverlaps,
} from "./overlaps";

import {
  analyzeSectionContext,
} from "./context";

import type {
  PreparedResume,
  SectionId,
} from "@/lib/preprocessing";

import type {
  NLPSection,
  NLPSectionInput,
  NLPWarning,
  EvidenceContext,
} from "./types";

import type {
  VocabularyLookup,
  VocabularyResult,
} from "./vocabulary";

import type {
  ContextAnalysisResult,
  SkillEvidence,
} from "./context";

export interface DocumentSectionInput
  extends NLPSectionInput {
  id: string;
  heading: string;
  sourceSection: SectionId | "header";
  lineIndices: number[];
}

export interface DocumentSectionResult {
  input: DocumentSectionInput;
  vocabulary: VocabularyResult;
  context: ContextAnalysisResult;
  tokenCount: number;
  phraseCount: number;
  removedOverlappingMatches: number;
  removedOverlappingSkillReferences: number;
}

export interface DocumentEvidenceOccurrence {
  sectionId: string;
  section: NLPSection;
  start: number;
  end: number;
  context: EvidenceContext;
  evidence: SkillEvidence;
}

export interface AggregatedSkillEvidence {
  skill: SkillMatch;
  occurrenceCount: number;
  contexts: Record<EvidenceContext, number>;
  sections: NLPSection[];
  strongestContext: EvidenceContext;
  hasPositiveEvidence: boolean;
  hasDemonstratedEvidence: boolean;
  hasNegatedEvidence: boolean;
  conflictingEvidence: boolean;
  occurrences: DocumentEvidenceOccurrence[];
}

export interface DocumentCoverage {
  status: "complete" | "partial" | "empty";
  sectionCount: number;
  tokenCount: number;
  candidateCount: number;
  uniqueTermCount: number;
  matchedTermCount: number;
  unmatchedTermCount: number;
  lookupBatches: number;
  truncated: boolean;
}

export interface DocumentAnalysisResult {
  version: string;
  preprocessingVersion: string | null;
  sections: DocumentSectionResult[];
  skills: AggregatedSkillEvidence[];
  coverage: DocumentCoverage;
  warnings: NLPWarning[];
}

const MAXIMUM_DOCUMENT_CANDIDATES = 5000;

const MAXIMUM_DOCUMENT_SECTIONS = 100;

const MATCH_LIMIT = 20;

const defaultLookup: VocabularyLookup =
  async (terms) =>
    findSkillsBatch(terms, {
      limit: MATCH_LIMIT,
    });

const CONTEXT_PRIORITY: Record<
  EvidenceContext,
  number
> = {
  demonstrated: 7,
  listed: 6,
  studied: 5,
  unknown: 4,
  incidental: 3,
  aspirational: 2,
  negated: 1,
};

const SECTION_MAP: Record<
  SectionId,
  NLPSection | null
> = {
  summary: "summary",
  skills: "skills",
  experience: "experience",
  internships: "experience",
  education: "education",
  projects: "projects",
  certifications: "certifications",
  training: "training",
  achievements: "achievements",
  languages: "languages",
  volunteering: "volunteer",
  publications: "additional",
  references: null,
  interests: null,
  "personal-details": null,
  other: "additional",
};

function emptyContextCounts(): Record<
  EvidenceContext,
  number
> {
  return {
    demonstrated: 0,
    listed: 0,
    studied: 0,
    aspirational: 0,
    negated: 0,
    incidental: 0,
    unknown: 0,
  };
}

export function mapPreparedSection(
  section: SectionId
): NLPSection | null {
  return SECTION_MAP[section] ?? null;
}

export function createDocumentSections(
  prepared: PreparedResume
): DocumentSectionInput[] {
  const sections: DocumentSectionInput[] = [];

  const title = prepared.header.jobTitle;

  if (title?.value.trim()) {
    sections.push({
      id: "header",
      heading: "Professional Title",
      sourceSection: "header",
      section: "header",
      text: title.value,
      lineIndices: [title.lineIndex],
    });
  }

  for (const item of prepared.sections) {
    const section =
      mapPreparedSection(item.id);

    if (
      section === null ||
      !item.text.trim()
    ) {
      continue;
    }

    sections.push({
      id:
        item.id +
        "-" +
        item.headingIndex,

      heading: item.heading,

      sourceSection: item.id,

      section,

      text: item.text,

      lineIndices: item.lines.map(
        (line) => line.index
      ),
    });
  }

  return sections;
}

function compareStrings(
  first: string,
  second: string
): number {
  if (first < second) {
    return -1;
  }

  if (first > second) {
    return 1;
  }

  return 0;
}

export function aggregateDocumentSkills(
  sections: readonly DocumentSectionResult[]
): AggregatedSkillEvidence[] {
  const aggregated = new Map<
    string,
    AggregatedSkillEvidence
  >();

  for (const section of sections) {
    for (
      const item of section.context.evidence
    ) {
      for (const skill of item.vocabulary) {
        let current =
          aggregated.get(skill.id);

        if (!current) {
          current = {
            skill,

            occurrenceCount: 0,

            contexts:
              emptyContextCounts(),

            sections: [],

            strongestContext:
              item.evidence.context,

            hasPositiveEvidence: false,

            hasDemonstratedEvidence: false,

            hasNegatedEvidence: false,

            conflictingEvidence: false,

            occurrences: [],
          };

          aggregated.set(
            skill.id,
            current
          );
        }

        const context =
          item.evidence.context;

        current.occurrenceCount++;

        current.contexts[context]++;

        if (
          !current.sections.includes(
            section.input.section
          )
        ) {
          current.sections.push(
            section.input.section
          );
        }

        if (
          CONTEXT_PRIORITY[context] >
          CONTEXT_PRIORITY[
            current.strongestContext
          ]
        ) {
          current.strongestContext =
            context;
        }

        if (
          context === "demonstrated" ||
          context === "listed" ||
          context === "studied"
        ) {
          current.hasPositiveEvidence =
            true;
        }

        if (context === "demonstrated") {
          current.hasDemonstratedEvidence =
            true;
        }

        if (context === "negated") {
          current.hasNegatedEvidence =
            true;
        }

        current.conflictingEvidence =
          current.hasPositiveEvidence &&
          current.hasNegatedEvidence;

        current.occurrences.push({
          sectionId: section.input.id,

          section: section.input.section,

          start: item.phrase.start,

          end: item.phrase.end,

          context,

          evidence: item,
        });
      }
    }
  }

  return Array.from(
    aggregated.values()
  ).sort(
    (first, second) =>
      CONTEXT_PRIORITY[
        second.strongestContext
      ] -
        CONTEXT_PRIORITY[
          first.strongestContext
        ] ||
      compareStrings(
        first.skill.normalized_label,
        second.skill.normalized_label
      ) ||
      compareStrings(
        first.skill.id,
        second.skill.id
      )
  );
}

export async function analyzeResumeDocument(
  inputs: readonly DocumentSectionInput[],
  lookup: VocabularyLookup = defaultLookup
): Promise<DocumentAnalysisResult> {
  const warnings: NLPWarning[] = [];

  const ids = new Set<string>();

  for (const input of inputs) {
    if (!input.id || ids.has(input.id)) {
      throw new Error(
        "Document section identifiers must be unique."
      );
    }

    ids.add(input.id);
  }

  const selected = inputs.slice(
    0,
    MAXIMUM_DOCUMENT_SECTIONS
  );

  let truncated =
    selected.length < inputs.length;

  let remaining =
    MAXIMUM_DOCUMENT_CANDIDATES;

  let remainingCharacters =
    NLP_CONFIG.limits.maximumTextLength;

  let remainingTokens =
    NLP_CONFIG.limits.maximumTokens;

  const extractedSections: Array<{
    input: DocumentSectionInput;
    extracted: ReturnType<
      typeof extractSectionPhrases
    >;
  }> = [];

  for (const input of selected) {
    if (
      input.text.length >
      remainingCharacters
    ) {
      truncated = true;
      continue;
    }

    const extracted =
      extractSectionPhrases(input);

    if (
      extracted.tokens.length >
      remainingTokens
    ) {
      truncated = true;
      continue;
    }

    remainingCharacters -=
      input.text.length;

    remainingTokens -=
      extracted.tokens.length;

    const phrases =
      extracted.phrases.slice(
        0,
        remaining
      );

    const sectionTruncated =
      extracted.truncated ||
      phrases.length <
        extracted.phrases.length;

    if (sectionTruncated) {
      truncated = true;
    }

    remaining -= phrases.length;

    extractedSections.push({
      input,

      extracted: {
        ...extracted,
        phrases,
        truncated: sectionTruncated,
      },
    });
  }

  const allPhrases =
    extractedSections.flatMap(
      (item) => item.extracted.phrases
    );

  const terms =
    getUniquePhraseTerms(allPhrases);

  const batches =
    createLookupBatches(terms);

  const matchesByTerm = new Map<
    string,
    SkillMatch[]
  >();

  for (const batch of batches) {
    const allowed = new Set(batch);

    const rows = await lookup(batch);

    for (const row of rows) {
      if (
        !allowed.has(
          row.normalizedTerm
        )
      ) {
        continue;
      }

      const unique = new Map<
        string,
        SkillMatch
      >();

      for (
        const skill of
        matchesByTerm.get(
          row.normalizedTerm
        ) ?? []
      ) {
        unique.set(skill.id, skill);
      }

      for (const skill of row.matches) {
        if (!unique.has(skill.id)) {
          unique.set(skill.id, skill);
        }
      }

      matchesByTerm.set(
        row.normalizedTerm,
        Array.from(unique.values())
      );
    }

    for (const term of batch) {
      if (!matchesByTerm.has(term)) {
        matchesByTerm.set(term, []);
        truncated = true;
      }
    }
  }

  const localLookup: VocabularyLookup =
    async (requested) =>
      requested.map((term) => ({
        normalizedTerm: term,

        matches:
          matchesByTerm.get(term) ?? [],
      }));

  const sections: DocumentSectionResult[] =
    [];

  for (const item of extractedSections) {
    const vocabulary =
      await matchVocabulary(
        item.extracted.phrases,
        localLookup
      );

    const resolved =
      resolveVocabularyOverlaps({
        ...vocabulary,

        truncated:
          vocabulary.truncated ||
          item.extracted.truncated,
      });

    const context =
      analyzeSectionContext(
        item.input,
        resolved.vocabulary
      );

    sections.push({
      input: item.input,

      vocabulary: {
        ...resolved.vocabulary,

        lookupBatches: 0,
      },

      context,

      tokenCount:
        item.extracted.tokens.length,

      phraseCount:
        item.extracted.phrases.length,

      removedOverlappingMatches:
        resolved.removedMatches,

      removedOverlappingSkillReferences:
        resolved.removedSkillReferences,
    });
  }

  const matchedTermCount =
    terms.filter(
      (term) =>
        (matchesByTerm.get(term)
          ?.length ?? 0) > 0
    ).length;

  const tokenCount =
    sections.reduce(
      (sum, section) =>
        sum + section.tokenCount,
      0
    );

  if (truncated) {
    warnings.push({
      code: "NLP_DOCUMENT_INCOMPLETE",

      message:
        "Document analysis reached a processing limit or received an incomplete vocabulary response.",
    });
  }

  if (allPhrases.length === 0) {
    warnings.push({
      code: "NLP_NO_VOCABULARY_CANDIDATES",

      message:
        "No eligible vocabulary candidates were available.",
    });
  }

  return {
    version: NLP_CONFIG.version,

    preprocessingVersion: null,

    sections,

    skills:
      aggregateDocumentSkills(sections),

    coverage: {
      status: truncated
        ? "partial"
        : allPhrases.length === 0
          ? "empty"
          : "complete",

      sectionCount: sections.length,

      tokenCount,

      candidateCount:
        allPhrases.length,

      uniqueTermCount: terms.length,

      matchedTermCount,

      unmatchedTermCount:
        terms.length - matchedTermCount,

      lookupBatches: batches.length,

      truncated,
    },

    warnings,
  };
}

export async function analyzePreparedResume(
  prepared: PreparedResume,
  lookup?: VocabularyLookup
): Promise<DocumentAnalysisResult> {
  const inputs =
    createDocumentSections(prepared);

  const result =
    await analyzeResumeDocument(
      inputs,
      lookup
    );

  const unreliable =
    prepared.original.reliability.status !==
      "reliable" ||
    !prepared.original.reliability
      .readingOrderReliable ||
    !prepared.original.reliability
      .physicalLinesVerified;

  const missingSections =
    prepared.sections.length === 0;

  const warnings = [
    ...result.warnings,
  ];

  if (unreliable) {
    warnings.push({
      code: "NLP_SOURCE_UNRELIABLE",

      message:
        "Source extraction reliability has not been fully verified.",
    });
  }

  if (missingSections) {
    warnings.push({
      code: "NLP_SOURCE_SECTIONS_MISSING",

      message:
        "No recognized resume sections were available for document analysis.",
    });
  }

  return {
    ...result,

    preprocessingVersion:
      prepared.preprocessingVersion,

    coverage: {
      ...result.coverage,

      status:
        unreliable || missingSections
          ? "partial"
          : result.coverage.status,
    },

    warnings,
  };
}