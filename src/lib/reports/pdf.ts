import "server-only";

import PDFDocument from "pdfkit";

import type {
  ResumeReportPresentation,
  ReportQualityModule,
} from "./types";

type ReportPdfInput = {
  publicReference: string;
  level: string | null;
  market: string | null;
  createdAt: string | Date;
  report: ResumeReportPresentation;
};

type Doc = PDFKit.PDFDocument;

const COLORS = {
  primary: "#7C3AED",
  primaryDark: "#5B21B6",
  primaryLight: "#F5F3FF",
  heading: "#18181B",
  text: "#3F3F46",
  muted: "#71717A",
  border: "#E4E4E7",
  surface: "#FAFAFA",
  green: "#15803D",
  amber: "#B45309",
  red: "#B91C1C",
  white: "#FFFFFF",
};

const MARGIN = 42;
const TOP = 82;
const BOTTOM = 58;

function cleanText(value: string): string {
  return value
    .replace(/\u0000/g, "")
    .replace(
      /[\u0001-\u0008\u000B\u000C\u000E-\u001F]/g,
      ""
    )
    .trim();
}

function humanize(value: string): string {
  return value
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (letter) =>
      letter.toUpperCase()
    );
}

function validNumber(
  value: number | null
): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value)
  );
}

function formatNumber(
  value: number | null
): string {
  if (!validNumber(value)) {
    return "Not assessed";
  }

  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 2,
  }).format(value);
}

function formatScore(
  value: number | null,
  maximum: number
): string {
  if (!validNumber(value)) {
    return "Not assessed";
  }

  return (
    formatNumber(value) +
    " / " +
    formatNumber(maximum)
  );
}

function formatCoverage(
  value: number | null
): string {
  return validNumber(value)
    ? formatNumber(value) + "%"
    : "Unavailable";
}

function formatDate(
  value: string | Date
): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unavailable";
  }

  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(date);
}

function levelLabel(
  value: string | null
): string {
  if (value === "fresher") return "Fresher";

  if (value === "experienced") {
    return "Experienced";
  }

  return "Not specified";
}

function marketLabel(
  value: string | null
): string {
  if (value === "IN") return "India";

  if (value === "AE") return "Dubai / UAE";

  return "Not specified";
}

function contentWidth(doc: Doc): number {
  return doc.page.width - MARGIN * 2;
}

function pageBottom(doc: Doc): number {
  return doc.page.height - BOTTOM;
}

function usableHeight(doc: Doc): number {
  return pageBottom(doc) - TOP;
}

function ensureSpace(
  doc: Doc,
  height: number
): void {
  const required = Math.min(
    height,
    usableHeight(doc)
  );

  if (doc.y + required > pageBottom(doc)) {
    doc.addPage();
  }
}

function measureText(
  doc: Doc,
  value: string,
  width: number,
  size = 9.5,
  bold = false
): number {
  doc
    .font(bold ? "Helvetica-Bold" : "Helvetica")
    .fontSize(size);

  return doc.heightOfString(
    cleanText(value),
    {
      width,
      lineGap: 2,
    }
  );
}

function drawHeader(doc: Doc): void {
  const width = contentWidth(doc);

  doc
    .font("Helvetica-Bold")
    .fontSize(15)
    .fillColor(COLORS.primary)
    .text(
      "POSTING GLOBAL",
      MARGIN,
      28,
      {
        width,
        lineBreak: false,
      }
    );

  doc
    .font("Helvetica")
    .fontSize(7.5)
    .fillColor(COLORS.muted)
    .text(
      "PROFESSIONAL RESUME INTELLIGENCE",
      MARGIN,
      47,
      {
        width,
        lineBreak: false,
      }
    );

  doc
    .moveTo(MARGIN, 64)
    .lineTo(
      doc.page.width - MARGIN,
      64
    )
    .lineWidth(1.2)
    .strokeColor(COLORS.primary)
    .stroke();

  doc.x = MARGIN;
  doc.y = TOP;
}

