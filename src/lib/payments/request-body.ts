import "server-only";

export type PaymentRequestBodyResult =
  | {
      ok: true;
      raw: string;
    }
  | {
      ok: false;
      status: 400 | 413 | 415;
      error: string;
    };

// --------------------------------------------------
// BOUNDED PAYMENT REQUEST BODY
// --------------------------------------------------

export async function readPaymentRequestBody(
  req: Request,
  maxBytes: number
): Promise<PaymentRequestBodyResult> {
  if (
    !Number.isSafeInteger(maxBytes) ||
    maxBytes <= 0
  ) {
    throw new Error(
      "Invalid request body limit."
    );
  }

  // --------------------------------------------------
  // 1. Validate content type.
  // --------------------------------------------------

  const contentType =
    req.headers.get("content-type") ?? "";

  if (
    contentType
      .split(";")[0]
      .trim()
      .toLowerCase() !==
    "application/json"
  ) {
    return {
      ok: false,
      status: 415,
      error: "Invalid request format.",
    };
  }

  // --------------------------------------------------
  // 2. Validate declared content length.
  // --------------------------------------------------

  const contentLength =
    req.headers.get("content-length");

  if (contentLength !== null) {
    if (
      !/^\d+$/.test(contentLength) ||
      !Number.isSafeInteger(
        Number(contentLength)
      )
    ) {
      return {
        ok: false,
        status: 400,
        error: "Invalid request length.",
      };
    }

    if (
      Number(contentLength) > maxBytes
    ) {
      return {
        ok: false,
        status: 413,
        error: "Request is too large.",
      };
    }
  }

  // --------------------------------------------------
  // 3. Read the request with a strict byte limit.
  // --------------------------------------------------

  const reader = req.body?.getReader();

  if (!reader) {
    return {
      ok: false,
      status: 400,
      error: "Invalid request.",
    };
  }

  const chunks: Uint8Array[] = [];

  let receivedBytes = 0;

  try {
    while (true) {
      const { done, value } =
        await reader.read();

      if (done) {
        break;
      }

      receivedBytes += value.byteLength;

      if (receivedBytes > maxBytes) {
        await reader.cancel().catch(
          () => undefined
        );

        return {
          ok: false,
          status: 413,
          error: "Request is too large.",
        };
      }

      chunks.push(value);
    }
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Unable to read request.",
    };
  } finally {
    reader.releaseLock();
  }

  // --------------------------------------------------
  // 4. Validate actual request length.
  // --------------------------------------------------

  if (
    contentLength !== null &&
    Number(contentLength) !== receivedBytes
  ) {
    return {
      ok: false,
      status: 400,
      error: "Invalid request length.",
    };
  }

  if (receivedBytes === 0) {
    return {
      ok: false,
      status: 400,
      error: "Invalid request.",
    };
  }

  // --------------------------------------------------
  // 5. Decode without modifying the original text.
  //
  // Reject invalid UTF-8 instead of silently
  // replacing malformed bytes.
  //
  // Preserve the BOM, if present, so webhook
  // signature verification uses the original text.
  // --------------------------------------------------

  try {
    const raw = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(
      Buffer.concat(chunks)
    );

    return {
      ok: true,
      raw,
    };
  } catch {
    return {
      ok: false,
      status: 400,
      error: "Invalid request encoding.",
    };
  }
}