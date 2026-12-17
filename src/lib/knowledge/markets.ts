import { knowledgeDb } from "@/lib/db";

import {
  KNOWLEDGE_CONFIG,
  type KnowledgeMarket,
} from "@/config/knowledge";

import type {
  KnowledgeCareerLevel,
  MarketKnowledge,
  MarketOverride,
} from "./types";

export async function getMarketOverrides(
  occupationId: string,
  market: KnowledgeMarket,
  careerLevel: KnowledgeCareerLevel
): Promise<MarketOverride[]> {
  if (
    !KNOWLEDGE_CONFIG.supportedMarkets
      .includes(market)
  ) {
    throw new Error(
      "Unsupported knowledge market."
    );
  }

  if (
    careerLevel !== "fresher" &&
    careerLevel !== "experienced"
  ) {
    throw new Error(
      "Unsupported career level."
    );
  }

  const sql = knowledgeDb();

  return sql<MarketOverride[]>`
    SELECT
      id,
      occupation_id,
      skill_id,
      market,
      career_level,
      override_type,
      label,
      rationale,
      evidence_url,
      review_status,
      reviewed_at,
      metadata

    FROM knowledge.market_overrides

    WHERE occupation_id = ${occupationId}

      AND market = ${market}

      AND career_level IN (
        'all',
        ${careerLevel}
      )

      AND review_status = 'verified'

      AND reviewed_at IS NOT NULL

      AND evidence_url IS NOT NULL

      AND LENGTH(TRIM(evidence_url)) > 0

    ORDER BY
      CASE
        WHEN career_level = ${careerLevel}
          THEN 0
        ELSE 1
      END,

      override_type,
      label,
      id
  `;
}

export async function getMarketKnowledge(
  occupationId: string,
  market: KnowledgeMarket,
  careerLevel: KnowledgeCareerLevel
): Promise<MarketKnowledge> {
  const overrides =
    await getMarketOverrides(
      occupationId,
      market,
      careerLevel
    );

  const notes = [
    "ESCO and O*NET provide occupational reference information.",
    "Source classifications are not mandatory hiring requirements.",
  ];

  if (overrides.length === 0) {
    notes.push(
      "Verified regional adaptations are not yet available for this occupation and career level."
    );
  }

  return {
    market,
    careerLevel,

    status:
      overrides.length > 0
        ? "verified-adaptations"
        : "source-only",

    overrides,
    notes,
  };
}
