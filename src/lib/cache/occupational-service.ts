import type postgres from "postgres";

import { db } from "@/lib/db";
import { randomToken } from "@/lib/tokens";
import { RETENTION } from "@/config/retention";

import {
  runIntegratedScoring,
  createAutomaticScoringInput,
} from "@/lib/scoring/occupational";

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

export async function scoreAndSaveOccupationalReport(
  input: ScoreInput
): Promise<SavedOccupationalReport> {
  const automaticInput =
    createAutomaticScoringInput(input);

  // Complete occupational analysis before
  // acquiring a report storage connection.

  const result =
    await runIntegratedScoring(
      automaticInput
    );

  const sql = db();

  const claimId = randomToken();
  const token = randomToken();

  await sql`
    INSERT INTO public.reports (
      claim_id,
      token,
      result,
      meta,
      expires_at
    )
    VALUES (
      ${claimId},
      ${token},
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

  return {
    claimId,
    result,

    cache: {
      quality: "bypassed",
      relevance: "bypassed",
    },
  };
}