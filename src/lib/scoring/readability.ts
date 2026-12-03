
import type {
  Issue,
  ModuleResult,
  ScoreInput,
} from "./types";

import { CAP } from "./caps";

const MAX = 25;

const ICON_RE = /[\uE000-\uF8FF\uFFFD]/g;

export function scoreReadability({
  parsed,
  level,
}: ScoreInput): ModuleResult {
  const issues: Issue[] = [];
  const passed: string[] = [];
  const tips: string[] = [];

  // 1. Parsing reliability

  if (parsed.reliability.status === "unreadable") {
    return {
      id: "readability",
      label: "Readability",
      points: 0,
      max: MAX,

      issues: [
        {
          message:
            "Sufficient readable text could not be extracted. Upload a text-based PDF or DOCX file.",
          lost: MAX,
        },
      ],

      passed: [],
      tips: [],

      caps: [
        {
          max: CAP.unreadable,
          reason:
            "Sufficient readable text could not be extracted from the document.",
        },
      ],
    };
  }

  passed.push("Readable text extracted");

  if (parsed.reliability.status === "uncertain") {
    tips.push(
      "Some document properties could not be reliably verified."
    );
  }

  // 2. Reading order

  if (!parsed.reliability.readingOrderReliable) {
    tips.push(
      "The document reading order could not be reliably verified. Use a clear, single-column layout."
    );
  }

  // 3. Detailed layout information

  const {
    columns,
    tables,
    textBoxes,
    images,
  } = parsed.detailedLayout;

  // 4. Column layout

  if (columns.status === "detected") {
    if (parsed.kind === "pdf") {
      // PDF column detection is still heuristic.
      // Do not penalize an unconfirmed layout.

      tips.push(
        "A possible multi-column layout was detected. A single-column layout is recommended."
      );
    } else {
      issues.push({
        message:
          "A multi-column layout was detected. Use a single-column layout to improve reading order.",
        lost: 8,
      });
    }
  } else if (columns.status === "not-detected") {
    passed.push(
      "No multi-column layout detected"
    );
  } else {
    tips.push(
      "Column layout could not be verified."
    );
  }

  // 5. Tables

  if (tables.status === "detected") {
    const count = tables.count ?? 1;

    issues.push({
      message:
        "Tables were detected. Some recruitment systems may read table content out of order. Use plain text and clear headings where possible.",
      lost: Math.min(8, count * 4),
    });
  } else if (tables.status === "not-detected") {
    passed.push("No tables detected");
  } else {
    tips.push(
      "The presence of tables could not be verified."
    );
  }

  // 6. Text boxes

  if (textBoxes.status === "detected") {
    issues.push({
      message:
        "Text boxes were detected. Important resume information should be placed in the main document content.",
      lost: 6,
    });
  } else if (
    textBoxes.status === "not-detected"
  ) {
    passed.push("No text boxes detected");
  } else {
    tips.push(
      "The presence of text boxes could not be verified."
    );
  }

  // 7. Images and graphical elements

  if (
    images.status === "detected" &&
    (images.count ?? 0) >= 4
  ) {
    // Drawing elements do not necessarily
    // represent actual images.

    tips.push(
      "Multiple graphical elements were detected. Ensure that important information is also available as readable text."
    );
  }

  // 8. Unsupported or unusual characters

  const icons =
    parsed.text.match(ICON_RE)?.length ?? 0;

  if (icons > 0) {
    issues.push({
      message:
        "Special or potentially unsupported characters were detected. Use standard text characters for important information.",
      lost: 3,
    });
  }

  // 9. Resume length

  const maxPages =
    level === "fresher" ? 1 : 2;

  if (parsed.pages !== null) {
    // Actual PDF page count

    if (parsed.pages > maxPages) {
      issues.push({
        message:
          level === "fresher"
            ? `Your resume contains ${parsed.pages} pages. Freshers should generally aim for one page.`
            : `Your resume contains ${parsed.pages} pages. Aim for two pages where appropriate.`,
        lost: 3,
      });
    } else {
      passed.push(
        "Resume is within the recommended page length"
      );
    }
  } else {
    // DOCX page count is not available.
    // Estimate length without applying a penalty.

    const words =
      parsed.reliability.wordCount;

    const estimatedPages = Math.max(
      1,
      Math.ceil(words / 500)
    );

    if (estimatedPages > maxPages) {
      tips.push(
        `Based on word count, your resume may exceed the recommended length. Actual Word document page count could not be verified.`
      );
    }
  }

  // 10. Calculate readability score

  const lost = issues.reduce(
    (sum, issue) => sum + issue.lost,
    0
  );

  return {
    id: "readability",
    label: "Readability",

    points: Math.max(0, MAX - lost),
    max: MAX,

    issues,
    passed,
    tips,
  };
}