function drawFooters(doc: Doc): void {
  const range = doc.bufferedPageRange();

  for (
    let index = range.start;
    index < range.start + range.count;
    index++
  ) {
    doc.switchToPage(index);

    const y = doc.page.height - 34;
    const width = contentWidth(doc);

    const previousBottom =
      doc.page.margins.bottom;

    doc.page.margins.bottom = 0;

    doc
      .moveTo(MARGIN, y - 10)
      .lineTo(MARGIN + width, y - 10)
      .lineWidth(0.6)
      .strokeColor(COLORS.border)
      .stroke();

    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor(COLORS.muted)
      .text(
        "postingglobal.com",
        MARGIN,
        y,
        {
          width: width / 2,
          lineBreak: false,
        }
      );

    doc.text(
      `Page ${
        index - range.start + 1
      } of ${range.count}`,
      MARGIN + width / 2,
      y,
      {
        width: width / 2,
        align: "right",
        lineBreak: false,
      }
    );

    doc.page.margins.bottom =
      previousBottom;
  }
}

function paragraph(
  doc: Doc,
  value: string,
  color: string = COLORS.text
): void {
  const text = cleanText(value);

  if (!text) return;

  const height = measureText(
    doc,
    text,
    contentWidth(doc)
  );

  ensureSpace(
    doc,
    Math.min(height + 5, 48)
  );

  doc
    .font("Helvetica")
    .fontSize(9.5)
    .fillColor(color)
    .text(
      text,
      MARGIN,
      doc.y,
      {
        width: contentWidth(doc),
        lineGap: 2,
      }
    );

  doc.x = MARGIN;
  doc.y += 5;
}

function sectionHeading(
  doc: Doc,
  number: string,
  title: string,
  followingHeight = 55
): void {
  const titleHeight = measureText(
    doc,
    title,
    contentWidth(doc),
    15,
    true
  );

  ensureSpace(
    doc,
    titleHeight + 42 + followingHeight
  );

  doc.y += 8;

  doc
    .font("Helvetica-Bold")
    .fontSize(8)
    .fillColor(COLORS.primary)
    .text(
      `SECTION ${number}`,
      MARGIN,
      doc.y,
      {
        width: contentWidth(doc),
      }
    );

  doc.y += 3;

  doc
    .font("Helvetica-Bold")
    .fontSize(15)
    .fillColor(COLORS.heading)
    .text(
      cleanText(title),
      MARGIN,
      doc.y,
      {
        width: contentWidth(doc),
      }
    );

  doc.y += 6;

  const y = doc.y;

  doc
    .moveTo(MARGIN, y)
    .lineTo(
      MARGIN + contentWidth(doc),
      y
    )
    .lineWidth(0.6)
    .strokeColor(COLORS.border)
    .stroke();

  doc.x = MARGIN;
  doc.y = y + 9;
}

function subheading(
  doc: Doc,
  title: string,
  followingHeight = 22
): void {
  const height = measureText(
    doc,
    title,
    contentWidth(doc),
    11,
    true
  );

  ensureSpace(
    doc,
    height + followingHeight + 10
  );

  doc.y += 3;

  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor(COLORS.heading)
    .text(
      cleanText(title),
      MARGIN,
      doc.y,
      {
        width: contentWidth(doc),
      }
    );

  doc.y += 5;
}

function bullet(
  doc: Doc,
  value: string,
  color: string = COLORS.text
): void {
  const text = cleanText(value);

  if (!text) return;

  const width = contentWidth(doc) - 12;

  const height = measureText(
    doc,
    "- " + text,
    width,
    9
  );

  ensureSpace(
    doc,
    Math.min(height + 4, 42)
  );

  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(color)
    .text(
      "- " + text,
      MARGIN + 12,
      doc.y,
      {
        width,
        lineGap: 2,
      }
    );

  doc.x = MARGIN;
  doc.y += 4;
}

type FieldItem = {
  label: string;
  value: string;
};

