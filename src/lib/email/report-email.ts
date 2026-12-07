import { site } from "@/config/site";
import { esc } from "@/lib/email/html";

import {
  createReportPresentation,
} from "@/lib/reports";

import type {
  ReportSource,
} from "@/lib/reports";

const LABEL = {
  good: "Strong",
  fair: "Needs work",
  poor: "Needs a lot of work",
  unavailable: "Unavailable",
} as const;

const COLOR = {
  good: "#16a34a",
  fair: "#d97706",
  poor: "#dc2626",
  unavailable: "#6b7280",
} as const;

export function buildReportEmail({
  result,
  reportUrl,
  siteUrl,
}: {
  result: ReportSource;
  reportUrl: string;
  siteUrl: string;
}) {
  const report =
    createReportPresentation(result);

  const quality = report.quality;

  const band =
    quality.band ?? "unavailable";

  const score =
    quality.score === null
      ? "Unavailable"
      : String(quality.score);

  const scoreDisplay =
    quality.score === null
      ? "Unavailable"
      : score + "/100";

  const top =
    report.recommendations.slice(0, 3);

  const subject =
    quality.score === null
      ? "Your resume report is ready"
      : "Your resume score: " +
        scoreDisplay;

  const limitation =
    "This is the Posting Global Resume Quality Score, not a universal ATS score. Actual employer systems may vary.";

  const caps = result.caps ?? [];

  const pricingUrl =
    siteUrl.replace(/\/+$/, "") +
    "/#pricing";

  const recommendationText =
    top.length > 0
      ? [
          "Fix these first:",
          ...top.map(
            (item, index) =>
              String(index + 1) +
              ". " +
              item.title +
              ": " +
              item.message
          ),
        ]
      : [
          "No additional priority recommendations were identified within the available assessment.",
        ];

  const text = [
    "Your resume report is ready",
    "",

    "Your resume quality score: " +
      scoreDisplay +
      " (" +
      LABEL[band] +
      ")",

    ...(caps.length > 0
      ? [
          "",
          "Important structure improvements:",
          ...caps.map(
            (cap) => "- " + cap.reason
          ),
        ]
      : []),

    "",

    ...recommendationText,

    "",

    "Your full report: " + reportUrl,

    "",

    limitation,

    "",

    "Want a professional to rewrite it? " +
      pricingUrl,

    "",

    "Questions? " + site.supportEmail,
  ].join("\n");

  const capsHtml =
    caps.length > 0
      ? [
          '<div style="margin:16px 0;padding:12px 16px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:14px;color:#78350f">',

          "<strong>Important structure improvements:</strong>",

          '<ul style="margin:8px 0 0;padding-left:20px">',

          ...caps.map(
            (cap) =>
              "<li>" +
              esc(cap.reason) +
              "</li>"
          ),

          "</ul>",
          "</div>",
        ].join("")
      : "";

  const issuesHtml =
    top.length > 0
      ? [
          '<h2 style="font-size:16px;margin:24px 0 8px">Fix these first</h2>',

          '<ul style="padding-left:0;list-style:none;font-size:14px;line-height:1.5;margin:0">',

          ...top.map(
            (item, index) =>
              '<li style="margin-bottom:10px">' +
              "<strong>" +
              String(index + 1) +
              ". " +
              esc(item.title) +
              ":</strong> " +
              esc(item.message) +
              "</li>"
          ),

          "</ul>",
        ].join("")
      : [
          '<p style="font-size:14px;line-height:1.5;color:#6b7280;margin:24px 0 8px">',

          "No additional priority recommendations were identified within the available assessment.",

          "</p>",
        ].join("");

  const html = [
    "<!doctype html>",

    '<html lang="en">',

    '<body style="margin:0;padding:24px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827">',

    '<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px">',

    '<p style="margin:0;font-size:14px;color:#6b7280">' +
      esc(site.name) +
      "</p>",

    '<h1 style="margin:8px 0 0;font-size:22px">Your resume report is ready</h1>',

    '<div style="margin:24px 0;text-align:center">',

    '<div style="font-size:12px;font-weight:bold;color:#6b7280;letter-spacing:1px;margin-bottom:12px">RESUME QUALITY SCORE</div>',

    '<div style="font-size:' +
      (quality.score === null
        ? "28"
        : "56") +
      "px;font-weight:bold;color:" +
      COLOR[band] +
      ';line-height:1">' +
      esc(score) +
      "</div>",

    '<div style="font-size:14px;color:#6b7280;margin-top:8px">' +
      (
        quality.score === null
          ? "Assessment unavailable"
          : "out of 100 &middot; " +
            LABEL[band]
      ) +
      "</div>",

    "</div>",

    capsHtml,

    issuesHtml,

    '<p style="margin:28px 0;text-align:center">',

    '<a href="' +
      esc(reportUrl) +
      '" style="background:#4f46e5;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:bold;display:inline-block">View my full report</a>',

    "</p>",

    '<p style="font-size:14px;color:#374151;line-height:1.5">',

    "Want a professional to fix everything for you? ",

    '<a href="' +
      esc(pricingUrl) +
      '" style="color:#4f46e5">See our resume rewrite</a>.',

    "</p>",

    '<p style="font-size:11px;line-height:1.5;color:#9ca3af;margin:20px 0 0">' +
      esc(limitation) +
      "</p>",

    '<hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0" />',

    '<p style="font-size:12px;color:#9ca3af;margin:0;line-height:1.5">',

    "You are receiving this one-time email because you requested your resume report on " +
      esc(site.name) +
      ". Questions? " +
      esc(site.supportEmail),

    "</p>",

    "</div>",
    "</body>",
    "</html>",
  ].join("\n");

  return {
    subject,
    html,
    text,
  };
}