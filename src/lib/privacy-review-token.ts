import {
  createHmac,
  createHash,
  timingSafeEqual,
} from "node:crypto";

import type {
  PrivacyIdentifier,
} from "./privacy-types";

// --------------------------------------------------
// PRIVACY REVIEW TOKEN CONFIGURATION
// --------------------------------------------------

const REVIEW_TTL_SECONDS = 10 * 60;

const MAX_TOKEN_LENGTH = 2048;

const HEX_RE = /^[a-f0-9]{64}$/;

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

type ReviewTokenPayload = {
  version: 1;
  purpose: "privacy-review";
  identifierHash: string;
  snapshotHash: string;
  issuedAt: number;
  expiresAt: number;
};

// --------------------------------------------------
// SECRET VALIDATION
// --------------------------------------------------

function getSecret(): Buffer {
  const secret =
    process.env.PRIVACY_REVIEW_SECRET;

  if (
    !secret ||
    !/^[a-f0-9]{64}$/i.test(secret)
  ) {
    throw new Error(
      "PRIVACY_REVIEW_SECRET must contain 64 hexadecimal characters."
    );
  }

  return Buffer.from(secret, "hex");
}

// --------------------------------------------------
// HASH GENERATION
// --------------------------------------------------

function hashIdentifier(
  identifier: PrivacyIdentifier
): string {
  return createHmac(
    "sha256",
    getSecret()
  )
    .update("privacy-identifier:v1:")
    .update(
      JSON.stringify([
        identifier.type,
        identifier.value,
      ])
    )
    .digest("hex");
}

export function hashPrivacySnapshot(
  canonicalSnapshot: string
): string {
  return createHash("sha256")
    .update("privacy-snapshot:v1:")
    .update(canonicalSnapshot)
    .digest("hex");
}

// --------------------------------------------------
// TOKEN SIGNATURE
// --------------------------------------------------

function signPayload(
  encodedPayload: string
): string {
  return createHmac(
    "sha256",
    getSecret()
  )
    .update("privacy-review-token:v1:")
    .update(encodedPayload)
    .digest("hex");
}

function safeEqualHex(
  first: string,
  second: string
): boolean {
  if (
    !HEX_RE.test(first) ||
    !HEX_RE.test(second)
  ) {
    return false;
  }

  return timingSafeEqual(
    Buffer.from(first, "hex"),
    Buffer.from(second, "hex")
  );
}

// --------------------------------------------------
// CREATE REVIEW TOKEN
// --------------------------------------------------

export function createPrivacyReviewToken(
  identifier: PrivacyIdentifier,
  snapshotHash: string
): {
  reviewToken: string;
  expiresAt: string;
} {
  if (!HEX_RE.test(snapshotHash)) {
    throw new Error(
      "Invalid privacy snapshot."
    );
  }

  const issuedAt = Math.floor(
    Date.now() / 1000
  );

  const expiresAt =
    issuedAt + REVIEW_TTL_SECONDS;

  const payload: ReviewTokenPayload = {
    version: 1,

    purpose: "privacy-review",

    identifierHash:
      hashIdentifier(identifier),

    snapshotHash,

    issuedAt,

    expiresAt,
  };

  const encodedPayload = Buffer.from(
    JSON.stringify(payload),
    "utf8"
  ).toString("base64url");

  const signature =
    signPayload(encodedPayload);

  return {
    reviewToken:
      `${encodedPayload}.${signature}`,

    expiresAt: new Date(
      expiresAt * 1000
    ).toISOString(),
  };
}

// --------------------------------------------------
// VERIFY REVIEW TOKEN
// --------------------------------------------------

export function verifyPrivacyReviewToken(
  token: string,
  identifier: PrivacyIdentifier,
  snapshotHash: string
): boolean {
  if (
    typeof token !== "string" ||
    token.length === 0 ||
    token.length > MAX_TOKEN_LENGTH ||
    !HEX_RE.test(snapshotHash)
  ) {
    return false;
  }

  const parts = token.split(".");

  if (parts.length !== 2) {
    return false;
  }

  const [
    encodedPayload,
    signature,
  ] = parts;

  if (
    !BASE64URL_RE.test(encodedPayload) ||
    !HEX_RE.test(signature)
  ) {
    return false;
  }

  const expectedSignature =
    signPayload(encodedPayload);

  if (
    !safeEqualHex(
      signature,
      expectedSignature
    )
  ) {
    return false;
  }

  try {
    const decoded: unknown =
      JSON.parse(
        Buffer.from(
          encodedPayload,
          "base64url"
        ).toString("utf8")
      );

    if (
      !decoded ||
      typeof decoded !== "object" ||
      Array.isArray(decoded)
    ) {
      return false;
    }

    const payload =
      decoded as Partial<ReviewTokenPayload>;

    if (
      payload.version !== 1 ||
      payload.purpose !== "privacy-review" ||
      typeof payload.identifierHash !== "string" ||
      typeof payload.snapshotHash !== "string" ||
      typeof payload.issuedAt !== "number" ||
      typeof payload.expiresAt !== "number" ||
      !Number.isSafeInteger(payload.issuedAt) ||
      !Number.isSafeInteger(payload.expiresAt)
    ) {
      return false;
    }

    const now = Math.floor(
      Date.now() / 1000
    );

    if (
      payload.issuedAt > now ||
      payload.expiresAt <= now ||
      payload.expiresAt -
        payload.issuedAt !==
        REVIEW_TTL_SECONDS
    ) {
      return false;
    }

    if (
      !safeEqualHex(
        payload.identifierHash,
        hashIdentifier(identifier)
      )
    ) {
      return false;
    }

    if (
      !safeEqualHex(
        payload.snapshotHash,
        snapshotHash
      )
    ) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}