function fieldGrid(
  doc: Doc,
  items: FieldItem[],
  columns = 2
): void {
  const gap = 16;

  const width =
    (
      contentWidth(doc) -
      gap * (columns - 1)
    ) / columns;

  for (
    let start = 0;
    start < items.length;
    start += columns
  ) {
    const row = items.slice(
      start,
      start + columns
    );

    const heights = row.map((item) => {
      const labelHeight = measureText(
        doc,
        item.label,
        width,
        8,
        true
      );

      const valueHeight = measureText(
        doc,
        item.value,
        width,
        9.5
      );

      return labelHeight + valueHeight + 5;
    });

    const rowHeight =
      Math.max(...heights) + 8;

    // Extremely long values use normal
    // flowing paragraphs instead of columns.

    if (rowHeight > usableHeight(doc)) {
      for (const item of row) {
        subheading(doc, item.label);
        paragraph(doc, item.value);
      }

      continue;
    }

    ensureSpace(doc, rowHeight);

    const y = doc.y;

    row.forEach((item, index) => {
      const x =
        MARGIN + index * (width + gap);

      doc
        .font("Helvetica-Bold")
        .fontSize(8)
        .fillColor(COLORS.muted)
        .text(
          cleanText(item.label),
          x,
          y,
          {
            width,
            lineGap: 2,
          }
        );

      const valueY = doc.y + 3;

      doc
        .font("Helvetica")
        .fontSize(9.5)
        .fillColor(COLORS.heading)
        .text(
          cleanText(item.value),
          x,
          valueY,
          {
            width,
            lineGap: 2,
          }
        );
    });

    doc.x = MARGIN;
    doc.y = y + rowHeight;
  }
}

function drawScoreRing(
  doc: Doc,
  centerX: number,
  centerY: number,
  radius: number,
  score: number | null,
  maximum: number
): void {
  doc.save();

  doc
    .circle(centerX, centerY, radius)
    .lineWidth(8)
    .strokeColor(COLORS.border)
    .stroke();

  if (
    validNumber(score) &&
    Number.isFinite(maximum) &&
    maximum > 0
  ) {
    const fraction = Math.max(
      0,
      Math.min(1, score / maximum)
    );

    if (fraction >= 1) {
      doc
        .circle(centerX, centerY, radius)
        .lineWidth(8)
        .strokeColor(COLORS.primary)
        .stroke();
    } else if (fraction > 0) {
      const segments = Math.max(
        2,
        Math.ceil(fraction * 120)
      );

      doc
        .lineWidth(8)
        .lineCap("round")
        .strokeColor(COLORS.primary);

      for (
        let index = 0;
        index <= segments;
        index++
      ) {
        const angle =
          -Math.PI / 2 +
          Math.PI *
            2 *
            fraction *
            (index / segments);

        const x =
          centerX + radius * Math.cos(angle);

        const y =
          centerY + radius * Math.sin(angle);

        if (index === 0) {
          doc.moveTo(x, y);
        } else {
          doc.lineTo(x, y);
        }
      }

      doc.stroke();
    }
  }

  doc.restore();

  const scoreText = validNumber(score)
    ? formatNumber(score)
    : "N/A";

  const fontSize =
    scoreText.length > 4 ? 18 : 26;

  doc
    .font("Helvetica-Bold")
    .fontSize(fontSize)
    .fillColor(COLORS.primaryDark)
    .text(
      scoreText,
      centerX - radius + 4,
      centerY - 19,
      {
        width: radius * 2 - 8,
        align: "center",
        lineBreak: false,
      }
    );

  doc
    .font("Helvetica")
    .fontSize(8)
    .fillColor(COLORS.muted)
    .text(
      validNumber(score)
        ? `OUT OF ${formatNumber(maximum)}`
        : "NOT ASSESSED",
      centerX - radius,
      centerY + 13,
      {
        width: radius * 2,
        align: "center",
        lineBreak: false,
      }
    );
}

