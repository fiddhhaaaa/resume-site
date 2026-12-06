import {
  createHmac,
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

import {
  isQualityCacheKey,
  isRelevanceCacheKey,
} from "./keys";

export type CacheKind =
  | "quality"
  | "relevance";

export type EncryptedCachePayload = {
  version: 1;
  iv: string;
  tag: string;
  ciphertext: string;
};

const MAX_PAYLOAD_BYTES = 512 * 1024;

function getSecret(): Buffer {
  const secret = process.env.SCORING_CACHE_SECRET;

  if (
    !secret ||
    !/^[a-f0-9]{64}$/i.test(secret)
  ) {
    throw new Error(
      "SCORING_CACHE_SECRET must contain 64 hexadecimal characters."
    );
  }

  return Buffer.from(secret, "hex");
}

function deriveKey(
  purpose: string
): Buffer {
  return createHmac("sha256", getSecret())
    .update(`posting-global-cache:${purpose}:v1`)
    .digest();
}

export function isCacheEnabled(): boolean {
  return (
    process.env.SCORING_CACHE_ENABLED === "true" &&
    /^[a-f0-9]{64}$/i.test(
      process.env.SCORING_CACHE_SECRET ?? ""
    )
  );
}

export function getCacheKind(
  key: string
): CacheKind {
  if (isQualityCacheKey(key)) {
    return "quality";
  }

  if (isRelevanceCacheKey(key)) {
    return "relevance";
  }

  throw new Error("Invalid scoring cache key.");
}

export function protectCacheKey(
  key: string
): string {
  const kind = getCacheKind(key);

  const digest = createHmac(
    "sha256",
    deriveKey("fingerprint")
  )
    .update(key)
    .digest("hex");

  return `${kind}:${digest}`;
}

export function isPlainObject(
  value: unknown
): value is Record<string, unknown> {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return (
    prototype === Object.prototype ||
    prototype === null
  );
}

export function encryptCachePayload(
  payload: unknown,
  protectedKey: string
): EncryptedCachePayload {
  getCacheKind(protectedKey);

  if (!isPlainObject(payload)) {
    throw new Error(
      "Cache payload must be an object."
    );
  }

  const serialized = JSON.stringify(payload);

  if (
    Buffer.byteLength(serialized, "utf8") >
    MAX_PAYLOAD_BYTES
  ) {
    throw new Error(
      "Cache payload exceeds the size limit."
    );
  }

  const iv = randomBytes(12);

  const cipher = createCipheriv(
    "aes-256-gcm",
    deriveKey("encryption"),
    iv
  );

  cipher.setAAD(
    Buffer.from(protectedKey, "utf8")
  );

  const encrypted = Buffer.concat([
    cipher.update(serialized, "utf8"),
    cipher.final(),
  ]);

  return {
    version: 1,

    iv: iv.toString("hex"),

    tag: cipher.getAuthTag().toString("hex"),

    ciphertext: encrypted.toString("base64"),
  };
}

export function decryptCachePayload(
  payload: unknown,
  protectedKey: string
): Record<string, unknown> {
  getCacheKind(protectedKey);

  if (!isPlainObject(payload)) {
    throw new Error("Invalid encrypted payload.");
  }

  if (
    payload.version !== 1 ||
    typeof payload.iv !== "string" ||
    !/^[a-f0-9]{24}$/.test(payload.iv) ||
    typeof payload.tag !== "string" ||
    !/^[a-f0-9]{32}$/.test(payload.tag) ||
    typeof payload.ciphertext !== "string" ||
    payload.ciphertext.length >
      Math.ceil(MAX_PAYLOAD_BYTES / 3) * 4
  ) {
    throw new Error(
      "Invalid encrypted cache format."
    );
  }

  const encrypted = Buffer.from(
    payload.ciphertext,
    "base64"
  );

  if (
    encrypted.byteLength >
    MAX_PAYLOAD_BYTES
  ) {
    throw new Error(
      "Encrypted cache payload is too large."
    );
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    deriveKey("encryption"),
    Buffer.from(payload.iv, "hex")
  );

  decipher.setAAD(
    Buffer.from(protectedKey, "utf8")
  );

  decipher.setAuthTag(
    Buffer.from(payload.tag, "hex")
  );

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);

  const result: unknown = JSON.parse(
    decrypted.toString("utf8")
  );

  if (!isPlainObject(result)) {
    throw new Error(
      "Decrypted cache payload must be an object."
    );
  }

  return result;
}