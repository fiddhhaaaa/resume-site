import { MANIPULATION_CONFIG } from "@/config/manipulation";
import type { PreparedScoreInput } from "@/lib/scoring/types";
import type { DocumentAnalysisResult } from "@/lib/nlp";
import type {
  ManipulationResult,
  ManipulationFinding,
} from "./types";

import { tokenizeManipulationText } from "./normalization";
import { detectKeywordStuffing } from "./keyword-stuffing";
import { detectDuplicateContent } from "./duplicate-content";
import { detectRepeatedSkills } from "./repeated-skills";
import type { RecognizedSkillOccurrence } from "./repeated-skills";
import { detectSuspiciousMetrics } from "./metrics";
import { detectEmptySections } from "./empty-sections";
import { detectHiddenText } from "./hidden-text";

import {
  finalizeManipulationFindings,
  summarizeManipulationFindings,
} from "./findings";

export function createUnavailableManipulationResult(): ManipulationResult {
  return {
    name: MANIPULATION_CONFIG.name,
    version: MANIPULATION_CONFIG.version,

    coverage: {
      status: "unavailable",
      extractionReliable: false,
      inputCharacters: 0,
      analyzedCharacters: 0,
      tokenCount: 0,
      lineCount: 0,
      truncated: false,
    },

    findings: [],
    summary: summarizeManipulationFindings([]),

    warnings: [
      "Resume integrity analysis is unavailable.",
    ],

    notes: [
      "No additional score deductions were applied.",
    ],
  };
}

export function analyzeResumeIntegrity(
  input: PreparedScoreInput,
  document?: DocumentAnalysisResult
): ManipulationResult {
  const reliable =
    input.parsed.reliability.status === "reliable" &&
    input.parsed.reliability.physicalLinesVerified &&
    input.parsed.reliability.readingOrderReliable;

  if (!reliable) {
    return createUnavailableManipulationResult();
  }

  const sections = input.prepared.sections;

  const lines = sections.flatMap(
    (section) =>
      section.lines.map((line) => ({
        text: line.text,
        lineIndex: line.index,
        section:
          section.id + "-" + section.headingIndex,
      }))
  );

  const text = sections
    .map((section) => section.text)
    .join("\n");

  const tokenization =
    tokenizeManipulationText(text);

  const truncated =
    tokenization.truncated ||
    lines.length >
      MANIPULATION_CONFIG.limits.maximumLines;

  const findings: ManipulationFinding[] = [];

  const warnings: string[] = [];

  if (!truncated) {
    // Analyze individual physical lines.
    // Do not combine consecutive words across
    // unrelated sections or statements.

    for (const line of lines) {
      findings.push(
        ...detectKeywordStuffing({
          text: line.text,
          section: line.section,
          extractionReliable: true,
        }).filter(
          (finding) =>
            finding.id ===
            "consecutive-keyword-repetition"
        )
      );
    }

    // Analyze overall keyword frequency
    // independently within each section.

    for (const section of sections) {
      findings.push(
        ...detectKeywordStuffing({
          text: section.text,

          section:
            section.id + "-" +
            section.headingIndex,

          extractionReliable: true,
        }).filter(
          (finding) =>
            finding.id ===
            "excessive-keyword-frequency"
        )
      );
    }

    findings.push(
      ...detectDuplicateContent(
        lines,
        true
      )
    );

    findings.push(
      ...detectSuspiciousMetrics({
        lines,
        extractionReliable: true,
      })
    );

    findings.push(
      ...detectEmptySections({
        extractionReliable: true,

        sections: sections.map(
          (section) => ({
            id: section.id,

            headingLineIndex:
              section.headingIndex,

            contentLines:
              section.lines.map(
                (line) => line.text
              ),

            boundaryVerified: true,
          })
        ),
      })
    );

    // Reuse recognized NLP evidence.
    // No additional occupational database query.

    if (
      document &&
      document.coverage.status === "complete" &&
      !document.coverage.truncated
    ) {
      for (const section of document.sections) {
        if (
          section.input.sourceSection !== "skills"
        ) {
          continue;
        }

        const bySource = new Map<
          string,
          RecognizedSkillOccurrence[]
        >();

        for (const skill of document.skills) {
          for (const occurrence of skill.occurrences) {
            if (
              occurrence.sectionId !==
                section.input.id ||
              occurrence.context !== "listed" ||
              occurrence.start < 0 ||
              occurrence.end >
                section.input.text.length
            ) {
              continue;
            }

            const sourceId = skill.skill.source_id;

            const items =
              bySource.get(sourceId) ?? [];

            items.push({
              skillId: skill.skill.id,
              sourceId,

              sectionId:
                occurrence.sectionId,

              start: occurrence.start,
              end: occurrence.end,
            });

            bySource.set(
              sourceId,
              items
            );
          }
        }

        for (const occurrences of bySource.values()) {
          const sorted = [...occurrences].sort(
            (a, b) =>
              a.start - b.start ||
              b.end - a.end ||
              a.skillId.localeCompare(b.skillId)
          );

          const unique: RecognizedSkillOccurrence[] = [];

          let previousEnd = -1;

          for (const occurrence of sorted) {
            if (
              occurrence.start < previousEnd
            ) {
              continue;
            }

            unique.push(occurrence);
            previousEnd = occurrence.end;
          }

          findings.push(
            ...detectRepeatedSkills({
              sectionId: section.input.id,

              sectionTokenCount:
                section.tokenCount,

              occurrences: unique,

              extractionReliable: true,

              recognitionComplete: true,
            })
          );
        }
      }
    } else {
      warnings.push(
        "Recognized skill repetition could not be fully assessed."
      );
    }
  } else {
    warnings.push(
      "Integrity analysis exceeded the supported input limits."
    );
  }

  // The current parser does not verify
  // document rendering visibility.

  const hiddenText = detectHiddenText({
    inspectionStatus: "unavailable",
    evidence: [],
  });

  findings.push(...hiddenText.findings);

  warnings.push(
    "Hidden text visibility inspection is unavailable."
  );

  const finalized =
    finalizeManipulationFindings(findings);

  return {
    name: MANIPULATION_CONFIG.name,

    version: MANIPULATION_CONFIG.version,

    coverage: {
      status: "partial",

      extractionReliable: true,

      inputCharacters:
        tokenization.inputCharacters,

      analyzedCharacters:
        truncated
          ? 0
          : tokenization.analyzedCharacters,

      tokenCount:
        tokenization.tokens.length,

      lineCount: lines.length,

      truncated,
    },

    findings: finalized,

    summary:
      summarizeManipulationFindings(
        finalized
      ),

    warnings,

    notes: [
      "Integrity findings are advisory.",
      "Repeated content does not establish dishonest intent.",
      "Existing resume quality deductions are not applied again.",
      "No additional score deductions were applied.",
    ],
  };
}