function drawScoreCard(
  doc: Doc,
  report: ResumeReportPresentation
): void {
  const quality = report.quality;

  const height = 126;
  const width = contentWidth(doc);

  ensureSpace(doc, height + 10);

  const x = MARGIN;
  const y = doc.y;

  doc
    .roundedRect(
      x,
      y,
      width,
      height,
      9
    )
    .fill(COLORS.primaryLight);

  drawScoreRing(
    doc,
    x + 66,
    y + height / 2,
    43,
    quality.score,
    quality.maximumScore
  );

  const textX = x + 132;
  const textWidth = width - 148;

  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor(COLORS.primaryDark)
    .text(
      "RESUME QUALITY SCORE",
      textX,
      y + 13,
      {
        width: textWidth,
      }
    );

  const bandColor =
    quality.band === "good"
      ? COLORS.green
      : quality.band === "fair"
        ? COLORS.amber
        : quality.band === "poor"
          ? COLORS.red
          : COLORS.muted;

  doc
    .font("Helvetica-Bold")
    .fontSize(14)
    .fillColor(bandColor)
    .text(
      quality.band
        ? humanize(quality.band)
        : "Band unavailable",
      textX,
      y + 30,
      {
        width: textWidth,
      }
    );

  const lines = [
    `Assessment: ${humanize(
      quality.status
    )}`,

    `Coverage: ${formatCoverage(
      quality.coverage
    )}`,

    `Structure: ${humanize(
      quality.structureStatus
    )}`,

    `Eligible maximum: ${formatNumber(
      quality.eligibleMaximum
    )}`,
  ];

  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor(COLORS.text)
    .text(
      lines.join("\n"),
      textX,
      y + 50,
      {
        width: textWidth,
        lineGap: 3,
      }
    );

  doc.x = MARGIN;
  doc.y = y + height + 9;
}

function drawModuleTable(
  doc: Doc,
  modules: ReportQualityModule[]
): void {
  if (modules.length === 0) {
    paragraph(
      doc,
      "Module-level assessment is unavailable for this report."
    );

    return;
  }

  const width = contentWidth(doc);

  const columnWidths = [
    width * 0.34,
    width * 0.17,
    width * 0.15,
    width * 0.16,
    width * 0.18,
  ];

  const headings = [
    "Assessment module",
    "Score",
    "Coverage",
    "Assessed max.",
    "Unassessed max.",
  ];

  function drawRow(
    values: string[],
    header: boolean,
    alternate = false
  ): void {
    const size = header ? 8 : 8.5;

    const heights = values.map(
      (value, index) =>
        measureText(
          doc,
          value,
          columnWidths[index] - 12,
          size,
          header || index === 0
        )
    );

    const rowHeight =
      Math.max(...heights, 12) + 12;

    const y = doc.y;

    doc
      .rect(
        MARGIN,
        y,
        width,
        rowHeight
      )
      .fill(
        header
          ? COLORS.primaryDark
          : alternate
            ? COLORS.surface
            : COLORS.white
      );

    let x = MARGIN;

    values.forEach((value, index) => {
      doc
        .font(
          header || index === 0
            ? "Helvetica-Bold"
            : "Helvetica"
        )
        .fontSize(size)
        .fillColor(
          header
            ? COLORS.white
            : COLORS.text
        )
        .text(
          cleanText(value),
          x + 6,
          y + 6,
          {
            width: columnWidths[index] - 12,
            align:
              index === 0
                ? "left"
                : "center",
            lineGap: 2,
          }
        );

      x += columnWidths[index];
    });

    doc
      .moveTo(MARGIN, y + rowHeight)
      .lineTo(
        MARGIN + width,
        y + rowHeight
      )
      .lineWidth(0.5)
      .strokeColor(COLORS.border)
      .stroke();

    doc.x = MARGIN;
    doc.y = y + rowHeight;
  }

  ensureSpace(doc, 90);

  drawRow(headings, true);

  modules.forEach((module, index) => {
    const values = [
      module.label,

      formatScore(
        module.points,
        module.maximumPoints
      ),

      formatCoverage(module.coverage),

      formatNumber(module.assessedPoints),

      formatNumber(module.unassessedPoints),
    ];

    const rowHeight =
      Math.max(
        ...values.map((value, i) =>
          measureText(
            doc,
            value,
            columnWidths[i] - 12,
            8.5,
            i === 0
          )
        ),
        12
      ) + 12;

    if (rowHeight > usableHeight(doc) - 45) {
      subheading(doc, module.label);

      paragraph(
        doc,
        `Score: ${values[1]} | Coverage: ${values[2]}`
      );

      paragraph(
        doc,
        `Assessed maximum: ${values[3]} | Unassessed maximum: ${values[4]}`
      );

      return;
    }

    if (
      doc.y + rowHeight >
      pageBottom(doc)
    ) {
      doc.addPage();
      drawRow(headings, true);
    }

    drawRow(
      values,
      false,
      index % 2 === 0
    );
  });

  doc.y += 8;

  paragraph(
    doc,
    "Unassessed maximum points represent assessment criteria that could not be evaluated. They are not automatically treated as failed checks or lost points.",
    COLORS.muted
  );
}

