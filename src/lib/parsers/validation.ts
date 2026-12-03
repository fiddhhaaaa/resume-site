
import JSZip from "jszip";
import type { ResumeFileKind } from "./types";

export const PARSER_LIMITS = {
  maxFileBytes: 4 * 1024 * 1024,
  maxPdfPages: 20,
  maxZipEntries: 1000,
  maxDocumentXmlBytes: 5 * 1024 * 1024,
  maxExtractedCharacters: 200_000,
} as const;

export type ParserErrorCode =
  | "EMPTY_FILE"
  | "FILE_TOO_LARGE"
  | "UNSUPPORTED_FILE"
  | "INVALID_PDF"
  | "INVALID_DOCX"
  | "ENCRYPTED_FILE"
  | "FILE_TYPE_MISMATCH"
  | "DOCUMENT_TOO_COMPLEX"
  | "TOO_MANY_PAGES"
  | "UNREADABLE_DOCUMENT"
  | "UNRELIABLE_EXTRACTION";

export class ParserError extends Error {
  readonly code: ParserErrorCode;

  constructor(
    code: ParserErrorCode,
    message: string
  ) {
    super(message);

    this.name = "ParserError";
    this.code = code;
  }
}

// Validate the actual file contents,
// not only the uploaded filename.

export function validateFileBuffer(
  buffer: Buffer
): ResumeFileKind {
  if (buffer.length === 0) {
    throw new ParserError(
      "EMPTY_FILE",
      "The uploaded file is empty."
    );
  }

  if (
    buffer.length > PARSER_LIMITS.maxFileBytes
  ) {
    throw new ParserError(
      "FILE_TOO_LARGE",
      "File is too large. Maximum file size is 4 MB."
    );
  }

  // PDF signature: %PDF-

  const isPdf =
    buffer.subarray(0, 5).toString("ascii") ===
    "%PDF-";

  if (isPdf) {
    return "pdf";
  }

  // ZIP local file header signature

  const isZip =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04;

  if (isZip) {
    return "docx";
  }

  // OLE compound document signature.
  // Older Word files and some encrypted
  // Office documents use this container.

  const oleSignature = Buffer.from([
    0xd0, 0xcf, 0x11, 0xe0,
    0xa1, 0xb1, 0x1a, 0xe1,
  ]);

  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(oleSignature)
  ) {
    throw new ParserError(
      "UNSUPPORTED_FILE",
      "This may be an older Word document or a password-protected Office file. Save it as an unprotected DOCX or PDF and try again."
    );
  }

  throw new ParserError(
    "UNSUPPORTED_FILE",
    "Please upload a valid PDF or DOCX document."
  );
}

// Check whether the filename extension
// matches the detected file contents.

export function validateFileExtension(
  fileName: string,
  kind: ResumeFileKind
): void {
  const expectedExtension = `.${kind}`;

  if (
    !fileName
      .toLowerCase()
      .endsWith(expectedExtension)
  ) {
    throw new ParserError(
      "FILE_TYPE_MISMATCH",
      "The file extension does not match the actual document format."
    );
  }
}

// Validate the internal DOCX package.

export async function validateDocxPackage(
  buffer: Buffer
): Promise<JSZip> {
  let zip: JSZip;

  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new ParserError(
      "INVALID_DOCX",
      "The DOCX file is corrupted, encrypted or invalid."
    );
  }

  const entries = Object.keys(zip.files);

  if (
    entries.length > PARSER_LIMITS.maxZipEntries
  ) {
    throw new ParserError(
      "DOCUMENT_TOO_COMPLEX",
      "The document contains too many internal files."
    );
  }

  const requiredFiles = [
    "[Content_Types].xml",
    "_rels/.rels",
    "word/document.xml",
  ];

  for (const path of requiredFiles) {
    if (!zip.file(path)) {
      throw new ParserError(
        "INVALID_DOCX",
        "The uploaded file is not a valid Word DOCX document."
      );
    }
  }

  // Reject macro-enabled Word content.

  if (
    entries.some((entry) =>
      /(^|\/)vbaProject\.bin$/i.test(entry)
    )
  ) {
    throw new ParserError(
      "UNSUPPORTED_FILE",
      "Macro-enabled Word documents are not supported."
    );
  }

  return zip;
}

// Validate extracted document XML size.
// This is a post-extraction size check.

export function validateDocumentXml(
  xml: string
): void {
  if (!xml.trim()) {
    throw new ParserError(
      "INVALID_DOCX",
      "The Word document contains no valid document content."
    );
  }

  if (
    Buffer.byteLength(xml, "utf8") >
    PARSER_LIMITS.maxDocumentXmlBytes
  ) {
    throw new ParserError(
      "DOCUMENT_TOO_COMPLEX",
      "The internal document content is too large to process."
    );
  }
}

// Limit the number of PDF pages.

export function validatePdfPageCount(
  pages: number
): void {
  if (
    !Number.isInteger(pages) ||
    pages <= 0
  ) {
    throw new ParserError(
      "INVALID_PDF",
      "The PDF does not contain valid pages."
    );
  }

  if (pages > PARSER_LIMITS.maxPdfPages) {
    throw new ParserError(
      "TOO_MANY_PAGES",
      `Please upload a resume with no more than ${PARSER_LIMITS.maxPdfPages} pages.`
    );
  }
}

// Limit extracted text before scoring.

export function validateExtractedTextSize(
  text: string
): void {
  if (
    text.length >
    PARSER_LIMITS.maxExtractedCharacters
  ) {
    throw new ParserError(
      "DOCUMENT_TOO_COMPLEX",
      "The document contains too much text to process."
    );
  }
}
