import {
  MANIPULATION_CONFIG,
} from "@/config/manipulation";

import type {
  ManipulationFinding,
} from "./types";

import {
  tokenizeManipulationText,
} from "./normalization";

import {
  countRepeatedTokens,
  findConsecutiveRepetitions,
} from "./repetition";

export type KeywordAnalysisInput = {
  text: string;

  section: string | null;

  extractionReliable: boolean;
};

export function detectKeywordStuffing(
  input: KeywordAnalysisInput
): ManipulationFinding[] {
  if (!input.extractionReliable) {
    return [];
  }

  const tokenization =
    tokenizeManipulationText(
      input.text
    );

  if (tokenization.truncated) {
    return [];
  }

  const tokens =
    tokenization.tokens;

  const findings:
    ManipulationFinding[] = [];

  const consecutive =
    findConsecutiveRepetitions(
      tokens
    );

  if (consecutive.length > 0) {
    const maximumCount =
      Math.max(
        ...consecutive.map(
          (item) => item.count
        )
      );

    findings.push({
      id: "consecutive-keyword-repetition",

      category: "keyword-stuffing",

      confidence: "high",

      severity: "warning",

      evidenceStatus: "observed",

      message:
        "Repeated consecutive words were detected.",

      recommendation:
        "Remove unnecessary repeated keywords and describe genuine skills or experience clearly.",

      evidence: [
        {
          type: "consecutive-token-run",

          count: maximumCount,

          section: input.section,

          lineIndices: [],
        },
      ],

      penaltyEligible: false,

      existingQualityIssue: false,
    });
  }

  if (
    tokens.length <
    MANIPULATION_CONFIG.repetition
      .minimumDocumentTokens
  ) {
    return findings;
  }

  const repeated =
    countRepeatedTokens(
      tokens
    );

  const consecutiveTokens =
    new Set(
      consecutive.map(
        (item) => item.token
      )
    );

  const suspicious =
    repeated.filter(
      (item) =>
        item.ratio >=
          MANIPULATION_CONFIG.repetition
            .suspiciousTokenRatio &&
        !consecutiveTokens.has(
          item.token
        )
    );

  if (suspicious.length > 0) {
    findings.push({
      id: "excessive-keyword-frequency",

      category: "keyword-stuffing",

      confidence: "moderate",

      severity: "informational",

      evidenceStatus: "suspected",

      message:
        "Some words occur unusually frequently in the analyzed content.",

      recommendation:
        "Review repeated terminology and retain repetitions that accurately describe your experience.",

      evidence: suspicious
        .slice(
          0,
          MANIPULATION_CONFIG.limits
            .maximumEvidenceItems
        )
        .map((item) => ({
          type: "high-token-frequency",

          count: item.count,

          section: input.section,

          lineIndices: [],
        })),

      penaltyEligible: false,

      existingQualityIssue: false,
    });
  }

  return findings;
}