function drawModule(
  doc: Doc,
  module: ReportQualityModule,
  index: number
): void {
  const title =
    `${index + 1}. ${module.label}`;

  const summary = [
    `Score: ${formatScore(
      module.points,
      module.maximumPoints
    )}`,

    `Status: ${humanize(module.status)}`,

    `Coverage: ${formatCoverage(
      module.coverage
    )}`,
  ].join(" | ");

  const assessment = [
    `Assessed maximum: ${formatNumber(
      module.assessedPoints
    )}`,

    `Unassessed maximum: ${formatNumber(
      module.unassessedPoints
    )}`,
  ].join(" | ");

  const titleHeight = measureText(
    doc,
    title,
    contentWidth(doc) - 20,
    11,
    true
  );

  const summaryHeight = measureText(
    doc,
    summary,
    contentWidth(doc) - 20,
    8.5
  );

  const assessmentHeight = measureText(
    doc,
    assessment,
    contentWidth(doc) - 20,
    8.5
  );

  const headerHeight =
    titleHeight +
    summaryHeight +
    assessmentHeight +
    24;

  if (
    headerHeight >
    usableHeight(doc) - 40
  ) {
    subheading(doc, title);
    paragraph(doc, summary);
    paragraph(doc, assessment);
  } else {
    ensureSpace(
      doc,
      headerHeight + 42
    );

    const y = doc.y;

    doc
      .roundedRect(
        MARGIN,
        y,
        contentWidth(doc),
        headerHeight,
        5
      )
      .fill(COLORS.primaryLight);

    doc
      .font("Helvetica-Bold")
      .fontSize(11)
      .fillColor(COLORS.primaryDark)
      .text(
        cleanText(title),
        MARGIN + 10,
        y + 7,
        {
          width: contentWidth(doc) - 20,
          lineGap: 2,
        }
      );

    doc.y += 4;

    doc
      .font("Helvetica")
      .fontSize(8.5)
      .fillColor(COLORS.text)
      .text(
        summary,
        MARGIN + 10,
        doc.y,
        {
          width: contentWidth(doc) - 20,
          lineGap: 2,
        }
      );

    doc.y += 3;

    doc.text(
      assessment,
      MARGIN + 10,
      doc.y,
      {
        width: contentWidth(doc) - 20,
        lineGap: 2,
      }
    );

    doc.x = MARGIN;
    doc.y = y + headerHeight + 6;
  }

  if (module.issues.length > 0) {
    subheading(
      doc,
      "Identified issues"
    );

    for (const issue of module.issues) {
      bullet(
        doc,
        issue.message +
          (
            issue.lost > 0
              ? ` (Points lost: ${
                  formatNumber(issue.lost)
                })`
              : ""
          ),
        COLORS.amber
      );
    }
  }

  if (module.passed.length > 0) {
    subheading(
      doc,
      "Passed checks"
    );

    for (const item of module.passed) {
      bullet(
        doc,
        item,
        COLORS.green
      );
    }
  }

  if (module.tips.length > 0) {
    subheading(
      doc,
      "Improvement tips"
    );

    for (const item of module.tips) {
      bullet(doc, item);
    }
  }

  doc.y += 7;
}

