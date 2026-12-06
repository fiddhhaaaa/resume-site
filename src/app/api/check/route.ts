import { NextResponse } from "next/server";
import type postgres from "postgres";

import { db } from "@/lib/db";

import {
  extractResumeText,
  ParserError,
} from "@/lib/parsers";

import {
  PARSER_LIMITS,
} from "@/lib/parsers/validation";

import {
  runScoring,
} from "@/lib/scoring";

import {
  randomToken,
} from "@/lib/tokens";

import {
  allow,
} from "@/lib/rate-limit";

import {
  RETENTION,
} from "@/config/retention";

const MAX_BYTES =
  PARSER_LIMITS.maxFileBytes;

// --------------------------------------------------
// PARSER ERROR RESPONSES
// --------------------------------------------------

function parserErrorResponse(
  error: ParserError
) {
  let status = 422;
  let message: string;

  switch (error.code) {
    case "EMPTY_FILE":
      status = 400;
      message =
        "The uploaded file is empty.";
      break;

    case "FILE_TOO_LARGE":
      status = 413;
      message =
        "File is too large (4 MB max).";
      break;

    case "UNSUPPORTED_FILE":
      status = 400;
      message =
        "Please upload a valid PDF or DOCX file.";
      break;

    case "FILE_TYPE_MISMATCH":
      status = 400;
      message =
        "The file extension does not match the actual document type. Please export the document again.";
      break;

    case "INVALID_PDF":
      message =
        "This PDF appears to be invalid or corrupted. Please export it again and retry.";
      break;

    case "INVALID_DOCX":
      message =
        "This Word document appears to be invalid or corrupted. Please save it again as a DOCX file.";
      break;

    case "ENCRYPTED_FILE":
      message =
        "Password-protected or encrypted documents are not supported. Please remove the protection and upload again.";
      break;

    case "DOCUMENT_TOO_COMPLEX":
      message =
        "This document is too complex to process safely. Please simplify the formatting or export it again.";
      break;

    case "TOO_MANY_PAGES":
      message =
        `The document exceeds the supported limit of ${PARSER_LIMITS.maxPdfPages} PDF pages.`;
      break;

    case "UNREADABLE_DOCUMENT":
      message =
        "We could not extract sufficient readable text. Please upload a text-based PDF.";
      break;

    case "UNRELIABLE_EXTRACTION":
      message =
        "The document could not be analyzed reliably. Please try exporting it as a text-based, single-column PDF.";
      break;

    default:
      message =
        "We could not process this document. Please export it again and retry.";
  }

  return NextResponse.json(
    {
      error: message,
      code: error.code,
    },
    {
      status,

      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

// --------------------------------------------------
// PREVIEW MESSAGE FORMATTING
// --------------------------------------------------

function shortMessage(
  message: string
): string {
  const cleaned = message
    .trim()
    .replace(/\s+/g, " ");

  if (!cleaned) return "";

  const segmenter =
    new Intl.Segmenter("en", {
      granularity: "sentence",
    });

  return (
    Array.from(
      segmenter.segment(cleaned)
    )[0]?.segment.trim() ??
    cleaned
  );
}

// --------------------------------------------------
// RESUME CHECK API
// --------------------------------------------------

export async function POST(
  req: Request
) {
  // RATE LIMITING

  if (
    !(await allow(
      req,
      "check",
      20,
      3600
    ))
  ) {
    return NextResponse.json(
      {
        error:
          "You have checked a lot of resumes. Please try again in an hour.",
      },
      { status: 429 }
    );
  }

  let form: FormData;

  try {
    form = await req.formData();
  } catch {
    return NextResponse.json(
      {
        error:
          "Invalid upload request.",

        code:
          "INVALID_FORM_DATA",
      },
      {
        status: 400,

        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const file =
    form.get("file");

  const level =
    form.get("level");

  const applyingTo =
    form.get("applyingTo");

  // FILE VALIDATION

  if (!(file instanceof File)) {
    return NextResponse.json(
      {
        error:
          "No file uploaded.",
      },
      { status: 400 }
    );
  }

  if (file.size === 0) {
    return NextResponse.json(
      {
        error:
          "The uploaded file is empty.",
      },
      { status: 400 }
    );
  }

  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      {
        error:
          "File is too large (4 MB max).",
      },
      { status: 413 }
    );
  }

  if (
    !/\.(pdf|docx)$/i.test(
      file.name
    )
  ) {
    return NextResponse.json(
      {
        error:
          "Please upload a PDF or DOCX file.",
      },
      { status: 400 }
    );
  }

  // CAREER PROFILE VALIDATION

  if (
    level !== "fresher" &&
    level !== "experienced"
  ) {
    return NextResponse.json(
      {
        error:
          "Choose your career level.",
      },
      { status: 400 }
    );
  }

  if (
    applyingTo !== "IN" &&
    applyingTo !== "AE"
  ) {
    return NextResponse.json(
      {
        error:
          "Choose a country.",
      },
      { status: 400 }
    );
  }

  // Target role detection will be
  // introduced in a later phase.

  const roleId = null;

  const rawAd =
    form.get("jobAd");

  const jobAd =
    typeof rawAd === "string"
      ? rawAd.slice(0, 8000)
      : "";

  try {
    const buffer = Buffer.from(
      await file.arrayBuffer()
    );

    const parsed =
      await extractResumeText(
        buffer,
        file.name
      );

    if (
      parsed.reliability.status ===
      "unreadable"
    ) {
      throw new ParserError(
        "UNREADABLE_DOCUMENT",
        "Insufficient readable text."
      );
    }

    // GENERATE COMPLETE QUALITY REPORT

    const result = runScoring({
      parsed,
      level,
      applyingTo,
      role: roleId,
      jobAd,
    });

    // SAVE COMPLETE REPORT

    let claimId: string;

    try {
      const sql = db();
      const id = randomToken();

      await sql`
        insert into reports (
          claim_id,
          token,
          result,
          meta,
          expires_at
        )
        values (
          ${id},
          ${randomToken()},
          ${sql.json(
            result as unknown as postgres.JSONValue
          )},
          ${sql.json({
            applyingTo,
            level,
            role: roleId,
          })},
          now() + ${RETENTION.unclaimedReportDays} * interval '1 day'
        )`;

      claimId = id;
    } catch {
      // Do not log database error details
      // that could include customer data.

      console.error(
        "Unable to save resume report."
      );

      return NextResponse.json(
        {
          error:
            "Unable to prepare your report. Please try again.",
        },
        { status: 503 }
      );
    }

    // CREATE LIMITED PUBLIC PREVIEW

    const priorityIssues =
      result.topIssues;

    const improvementTips =
      result.modules.flatMap(
        (module) =>
          module.tips.map(
            (tip) => ({
              module: module.label,
              message: tip,
              lost: 0,
            })
          )
      );

    const allRecommendations = [
      ...priorityIssues,
      ...improvementTips,
    ];

    const seen = new Set<string>();

    const recommendations =
      allRecommendations
        .map((item) => ({
          ...item,

          message:
            shortMessage(
              item.message
            ),
        }))
        .filter((item) => {
          const key = item.message
            .trim()
            .toLowerCase()
            .replace(/\s+/g, " ");

          if (
            !key ||
            seen.has(key)
          ) {
            return false;
          }

          seen.add(key);

          return true;
        });

    const visibleIssues =
      recommendations.slice(0, 2);

    const lockedIssueCount =
      Math.min(
        2,
        Math.max(
          0,
          recommendations.length - 2
        )
      );

    // Public score metadata must explain
    // provisional scoring and mandatory caps.

    const publicNotes: string[] = [];

    if (
      result.qualityPreview?.status ===
      "provisional"
    ) {
      publicNotes.push(
        `Provisional resume quality score based on ${result.qualityPreview.coverage}% assessment coverage.`
      );
    }

    if (
      result.qualityPreview
        ?.structureStatus === "fail"
    ) {
      publicNotes.push(
        `Mandatory structure requirements were not satisfied. Maximum eligible score: ${result.qualityPreview.maximumScore}.`
      );
    }

    publicNotes.push(
      "This is the Posting Global Resume Quality Score, not a universal ATS score."
    );

    // Only safe summary fields are exposed.
    // Full relevance recommendations remain
    // stored in the server-side report.

    const relevancePreview =
      result.relevance
        ? {
            status:
              result.relevance.status,

            mode:
              result.relevance.mode,

            score:
              result.relevance.score,

            version:
              result.relevance.version,

            notes:
              result.relevance.notes,
          }
        : undefined;

    const previewResult = {
      total: result.total,
      band: result.band,

      topIssues: visibleIssues,

      modules: [],

      caps: result.caps,

      notes: publicNotes,

      rawTotal: result.total,

      qualityPreview:
        result.qualityPreview,

      relevance:
        relevancePreview,
    };

    return NextResponse.json(
      {
        kind: parsed.kind,

        pages: parsed.pages,

        hasReadableText: true,

        parserVersion:
          parsed.parserVersion,

        parsing: {
          status:
            parsed.reliability.status,

          physicalLinesVerified:
            parsed.reliability
              .physicalLinesVerified,

          readingOrderReliable:
            parsed.reliability
              .readingOrderReliable,
        },

        result: previewResult,

        lockedIssueCount,

        claimId,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    if (
      error instanceof ParserError
    ) {
      return parserErrorResponse(
        error
      );
    }

    console.error(
      "Resume check failed unexpectedly."
    );

    return NextResponse.json(
      {
        error:
          "Something went wrong while processing your resume. Please try again.",

        code:
          "INTERNAL_ERROR",
      },
      {
        status: 500,

        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }
}