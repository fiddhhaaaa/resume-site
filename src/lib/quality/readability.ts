import { QUALITY_CONFIG } from "@/config/quality";

import type {
  QualityInput,
  QualityModuleResult,
} from "./types";

import {
  createCriterion,
  createEvidence,
  createQualityModule,
  getQualitySections,
  ratioPoints,
} from "./utils";

const BULLET_RE =
  /^(?:[•●▪◦‣∙*–—-]|\d+[.)])\s+/u;

const UNSUPPORTED_RE =
  /[\uE000-\uF8FF\uFFFD]/u;

export function scoreQualityReadability({
  prepared,
  level,
}: QualityInput): QualityModuleResult {
  const parsed = prepared.original;

  const weights =
    QUALITY_CONFIG.criteria.readability;

  const {
    columns,
    tables,
    textBoxes,
    images,
  } = parsed.detailedLayout;

  const reliable =
    parsed.reliability.status === "reliable";

  const readingVerified =
    reliable &&
    parsed.reliability.readingOrderReliable &&
    parsed.reliability.physicalLinesVerified;

  const verifiedSingle =
    readingVerified &&
    parsed.layoutKind === "single-column" &&
    parsed.columnCount === 1 &&
    columns.status === "not-detected";

  const verifiedMulti =
    readingVerified &&
    (
      parsed.layoutKind === "multi-column" ||
      parsed.layoutKind === "mixed"
    ) &&
    (parsed.columnCount ?? 0) > 1 &&
    columns.status === "detected";

  const layoutFeatures = [
    tables,
    textBoxes,
  ];

  const knownFeatures =
    layoutFeatures.filter(
      (feature) =>
        feature.status !== "unknown"
    );

  const safeFeatures =
    knownFeatures.filter(
      (feature) =>
        feature.status === "not-detected"
    );

  const recommendedPages =
    QUALITY_CONFIG.recommendations.pages[level];

  const practicalSections =
    getQualitySections(prepared, [
      "experience",
      "internships",
      "projects",
    ]);

  const practicalLines =
    practicalSections.flatMap(
      (section) => section.lines
    );

  const bullets =
    practicalLines.filter(
      (line) => BULLET_RE.test(line.text)
    );

  const unsupported =
    prepared.lines.filter(
      (line) =>
        UNSUPPORTED_RE.test(line.text)
    );

  const readableBulletCount =
    bullets.filter(
      (line) =>
        !UNSUPPORTED_RE.test(line.text)
    ).length;

  const bulletPoints =
    bullets.length === 0
      ? null
      : ratioPoints(
          readableBulletCount,
          bullets.length,
          weights.bulletPresentation
        );

  const tips: string[] = [];

  if (verifiedMulti) {
    tips.push(
      "Use a single-column layout to become eligible for a score above 79."
    );
  }

  if (bullets.length === 0) {
    tips.push(
      "Use concise statements or standard bullet points to describe practical work."
    );
  }

  return createQualityModule({
    id: "readability",
    label: "Readability and formatting",

    criteria: [
      createCriterion({
        id: "QR_EXTRACTION",
        label: "Text extraction",
        max: weights.extraction,
        points:
          reliable
            ? weights.extraction
            : null,
        message:
          reliable
            ? "Resume text was reliably extracted."
            : "Text extraction could not be reliably verified.",
      }),

      createCriterion({
        id: "QR_READING_ORDER",
        label: "Reading order",
        max: weights.readingOrder,
        points:
          readingVerified
            ? weights.readingOrder
            : null,
        message:
          readingVerified
            ? "Document reading order is verified."
            : "Document reading order could not be verified.",
      }),

      createCriterion({
        id: "QR_COLUMNS",
        label: "Column layout",
        max: weights.columns,
        points:
          verifiedSingle
            ? weights.columns
            : verifiedMulti
              ? 0
              : null,
        message:
          verifiedSingle
            ? "Verified single-column layout."
            : verifiedMulti
              ? "Replace the multi-column or mixed layout with a single-column layout."
              : "Column layout could not be verified.",
      }),

      createCriterion({
        id: "QR_TABLES_TEXTBOXES",
        label: "Tables and text boxes",
        max: weights.tablesAndTextBoxes,
        points:
          knownFeatures.length !==
            layoutFeatures.length
            ? null
            : ratioPoints(
                safeFeatures.length,
                layoutFeatures.length,
                weights.tablesAndTextBoxes
              ),
        message:
          knownFeatures.length !==
            layoutFeatures.length
            ? "Table or text-box presence could not be fully verified."
            : safeFeatures.length ===
                layoutFeatures.length
              ? "No tables or text boxes detected."
              : "Move important information into the main document text.",
      }),

      createCriterion({
        id: "QR_LENGTH",
        label: "Resume length",
        max: weights.length,
        points:
          parsed.pages === null
            ? null
            : parsed.pages <= recommendedPages
              ? weights.length
              : parsed.pages ===
                  recommendedPages + 1
                ? weights.length / 2
                : 0,
        message:
          parsed.pages === null
            ? "Actual document page count is unavailable."
            : parsed.pages <= recommendedPages
              ? "Resume is within the recommended page length."
              : `Consider reducing the resume to ${recommendedPages} page(s) where appropriate.`,
      }),

      createCriterion({
        id: "QR_BULLETS",
        label: "Bullet presentation",
        max: weights.bulletPresentation,
        points: bulletPoints,
        message:
          bulletPoints === null
            ? "Explicit bullet markers could not be assessed."
            : bulletPoints ===
                weights.bulletPresentation
              ? "Detected bullet statements use readable characters."
              : "Replace unsupported bullet characters with standard text markers.",
        evidence: createEvidence(
          bullets.map(
            (line) => line.index
          )
        ),
      }),

      createCriterion({
        id: "QR_GRAPHICS",
        label: "Graphics and characters",
        max: weights.graphics,
        points:
          unsupported.length > 0
            ? 0
            : images.status === "unknown"
              ? null
              : weights.graphics,
        message:
          unsupported.length > 0
            ? "Replace potentially unsupported characters with readable text."
            : images.status === "unknown"
              ? "Graphical elements could not be fully verified."
              : "No unsupported text characters detected.",
        evidence: createEvidence(
          unsupported.map(
            (line) => line.index
          )
        ),
      }),
    ],

    tips,
  });
}