function drawRecommendations(
  doc: Doc,
  report: ResumeReportPresentation
): void {
  const recommendations = [
    ...report.recommendations,
  ];

  const priorityOrder = {
    high: 0,
    medium: 1,
    low: 2,
  };

  recommendations.sort(
    (a, b) =>
      priorityOrder[a.priority] -
      priorityOrder[b.priority]
  );

  paragraph(
    doc,
    `${recommendations.length} personalized recommendations based on your resume assessment.`
  );

  if (recommendations.length === 0) {
    paragraph(
      doc,
      "No additional recommendations are available for this assessment."
    );

    return;
  }

  recommendations.forEach(
    (item, index) => {
      const title =
        `${index + 1}. ${item.title}`;

      const priority =
        `${humanize(item.priority)} priority | ${humanize(item.category)}`;

      const color =
        item.priority === "high"
          ? COLORS.red
          : item.priority === "medium"
            ? COLORS.amber
            : COLORS.muted;

      const width = contentWidth(doc);

      const titleHeight = measureText(
        doc,
        title,
        width,
        10.5,
        true
      );

      const priorityHeight = measureText(
        doc,
        priority,
        width,
        8,
        true
      );

      const messageHeight = measureText(
        doc,
        item.message,
        width,
        9.5
      );

      const totalHeight =
        titleHeight +
        priorityHeight +
        messageHeight +
        23;

      // Keep normal recommendations together.
      // Allow very long recommendations to
      // continue naturally across pages.

      ensureSpace(
        doc,
        totalHeight <= usableHeight(doc)
          ? totalHeight
          : titleHeight +
            priorityHeight +
            45
      );

      doc
        .font("Helvetica-Bold")
        .fontSize(10.5)
        .fillColor(COLORS.heading)
        .text(
          cleanText(title),
          MARGIN,
          doc.y,
          {
            width,
            lineGap: 2,
          }
        );

      doc.y += 3;

      doc
        .font("Helvetica-Bold")
        .fontSize(8)
        .fillColor(color)
        .text(
          priority,
          MARGIN,
          doc.y,
          {
            width,
            lineGap: 2,
          }
        );

      doc.y += 4;

      paragraph(
        doc,
        item.message
      );

      doc.y += 2;

      if (doc.y + 7 < pageBottom(doc)) {
        const y = doc.y;

        doc
          .moveTo(MARGIN, y)
          .lineTo(MARGIN + width, y)
          .lineWidth(0.5)
          .strokeColor(COLORS.border)
          .stroke();

        doc.y = y + 7;
      }

      doc.x = MARGIN;
    }
  );
}

function drawServiceSection(
  doc: Doc
): void {
  sectionHeading(
    doc,
    "07",
    "Professional resume support",
    95
  );

  paragraph(
    doc,
    "Need help implementing these recommendations? Posting Global offers professional resume writing and optimization services."
  );

  paragraph(
    doc,
    "Our services include resume restructuring, ATS-friendly formatting and professional content improvement."
  );

  ensureSpace(doc, 38);

  const x = MARGIN;
  const y = doc.y;
  const width = 230;
  const height = 30;

  doc
    .roundedRect(
      x,
      y,
      width,
      height,
      5
    )
    .fill(COLORS.primary);

  doc
    .font("Helvetica-Bold")
    .fontSize(10)
    .fillColor(COLORS.white)
    .text(
      "Explore our resume services",
      x + 8,
      y + 9,
      {
        width: width - 16,
        align: "center",
        lineBreak: false,
      }
    );

  doc.link(
    x,
    y,
    width,
    height,
    "https://postingglobal.com/pricing"
  );

  doc.x = MARGIN;
  doc.y = y + height + 9;

  paragraph(
    doc,
    "Website: postingglobal.com",
    COLORS.muted
  );

  paragraph(
    doc,
    "Thank you for choosing Posting Global."
  );
}

