import { createHash } from "node:crypto";

const SHA256_RE = /^[a-f0-9]{64}$/;

export function sha256(
  value: string | Uint8Array
): string {
  return createHash("sha256")
    .update(value)
    .digest("hex");
}

export function isSha256(
  value: unknown
): value is string {
  return (
    typeof value === "string" &&
    SHA256_RE.test(value)
  );
}

export function createResumeFingerprint(
  buffer: Uint8Array
): string {
  if (!(buffer instanceof Uint8Array)) {
    throw new TypeError(
      "Resume fingerprint requires binary file data."
    );
  }

  if (buffer.byteLength === 0) {
    throw new Error(
      "Cannot fingerprint an empty resume file."
    );
  }

  return sha256(buffer);
}

export function createJobDescriptionFingerprint(
  jobDescription: string
): string {
  if (typeof jobDescription !== "string") {
    throw new TypeError(
      "Job description must be a string."
    );
  }

  // Preserve the exact scoring input.
  //
  // Do not lowercase, truncate or normalize
  // independently of the scoring engine.

  return sha256(jobDescription);
}