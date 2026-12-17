import { NextResponse } from "next/server";

import {
  extractResumeText,
  ParserError,
} from "@/lib/parsers";

import {
  PARSER_LIMITS,
} from "@/lib/parsers/validation";

import {
  scoreAndSaveOccupationalReport,
} from "@/lib/cache/occupational-service";

import {
  createReportPresentation,
  createReportPreview,
  normalizeRecommendation,
} from "@/lib/reports";

import { allow } from "@/lib/rate-limit";

const MAX_BYTES = PARSER_LIMITS.maxFileBytes;

const PDF_REQUIRED_MESSAGE =
  "The free ATS checker supports text-based PDF files only. If your resume is a Word document, save it as a PDF before uploading.";

function parserErrorResponse(error: ParserError) {
  let status = 422;
  let message: string;

  switch (error.code) {
    case "EMPTY_FILE":
      status = 400;
      message = "The uploaded file is empty.";
      break;

    case "FILE_TOO_LARGE":
      status = 413;
      message = "File is too large (4 MB max).";
      break;

    case "UNSUPPORTED_FILE":
      status = 400;
      message = PDF_REQUIRED_MESSAGE;
      break;

    case "FILE_TYPE_MISMATCH":
      status = 400;
      message =
        "The file extension does not match the actual document type. Please export your resume as a valid PDF.";
      break;

    case "INVALID_PDF":
      message =
        "This PDF appears to be invalid or corrupted. Please export it again and retry.";
      break;

    case "INVALID_DOCX":
      message = PDF_REQUIRED_MESSAGE;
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
        "The document exceeds the supported limit of " +
        PARSER_LIMITS.maxPdfPages +
        " pages.";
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

function shortMessage(message: string): string {
  const cleaned = message
    .trim()
    .replace(/\s+/g, " ");

  const segmenter = new Intl.Segmenter(
    "en",
    {
      granularity: "sentence",
    }
  );

  const first = Array.from(
    segmenter.segment(cleaned)
  )[0];

  return first?.segment.trim() || cleaned;
}

export async function POST(req: Request) {
  if (!(await allow(req, "check", 20, 3600, { failClosed: true }))) {
    return NextResponse.json(
      {
        error:
          "You have checked a lot of resumes. Please try again in an hour.",
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  let form: FormData;

  try {
    form = await req.formData();
  } catch {
    return NextResponse.json(
      {
        error: "Invalid upload request.",
        code: "INVALID_FORM_DATA",
      },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const file = form.get("file");
  const level = form.get("level");
  const applyingTo = form.get("applyingTo");

  if (!(file instanceof File)) {
    return NextResponse.json(
      {
        error: "No file uploaded.",
      },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  if (file.size === 0) {
    return NextResponse.json(
      {
        error: "The uploaded file is empty.",
      },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      {
        error: "File is too large (4 MB max).",
      },
      {
        status: 413,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  if (!/\.pdf$/i.test(file.name)) {
    return NextResponse.json(
      {
        error: PDF_REQUIRED_MESSAGE,
        code: "UNSUPPORTED_FILE",
      },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  if (
    level !== "fresher" &&
    level !== "experienced"
  ) {
    return NextResponse.json(
      {
        error: "Choose your career level.",
      },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  if (
    applyingTo !== "IN" &&
    applyingTo !== "AE"
  ) {
    return NextResponse.json(
      {
        error: "Choose a country.",
      },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  try {
    const buffer = Buffer.from(
      await file.arrayBuffer()
    );

    const parsed = await extractResumeText(
      buffer,
      file.name
    );

    if (parsed.kind !== "pdf") {
      throw new ParserError(
        "FILE_TYPE_MISMATCH",
        PDF_REQUIRED_MESSAGE
      );
    }

    if (
      parsed.reliability.status === "unreadable"
    ) {
      throw new ParserError(
        "UNREADABLE_DOCUMENT",
        "Insufficient readable text."
      );
    }

    let saved: Awaited<
      ReturnType<
        typeof scoreAndSaveOccupationalReport
      >
    >;

    try {
      saved =
        await scoreAndSaveOccupationalReport({
          parsed,
          level,
          applyingTo,
          role: null,
          jobAd: "",
        });
    } catch (error) {
      if (error instanceof ParserError) {
        throw error;
      }

      console.error(
        "Unable to save resume report."
      );

      return NextResponse.json(
        {
          error:
            "Unable to prepare your report. Please try again.",
        },
        {
          status: 503,
          headers: {
            "Cache-Control": "no-store",
          },
        }
      );
    }

    const { result, claimId } = saved;

    // Build the shared report presentation
    // on the server.

    const presentation =
      createReportPresentation(result);

    const preview =
      createReportPreview(presentation);

    // Only expose the authorized recommendations.

    const visibleRecommendations =
      preview.visibleRecommendations.map(
        (item) => ({
          ...item,
          message: shortMessage(item.message),
        })
      );

    const dashboard = {
      ...preview,
      visibleRecommendations,
    };

    // Preserve compatibility with UploadBox
    // and existing CheckResult consumers.

    const visibleIssues =
      visibleRecommendations.map((item) => {
        const originalIssue =
          item.category === "quality"
            ? result.topIssues.find(
                (issue) =>
                  normalizeRecommendation(
                    shortMessage(issue.message)
                  ) ===
                  normalizeRecommendation(
                    item.message
                  )
              )
            : undefined;

        return {
          module: item.title,
          message: item.message,
          lost: originalIssue?.lost ?? 0,
        };
      });

    const occupationalPreview = {
      version: result.occupational.version,
      status: result.occupational.status,

      relevanceStatus:
        result.occupational.relevance?.status ??
        "unavailable",

      recommendationStatus:
        result.occupational.recommendations
          ?.status ?? "unavailable",
    };

    const relevancePreview =
      result.relevance
        ? {
            status: result.relevance.status,
            mode: result.relevance.mode,
            score: result.relevance.score,
            version: result.relevance.version,
            notes: result.relevance.notes,
          }
        : undefined;

    // Explicit allowlist.
    // Never spread the complete stored report
    // into the public API response.

    const previewResult = {
      total: result.total,
      band: result.band,

      topIssues: visibleIssues,

      modules: [],

      caps: result.caps,

      notes: preview.limitations,

      rawTotal: result.total,

      qualityPreview: result.qualityPreview,

      relevance: relevancePreview,

      occupational: occupationalPreview,

      dashboard,
    };

    return NextResponse.json(
      {
        kind: parsed.kind,
        pages: parsed.pages,
        hasReadableText: true,
        parserVersion: parsed.parserVersion,

        parsing: {
          status: parsed.reliability.status,

          physicalLinesVerified:
            parsed.reliability
              .physicalLinesVerified,

          readingOrderReliable:
            parsed.reliability
              .readingOrderReliable,
        },

        result: previewResult,

        lockedIssueCount:
          preview.lockedRecommendationCount,

        claimId,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    if (error instanceof ParserError) {
      return parserErrorResponse(error);
    }

    console.error(
      "Resume check failed unexpectedly."
    );

    return NextResponse.json(
      {
        error:
          "Something went wrong while processing your resume. Please try again.",

        code: "INTERNAL_ERROR",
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