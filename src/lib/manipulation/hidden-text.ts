import { MANIPULATION_CONFIG } from "@/config/manipulation";

import type {
  ManipulationFinding,
} from "./types";

export type HiddenTextMethod =
  | "invisible-rendering-mode"
  | "zero-opacity"
  | "hidden-document-property"
  | "matching-background-color"
  | "outside-visible-page";

export type HiddenTextEvidence = {
  method: HiddenTextMethod;

  pageNumber: number | null;

  characterCount: number;

  verified: boolean;

  purpose:
    | "ocr"
    | "accessibility"
    | "unknown";
};

export type HiddenTextAnalysisInput = {
  inspectionStatus:
    | "complete"
    | "partial"
    | "unavailable";

  evidence: readonly HiddenTextEvidence[];
};

export type HiddenTextAnalysisResult = {
  status:
    | "complete"
    | "partial"
    | "unavailable";

  findings: ManipulationFinding[];
};

const SUPPORTED_METHODS =
  new Set<HiddenTextMethod>([
    "invisible-rendering-mode",
    "zero-opacity",
    "hidden-document-property",
    "matching-background-color",
    "outside-visible-page",
  ]);

export function detectHiddenText(
  input: HiddenTextAnalysisInput
): HiddenTextAnalysisResult {
  if (
    input.inspectionStatus !== "complete"
  ) {
    return {
      status: input.inspectionStatus,

      findings: [],
    };
  }

  if (
    input.evidence.length >
    MANIPULATION_CONFIG.limits.maximumLines
  ) {
    return {
      status: "partial",

      findings: [],
    };
  }

  const valid: HiddenTextEvidence[] = [];
  const seen = new Set<string>();

  let incompleteEvidence = false;

  for (const item of input.evidence) {
    if (
      !SUPPORTED_METHODS.has(item.method) ||
      !Number.isSafeInteger(
        item.characterCount
      ) ||
      item.characterCount <= 0 ||
      item.characterCount >
        MANIPULATION_CONFIG.limits
          .maximumInputCharacters ||
      (
        item.pageNumber !== null &&
        (
          !Number.isSafeInteger(
            item.pageNumber
          ) ||
          item.pageNumber < 1
        )
      ) ||
      (
        item.purpose !== "ocr" &&
        item.purpose !== "accessibility" &&
        item.purpose !== "unknown"
      )
    ) {
      incompleteEvidence = true;

      continue;
    }

    if (!item.verified) {
      incompleteEvidence = true;

      continue;
    }

    // Legitimate OCR and accessibility layers
    // must not be treated as manipulation.

    if (
      item.purpose === "ocr" ||
      item.purpose === "accessibility"
    ) {
      continue;
    }

    const key = JSON.stringify([
      item.method,
      item.pageNumber,
      item.characterCount,
    ]);

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);

    valid.push(item);
  }

  if (valid.length === 0) {
    return {
      status:
        incompleteEvidence
          ? "partial"
          : "complete",

      findings: [],
    };
  }

  return {
    status:
      incompleteEvidence
        ? "partial"
        : "complete",

    findings: [
      {
        id: "verified-nonvisible-text",

        category: "hidden-text",

        confidence: "high",

        severity: "warning",

        evidenceStatus: "verified",

        message:
          "Document inspection identified text that may not be visible in the normal document view.",

        recommendation:
          "Review the document for unintended invisible content while preserving legitimate OCR and accessibility information.",

        evidence: valid
          .slice(
            0,
            MANIPULATION_CONFIG.limits
              .maximumEvidenceItems
          )
          .map((item) => ({
            type: item.method,

            count: item.characterCount,

            section: null,

            lineIndices: [],
          })),

        penaltyEligible: false,

        existingQualityIssue: false,
      },
    ],
  };
}