function renderReport(
  doc: Doc,
  input: ReportPdfInput
): void {
  const report = input.report;

  // Report introduction.

  doc
    .font("Helvetica-Bold")
    .fontSize(23)
    .fillColor(COLORS.heading)
    .text(
      "Resume Assessment Report",
      MARGIN,
      doc.y,
      {
        width: contentWidth(doc),
      }
    );

  doc.y += 5;

  paragraph(
    doc,
    "A personalized assessment of your resume quality, structure and professional presentation."
  );

  fieldGrid(
    doc,
    [
      {
        label: "Report ID",
        value: input.publicReference,
      },
    ],
    1
  );

  fieldGrid(
    doc,
    [
      {
        label: "Analysis date",
        value: formatDate(input.createdAt),
      },

      {
        label: "Career profile",
        value: levelLabel(input.level),
      },

      {
        label: "Target job market",
        value: marketLabel(input.market),
      },
    ],
    3
  );

  // Section 01: Overview.

  sectionHeading(
    doc,
    "01",
    "Assessment overview",
    140
  );

  drawScoreCard(doc, report);

  paragraph(
    doc,
    report.quality.description
  );

  // Section 02: Scoring breakdown.

  sectionHeading(
    doc,
    "02",
    "Scoring breakdown",
    85
  );

  drawModuleTable(
    doc,
    report.modules
  );

  if (report.modules.length > 0) {
    subheading(
      doc,
      "Detailed assessment findings",
      100
    );

    report.modules.forEach(
      (module, index) => {
        drawModule(
          doc,
          module,
          index
        );
      }
    );
  }

  // Section 03: Occupational analysis.

  sectionHeading(
    doc,
    "03",
    "Occupational analysis",
    65
  );

  fieldGrid(
    doc,
    [
      {
        label: "Occupation status",
        value: humanize(
          report.occupation.status
        ),
      },

      {
        label: "Identified occupation",
        value:
          report.occupation.title ??
          "Not identified",
      },

      {
        label: "Occupational relevance score",
        value: formatNumber(
          report.occupation.relevanceScore
        ),
      },
    ],
    3
  );

  paragraph(
    doc,
    report.occupation.description
  );

  // Section 04: Integrity assessment.

  sectionHeading(
    doc,
    "04",
    "Resume integrity assessment",
    65
  );

  fieldGrid(
    doc,
    [
      {
        label: "Assessment status",
        value: humanize(
          report.integrity.status
        ),
      },

      {
        label: "Finding count",
        value: formatNumber(
          report.integrity.findingCount
        ),
      },
    ]
  );

  paragraph(
    doc,
    report.integrity.description
  );

  for (
    const finding of
    report.integrity.findings
  ) {
    subheading(
      doc,
      humanize(finding.category),
      48
    );

    const color =
      finding.severity === "significant"
        ? COLORS.red
        : finding.severity === "warning"
          ? COLORS.amber
          : COLORS.muted;

    paragraph(
      doc,
      `Severity: ${humanize(
        finding.severity
      )} | Evidence: ${humanize(
        finding.evidenceStatus
      )}`,
      color
    );

    paragraph(
      doc,
      finding.message
    );

    paragraph(
      doc,
      "Recommendation: " +
        finding.recommendation
    );
  }

  if (
    report.integrity.warnings.length > 0
  ) {
    subheading(
      doc,
      "Assessment warnings"
    );

    for (
      const warning of
      report.integrity.warnings
    ) {
      bullet(
        doc,
        warning,
        COLORS.amber
      );
    }
  }

  // Section 05: Recommendations.

  sectionHeading(
    doc,
    "05",
    "Personalized recommendations",
    90
  );

  drawRecommendations(
    doc,
    report
  );

  // Section 06: Limitations.

  sectionHeading(
    doc,
    "06",
    "Assessment limitations",
    55
  );

  for (
    const limitation of
    report.limitations
  ) {
    bullet(
      doc,
      limitation
    );
  }

  paragraph(
    doc,
    "This assessment does not guarantee employment, interview selection or acceptance by a recruitment system.",
    COLORS.muted
  );

  paragraph(
    doc,
    `Report presentation version: ${report.version}`,
    COLORS.muted
  );

  // Section 07: Professional services.

  drawServiceSection(doc);
}

export async function generateReportPdf(
  input: ReportPdfInput
): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",

    margins: {
      top: TOP,
      bottom: BOTTOM,
      left: MARGIN,
      right: MARGIN,
    },

    autoFirstPage: false,

    bufferPages: true,

    compress: true,

    info: {
      Title:
        "Posting Global Resume Assessment Report",

      Author:
        "Posting Global",

      Subject:
        "Professional resume quality assessment",

      Creator:
        "Posting Global Report Engine",
    },
  });

  return new Promise<Buffer>(
    (resolve, reject) => {
      const chunks: Buffer[] = [];

      doc.on(
        "data",
        (chunk: Buffer) => {
          chunks.push(
            Buffer.from(chunk)
          );
        }
      );

      doc.once(
        "error",
        reject
      );

      doc.once("end", () => {
        resolve(
          Buffer.concat(chunks)
        );
      });

      doc.on("pageAdded", () => {
        drawHeader(doc);
      });

      try {
        doc.addPage();

        renderReport(
          doc,
          input
        );

        drawFooters(doc);

        doc.end();
      } catch (error) {
        doc.destroy();

        reject(error);
      }
    }
  );
}