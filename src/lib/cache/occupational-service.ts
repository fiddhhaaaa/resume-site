import type postgres from "postgres";

import { db } from "@/lib/db";
import {
  randomHexToken,
  randomToken,
} from "@/lib/tokens";
import { RETENTION } from "@/config/retention";
import {
  createReportPublicReference,
} from "@/lib/report-reference";

import {
  runIntegratedScoring,
  createAutomaticScoringInput,
} from "@/lib/scoring/occupational";
import {
  prepareScoringInput,
} from "@/lib/scoring";

import type {
  IntegratedCheckResult,
} from "@/lib/scoring/occupational";

import type {
  ScoreInput,
} from "@/lib/scoring/types";

export type SavedOccupationalReport = {
  claimId: string;
  result: IntegratedCheckResult;

  cache: {
    quality: "bypassed";
    relevance: "bypassed";
  };
};

function safeErrorCode(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    /^[A-Z0-9_]{1,40}$/.test(error.code)
  ) {
    return error.code;
  }

  return "UNKNOWN";
}

export async function scoreAndSaveOccupationalReport(
  input: ScoreInput
): Promise<SavedOccupationalReport> {
  const startedAt = Date.now();

  let stage = "prepare-input";

  try {
    const automaticInput =
      createAutomaticScoringInput(input);

    stage = "occupational-scoring";

    const result =
      await runIntegratedScoring(
        automaticInput
      );

    console.info("Occupational scoring completed.", {
      durationMs: Date.now() - startedAt,
    });

    stage = "database-connection";

    const sql = db();

    const claimId = randomToken();
    const token = randomToken();
    const prepared =
      prepareScoringInput(input);
    const publicReference =
      createReportPublicReference(
        prepared.prepared.header.name?.value,
        randomHexToken()
      );

    stage = "report-insertion";

    await sql`
      INSERT INTO public.reports (
        claim_id,
        token,
        public_reference,
        result,
        meta,
        expires_at
      )
      VALUES (
        ${claimId},
        ${token},
        ${publicReference},
        ${sql.json(
          result as unknown as postgres.JSONValue
        )},
        ${sql.json({
          applyingTo: automaticInput.applyingTo,
          level: automaticInput.level,
          role: null,
        })},
        now() +
          ${RETENTION.unclaimedReportDays}
          * interval '1 day'
      )
    `;

    console.info("Occupational report saved.", {
      durationMs: Date.now() - startedAt,
    });

    return {
      claimId,
      result,

      cache: {
        quality: "bypassed",
        relevance: "bypassed",
      },
    };
  } catch (error) {
    console.error("Occupational report failed.", {
      stage,
      code: safeErrorCode(error),
      durationMs: Date.now() - startedAt,
    });

    throw error;
  }
}