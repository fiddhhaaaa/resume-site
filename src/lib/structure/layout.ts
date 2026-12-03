import { STRUCTURE_STANDARD } from "@/config/structure";

import type {
  StructureValidationInput,
  StructureRuleResult,
  StructureRuleStatus,
} from "./types";

function createRule(
  id: string,
  status: StructureRuleStatus,
  message: string
): StructureRuleResult {
  return {
    id,
    category: "layout",
    status,
    message,
    lineIndices: [],
  };
}

export function validateLayout(
  input: StructureValidationInput
): StructureRuleResult[] {
  const { original, lines } = input.prepared;

  const config = STRUCTURE_STANDARD.layout;

  const reliability = original.reliability;

  const rules: StructureRuleResult[] = [];

  // L01 - EXTRACTION RELIABILITY

  const extractionReliable =
    reliability.status === "reliable";

  rules.push(
    createRule(
      "L01_EXTRACTION_RELIABILITY",
      extractionReliable
        ? "pass"
        : "uncertain",
      extractionReliable
        ? "Document extraction passed reliability checks."
        : "Document extraction could not be reliably verified."
    )
  );

  // L02 - READING ORDER

  if (!config.requireVerifiedReadingOrder) {
    rules.push(
      createRule(
        "L02_READING_ORDER",
        "not-applicable",
        "Reading order verification is not required."
      )
    );
  } else {
    rules.push(
      createRule(
        "L02_READING_ORDER",
        reliability.readingOrderReliable
          ? "pass"
          : "uncertain",
        reliability.readingOrderReliable
          ? "Document reading order is verified."
          : "Document reading order could not be verified."
      )
    );
  }

  // L03 - PHYSICAL LINE VERIFICATION

  if (!config.requireVerifiedPhysicalLines) {
    rules.push(
      createRule(
        "L03_PHYSICAL_LINES",
        "not-applicable",
        "Physical line verification is not required."
      )
    );
  } else {
    rules.push(
      createRule(
        "L03_PHYSICAL_LINES",
        reliability.physicalLinesVerified
          ? "pass"
          : "uncertain",
        reliability.physicalLinesVerified
          ? "Physical line placement is verified."
          : "Physical line placement could not be verified."
      )
    );
  }

  // L04 - SUFFICIENT LOGICAL LINES

  const sufficientLines =
    lines.length >= 8;

  rules.push(
    createRule(
      "L04_SUFFICIENT_LINES",
      sufficientLines
        ? "pass"
        : "uncertain",
      sufficientLines
        ? "Sufficient logical lines are available."
        : "Insufficient logical lines for reliable structure validation."
    )
  );

  // L05 - COLUMN CLASSIFICATION

  const columns =
    original.detailedLayout.columns;

  const columnCount =
    original.columnCount;

  const layoutKind =
    original.layoutKind;

  const sourceVerified =
    extractionReliable &&
    reliability.readingOrderReliable &&
    reliability.physicalLinesVerified;

  const verifiedSingleColumn =
    sourceVerified &&
    layoutKind === "single-column" &&
    columnCount === 1 &&
    columns.status === "not-detected";

  const verifiedMultiColumn =
    sourceVerified &&
    (
      layoutKind === "multi-column" ||
      layoutKind === "mixed"
    ) &&
    columnCount != null &&
    columnCount > 1 &&
    columns.status === "detected";

  const columnClassificationVerified =
    verifiedSingleColumn ||
    verifiedMultiColumn;

  rules.push(
    createRule(
      "L05_COLUMN_CLASSIFICATION",
      columnClassificationVerified
        ? "pass"
        : "uncertain",
      columnClassificationVerified
        ? "Document column classification is verified."
        : "Document column classification could not be reliably verified."
    )
  );

  // L06 - MANDATORY SINGLE-COLUMN RULE

  if (!config.requireSingleColumn) {
    rules.push(
      createRule(
        "L06_SINGLE_COLUMN",
        "not-applicable",
        "Single-column layout is not mandatory."
      )
    );
  } else if (verifiedSingleColumn) {
    rules.push(
      createRule(
        "L06_SINGLE_COLUMN",
        "pass",
        "The resume uses a verified single-column layout."
      )
    );
  } else if (verifiedMultiColumn) {
    rules.push(
      createRule(
        "L06_SINGLE_COLUMN",
        "fail",
        "A verified multi-column or mixed-column layout was detected. Use a single-column resume layout."
      )
    );
  } else {
    rules.push(
      createRule(
        "L06_SINGLE_COLUMN",
        "uncertain",
        "Single-column compliance could not be verified."
      )
    );
  }

  return rules;
}