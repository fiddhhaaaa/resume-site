import { scoreAchievements } from "./achievements";
import { scoreContact } from "./contact";
import { scoreKeywords } from "./keywords";
import { scoreReadability } from "./readability";
import { scoreSections } from "./sections";
import { scoreStructure } from "./structure";
import type {
  CheckResult,
  ModuleResult,
  ScoreInput,
} from "./types";

function bandFor(total: number): CheckResult["band"] {
  if (total >= 80) return "good";
  if (total >= 60) return "fair";
  return "poor";
}

export function runScoring(input: ScoreInput): CheckResult {
  const notes: string[] = [];

  const modules: ModuleResult[] = [
    scoreReadability(input),
    scoreContact(input),
    scoreSections(input),
    scoreAchievements(input),
    scoreStructure(input),
  ];

  const keywords = scoreKeywords(input);

  if (keywords) {
    modules.push(keywords);
  } else {
    notes.push(
      "Keyword check skipped. Add a job description to include keyword matching in your score."
    );
  }

  // ATS SCORE CALCULATION

  const earned = modules.reduce(
    (sum, m) => sum + m.points,
    0
  );

  const possible = modules.reduce(
    (sum, m) => sum + m.max,
    0
  );

  const rawTotal =
    possible === 0
      ? 0
      : Math.round((earned / possible) * 100);

  // SCORE CAPS

  const caps = modules
    .flatMap((m) => m.caps ?? [])
    .filter((c) => c.max < rawTotal)
    .sort((a, b) => a.max - b.max);

  const total =
    caps.length > 0
      ? Math.min(rawTotal, caps[0].max)
      : rawTotal;

  // PRIORITY ISSUES

  const topIssues = modules
    .flatMap((m) =>
      m.issues.map((i) => ({
        ...i,
        module: m.label,
      }))
    )
    .filter((i) => i.lost > 0)
    .sort((a, b) => b.lost - a.lost);

  return {
    total,
    rawTotal,
    band: bandFor(total),
    modules,
    topIssues,
    caps,
    notes,
  };
}