import assert from "node:assert/strict";

import {
  readFile,
  writeFile,
  mkdir,
} from "node:fs/promises";

import path from "node:path";

import {
  createHash,
} from "node:crypto";

import {
  performance,
} from "node:perf_hooks";

import {
  isDeepStrictEqual,
} from "node:util";

import { db, knowledgeDb } from "@/lib/db";

import {
  extractResumeText,
} from "@/lib/parsers";

import {
  ParserError,
} from "@/lib/parsers/validation";

import {
  runIntegratedScoring,
} from "@/lib/scoring/occupational";

import {
  analyzePreparedResumeSkills,
} from "@/lib/skill-classification";

import type {
  ResumeSkillAnalysisResult,
} from "@/lib/skill-classification";

import type {
  ScoreInput,
} from "@/lib/scoring/types";

const VERSION = "1.0.0";

const DEVELOPMENT_HOST =
  "ep-odd-dew-bdalitxu-pooler.c-8.us-east-2.aws.neon.tech";

const ROOT = path.join(
  process.cwd(),
  "tests",
  "benchmark"
);

const RESULTS = path.join(
  ROOT,
  "results"
);

type BenchmarkSplit =
  | "calibration"
  | "evaluation";

type BenchmarkRecord = {
  id: string;

  file: string;

  format: "pdf" | "docx";

  category: string;

  sector: string;

  careerLevel: ScoreInput["level"];

  market: ScoreInput["applyingTo"];

  layout: string;

  split: BenchmarkSplit;

  sha256: string;

  synthetic: boolean;
};

type BenchmarkManifest = {
  version: string;

  seed: number;

  total: number;

  synthetic: boolean;

  records: BenchmarkRecord[];
};

type RunOptions = {
  split: BenchmarkSplit;

  limit: number | null;

  repeats: number;

  allowEvaluation: boolean;
};

type RecognizedSkill = {
  id: string;

  sourceId: string;

  externalId: string;

  label: string;


  category: string;

  context: string;

  evidenceWeight: number;
};

type RankedOccupation = {
  id: string;

  sourceId: string;

  externalId: string;

  title: string;

  score: number;

  titleScore: number;

  skillScore: number;
};

type BenchmarkOutcome = {
  status:
    | "scored"
    | "rejected"
    | "error";

  stage:
    | "parsing"
    | "scoring"
    | "completed";

  errorName: string | null;

  errorMessage: string | null;

  extractionStatus: string | null;

  physicalLinesVerified: boolean | null;

  readingOrderReliable: boolean | null;

  detectedLayout: string | null;

  columnCount: number | null;

  qualityScore: number | null;

  rawScore: number | null;

  qualityBand: string | null;

  qualityStatus: string | null;

  qualityCoverage: number | null;

  structureStatus: string | null;

  maximumScore: number | null;

  caps: {
    max: number;
    reason: string;
  }[];

  occupationalStatus: string | null;

  analysisCoverage: string | null;

  nlpCoverage: string | null;

  rankingCoverage: string | null;

  roleConfidence: string | null;

  primaryRole: RankedOccupation | null;

  rankedOccupations: RankedOccupation[];

  recognizedSkills: RecognizedSkill[];

  allowRoleRecommendations: boolean;

  relevanceStatus: string | null;

  relevanceScore: number | null;

  recommendationStatus: string | null;

  recommendationCount: number;

  integrityStatus: string | null;

  integrityFindings: {
    category: string;
    severity: string;
    evidenceStatus: string;
    penaltyEligible: boolean;
  }[];

  integrityPenaltyEligibleCount: number;
};

type BenchmarkResult = {
  id: string;

  file: string;

  category: string;

  sector: string;

  format: string;

  careerLevel: string;

  market: string;

  layout: string;

  split: BenchmarkSplit;

  sha256: string;

  outcome: BenchmarkOutcome;

  repeatability: {
    executions: number;

    identical: boolean | null;
  };

  timing: {
    durationsMs: number[];

    averageMs: number;
  };
};

function verifyDevelopmentDatabase(): void {
  const value =
    process.env.DATABASE_URL;

  assert.ok(
    value,
    "DATABASE_URL is missing."
  );

  const url = new URL(value);

  assert.equal(
    url.hostname,
    DEVELOPMENT_HOST,
    "Refusing to use a non-development database."
  );

  assert.equal(
    url.pathname,
    "/neondb",
    "Unexpected database name."
  );
}

function parseOptions(): RunOptions {
  const args =
    process.argv.slice(2);

  const options: RunOptions = {
    split: "calibration",

    limit: null,

    repeats: 2,

    allowEvaluation: false,
  };

  for (
    let index = 0;
    index < args.length;
    index++
  ) {
    const argument = args[index];

    if (argument === "--split") {
      const value = args[++index];

      assert.ok(
        value === "calibration" ||
        value === "evaluation",

        "Invalid benchmark split."
      );

      options.split = value;
    } else if (
      argument === "--limit"
    ) {
      const value =
        Number(args[++index]);

      assert.ok(
        Number.isInteger(value) &&
        value > 0 &&
        value <= 200,

        "Invalid benchmark limit."
      );

      options.limit = value;
    } else if (
      argument === "--repeats"
    ) {
      const value =
        Number(args[++index]);

      assert.ok(
        Number.isInteger(value) &&
        value >= 1 &&
        value <= 5,

        "Repeat count must be between 1 and 5."
      );

      options.repeats = value;
    } else if (
      argument === "--allow-evaluation"
    ) {
      options.allowEvaluation = true;
    } else {
      throw new Error(
        "Unknown argument: " +
        argument
      );
    }
  }

  if (
    options.split === "evaluation" &&
    !options.allowEvaluation
  ) {
    throw new Error(
      "Evaluation split is locked until calibration is complete."
    );
  }

  return options;
}

async function loadManifest():
  Promise<BenchmarkManifest> {
  const content = await readFile(
    path.join(
      ROOT,
      "manifest.json"
    ),
    "utf8"
  );

  const manifest =
    JSON.parse(content) as BenchmarkManifest;

  assert.equal(
    manifest.version,
    "1.0.0"
  );

  assert.equal(
    manifest.synthetic,
    true
  );

  assert.equal(
    manifest.total,
    200
  );

  assert.ok(
    Array.isArray(manifest.records)
  );

  assert.equal(
    manifest.records.length,
    200
  );

  assert.equal(
    new Set(
      manifest.records.map(
        (record) => record.id
      )
    ).size,
    200
  );

  assert.equal(
    manifest.records.filter(
      (record) =>
        record.split === "calibration"
    ).length,
    140
  );

  assert.equal(
    manifest.records.filter(
      (record) =>
        record.split === "evaluation"
    ).length,
    60
  );

  for (
    const record of manifest.records
  ) {
    assert.equal(
      record.synthetic,
      true
    );

    assert.match(
      record.id,
      /^B\d{3}$/
    );

    assert.ok(
      record.format === "pdf" ||
      record.format === "docx"
    );

    assert.equal(
      record.file,
      "resumes/" +
      record.id +
      "." +
      record.format
    );

    assert.match(
      record.sha256,
      /^[a-f0-9]{64}$/
    );

    assert.ok(
      record.careerLevel === "fresher" ||
      record.careerLevel === "experienced"
    );

    assert.ok(
      record.market === "IN" ||
      record.market === "AE"
    );
  }

  return manifest;
}

async function loadDocument(
  record: BenchmarkRecord
): Promise<Buffer> {
  const filename = path.join(
    ROOT,
    record.file
  );

  const buffer =
    await readFile(filename);

  const checksum =
    createHash("sha256")
      .update(buffer)
      .digest("hex");

  assert.equal(
    checksum,
    record.sha256,

    "Document checksum mismatch: " +
    record.id
  );

  return buffer;
}

function createEmptyOutcome():
  BenchmarkOutcome {
  return {
    status: "error",

    stage: "parsing",

    errorName: null,

    errorMessage: null,

    extractionStatus: null,

    physicalLinesVerified: null,

    readingOrderReliable: null,

    detectedLayout: null,

    columnCount: null,

    qualityScore: null,

    rawScore: null,

    qualityBand: null,

    qualityStatus: null,

    qualityCoverage: null,

    structureStatus: null,

    maximumScore: null,

    caps: [],

    occupationalStatus: null,

    analysisCoverage: null,

    nlpCoverage: null,

    rankingCoverage: null,

    roleConfidence: null,

    primaryRole: null,

    rankedOccupations: [],

    recognizedSkills: [],

    allowRoleRecommendations: false,

    relevanceStatus: null,

    relevanceScore: null,

    recommendationStatus: null,

    recommendationCount: 0,

    integrityStatus: null,

    integrityFindings: [],

    integrityPenaltyEligibleCount: 0,
  };
}

type RankedRole =
  ResumeSkillAnalysisResult[
    "detection"
  ]["ranking"]["roles"][number];

function mapOccupation(
  role: RankedRole
): RankedOccupation {
  return {
    id: role.occupation.id,

    sourceId:
      role.occupation.source_id,

    externalId:
      role.occupation.external_id,

    title:
      role.occupation.title,

    score: role.score,

    titleScore: role.titleScore,

    skillScore: role.skillScore,
  };
}

function applyAnalysis(
  outcome: BenchmarkOutcome,

  analysis: ResumeSkillAnalysisResult
): void {
  outcome.analysisCoverage =
    analysis.coverage.status;

  outcome.nlpCoverage =
    analysis.detection.document
      .coverage.status;

  outcome.rankingCoverage =
    analysis.detection.ranking
      .coverage.status;

  outcome.roleConfidence =
    analysis.detection.confidence.status;

  const primary =
    analysis.detection.confidence
      .primaryRole;

  outcome.primaryRole =
    primary
      ? mapOccupation(primary)
      : null;

  outcome.rankedOccupations =
    analysis.detection.ranking.roles
      .slice(0, 10)
      .map(mapOccupation);

  outcome.recognizedSkills =
    analysis.classification.skills
      .map((item) => ({
        id: item.skill.id,

        sourceId:
          item.skill.source_id,

        externalId:
          item.skill.external_id,

        label:
          item.skill.label,


        category:
          item.classification.categoryLabel,

        context:
          item.strongestContext,

        evidenceWeight:
          item.evidenceWeight,
      }))
      .sort((first, second) => {
        const firstKey =
          first.sourceId +
          ":" +
          first.id;

        const secondKey =
          second.sourceId +
          ":" +
          second.id;

        return firstKey.localeCompare(
          secondKey
        );
      });

  outcome.allowRoleRecommendations =
    analysis.coverage
      .allowRoleRecommendations;
}

async function executeDocument(
  record: BenchmarkRecord,

  buffer: Buffer
): Promise<BenchmarkOutcome> {
  const outcome =
    createEmptyOutcome();

  try {
    const parsed =
      await extractResumeText(
        buffer,

        path.basename(record.file)
      );

    outcome.extractionStatus =
      parsed.reliability.status;

    outcome.physicalLinesVerified =
      parsed.reliability
        .physicalLinesVerified;

    outcome.readingOrderReliable =
      parsed.reliability
        .readingOrderReliable;

    outcome.detectedLayout =
      parsed.layoutKind ?? null;

    outcome.columnCount =
      parsed.columnCount ?? null;

    outcome.stage = "scoring";

    const input: ScoreInput = {
      parsed,

      level: record.careerLevel,

      applyingTo: record.market,

      role: null,

      jobAd: "",
    };

    const result =
      await runIntegratedScoring(
        input,
        {
          analyzer: async (
            prepared,
            level,
            options
          ) => {
            const analysis =
              await analyzePreparedResumeSkills(
                prepared,
                level,
                options
              );

            applyAnalysis(
              outcome,
              analysis
            );

            return analysis;
          },
        }
      );

    outcome.status = "scored";

    outcome.stage = "completed";

    outcome.qualityScore =
      result.total;

    outcome.rawScore =
      result.rawTotal;

    outcome.qualityBand =
      result.band;

    outcome.qualityStatus =
      result.qualityPreview
        ?.status ?? null;

    outcome.qualityCoverage =
      result.qualityPreview
        ?.coverage ?? null;

    outcome.structureStatus =
      result.structure
        ?.status ?? null;

    outcome.maximumScore =
      result.structure
        ?.maximumScore ?? null;

    outcome.caps = result.caps;

    outcome.occupationalStatus =
      result.occupational.status;

    outcome.relevanceStatus =
      result.occupational.relevance
        ?.status ?? null;

    outcome.relevanceScore =
      result.occupational.relevance
        ?.score ?? null;

    outcome.recommendationStatus =
      result.occupational.recommendations
        ?.status ?? null;

    outcome.recommendationCount =
      result.occupational.recommendations
        ?.recommendations.length ?? 0;

    outcome.integrityStatus =
      result.integrity.coverage.status;

    outcome.integrityFindings =
      result.integrity.findings.map(
        (finding) => ({
          category: finding.category,

          severity: finding.severity,

          evidenceStatus:
            finding.evidenceStatus,

          penaltyEligible:
            finding.penaltyEligible,
        })
      );

    outcome.integrityPenaltyEligibleCount =
      result.integrity.summary
        .penaltyEligibleCount;

    return outcome;
  } catch (error) {
    outcome.status =
      error instanceof ParserError
        ? "rejected"
        : "error";

    outcome.errorName =
      error instanceof Error
        ? error.name
        : "UnknownError";

    outcome.errorMessage =
      error instanceof Error
        ? error.message
        : String(error);

    return outcome;
  }
}

function round(
  value: number
): number {
  return Math.round(
    value * 100
  ) / 100;
}

function average(
  values: number[]
): number {
  if (values.length === 0) {
    return 0;
  }

  return round(
    values.reduce(
      (sum, value) => sum + value,
      0
    ) / values.length
  );
}

function percentile(
  values: number[],

  fraction: number
): number {
  if (values.length === 0) {
    return 0;
  }

  const sorted =
    [...values].sort(
      (first, second) =>
        first - second
    );

  const index =
    Math.max(
      0,

      Math.ceil(
        sorted.length * fraction
      ) - 1
    );

  return round(sorted[index]);
}

async function runRecord(
  record: BenchmarkRecord,

  repeats: number
): Promise<BenchmarkResult> {
  const buffer =
    await loadDocument(record);

  const outcomes:
    BenchmarkOutcome[] = [];

  const durations: number[] = [];

  for (
    let index = 0;
    index < repeats;
    index++
  ) {
    const start =
      performance.now();

    const outcome =
      await executeDocument(
        record,
        buffer
      );

    durations.push(
      round(
        performance.now() - start
      )
    );

    outcomes.push(outcome);
  }

  const first = outcomes[0];

  const identical =
    repeats > 1
      ? outcomes.every(
          (outcome) =>
            isDeepStrictEqual(
              first,
              outcome
            )
        )
      : null;

  return {
    id: record.id,

    file: record.file,

    category: record.category,

    sector: record.sector,

    format: record.format,

    careerLevel: record.careerLevel,

    market: record.market,

    layout: record.layout,

    split: record.split,

    sha256: record.sha256,

    outcome: first,

    repeatability: {
      executions: repeats,

      identical,
    },

    timing: {
      durationsMs: durations,

      averageMs:
        average(durations),
    },
  };
}

function summarize(
  results: BenchmarkResult[]
) {
  const scored =
    results.filter(
      (item) =>
        item.outcome.status === "scored"
    );

  const rejected =
    results.filter(
      (item) =>
        item.outcome.status === "rejected"
    );

  const errors =
    results.filter(
      (item) =>
        item.outcome.status === "error"
    );

  const repeatabilityChecked =
    results.filter(
      (item) =>
        item.repeatability.identical !== null
    );

  const deterministic =
    repeatabilityChecked.filter(
      (item) =>
        item.repeatability.identical === true
    );

  const durations =
    results.flatMap(
      (item) =>
        item.timing.durationsMs
    );

  const scores =
    scored.flatMap(
      (item) =>
        item.outcome.qualityScore === null
          ? []
          : [item.outcome.qualityScore]
    );

  const highConfidence =
    scored.filter(
      (item) =>
        item.outcome.roleConfidence === "high"
    );

  const occupationalUnavailable =
    scored.filter(
      (item) =>
        item.outcome.occupationalStatus !==
        "completed"
    );

  const incompleteAnalysis =
    scored.filter(
      (item) =>
        item.outcome.analysisCoverage !==
        "complete"
    );

  const unsafeRecommendations =
    scored.filter(
      (item) =>
        item.outcome.allowRoleRecommendations &&
        item.outcome.roleConfidence !== "high"
    );

  const integrityPenalties =
    scored.filter(
      (item) =>
        item.outcome
          .integrityPenaltyEligibleCount > 0
    );

  return {
    total: results.length,

    scored: scored.length,

    rejected: rejected.length,

    unexpectedErrors: errors.length,

    repeatabilityChecked:
      repeatabilityChecked.length,

    deterministic:
      deterministic.length,

    nondeterministic:
      repeatabilityChecked.length -
      deterministic.length,

    repeatabilityRate:
      repeatabilityChecked.length > 0
        ? round(
            deterministic.length /
            repeatabilityChecked.length *
            100
          )
        : null,

    averageQualityScore:
      scores.length > 0
        ? average(scores)
        : null,

    highConfidenceRoles:
      highConfidence.length,

    occupationalUnavailable:
      occupationalUnavailable.length,

    incompleteAnalysis:
      incompleteAnalysis.length,

    unsafeRecommendations:
      unsafeRecommendations.length,

    integrityPenaltyEligibleDocuments:
      integrityPenalties.length,

    timing: {
      executions: durations.length,

      averageMs: average(durations),

      medianMs:
        percentile(durations, 0.5),

      p95Ms:
        percentile(durations, 0.95),

      maximumMs:
        durations.length > 0
          ? Math.max(...durations)
          : 0,
    },
  };
}

async function saveResults(
  filename: string,

  payload: unknown
): Promise<void> {
  await writeFile(
    filename,

    JSON.stringify(
      payload,
      null,
      2
    ),

    {
      encoding: "utf8",
    }
  );
}

async function main():
  Promise<void> {
  verifyDevelopmentDatabase();

  const options = parseOptions();

  const manifest =
    await loadManifest();

  const selected =
    manifest.records.filter(
      (record) =>
        record.split === options.split
    );

  const records =
    options.limit === null
      ? selected
      : selected.slice(
          0,
          options.limit
        );

  assert.ok(
    records.length > 0
  );

  await mkdir(
    RESULTS,
    {
      recursive: true,
    }
  );

  const startedAt =
    new Date().toISOString();

  const runId =
    startedAt.replace(
      /[:.]/g,
      "-"
    );

  const filename =
    path.join(
      RESULTS,

      options.split +
      "-" +
      runId +
      ".json"
    );

  const results:
    BenchmarkResult[] = [];

  console.log(
    "\nPOSTING GLOBAL - BENCHMARK RUNNER"
  );

  console.log(
    "Database: DEVELOPMENT"
  );

  console.log(
    "Split: " + options.split
  );

  console.log(
    "Documents: " + records.length
  );

  console.log(
    "Executions per document: " +
    options.repeats
  );

  console.log(
    "Expected labels loaded: NO"
  );

  console.log(
    "Report persistence: DISABLED"
  );

  console.log(
    "Email delivery: DISABLED"
  );


  const knowledgeUrl = process.env.KNOWLEDGE_DATABASE_URL;

  if (!knowledgeUrl) {
    throw new Error("KNOWLEDGE_DATABASE_URL is missing.");
  }

  const knowledgeConnection = new URL(knowledgeUrl);

  if (
    ![
      "ep-old-cherry-awbuaujs.c-12.us-east-1.aws.neon.tech",
      "ep-old-cherry-awbuaujs-pooler.c-12.us-east-1.aws.neon.tech",
    ].includes(knowledgeConnection.hostname) ||
    knowledgeConnection.username !== "knowledge_app" ||
    knowledgeConnection.pathname !== "/neondb"
  ) {
    throw new Error(
      "Refusing to use an unexpected knowledge database."
    );
  }

  const sql = db();
  const knowledgeSql = knowledgeDb();

  const start =
    performance.now();

  try {
    await sql`
      select 1
    `;

    for (
      let index = 0;
      index < records.length;
      index++
    ) {
      const record =
        records[index];

      const result =
        await runRecord(
          record,
          options.repeats
        );

      results.push(result);

      const outcome =
        result.outcome;

      console.log(
        "[" +
        (index + 1) +
        "/" +
        records.length +
        "] " +
        record.id +
        " | " +
        record.category +
        " | " +
        outcome.status +
        " | Score: " +
        (
          outcome.qualityScore ??
          "N/A"
        ) +
        " | Role: " +
        (
          outcome.roleConfidence ??
          "N/A"
        ) +
        " | " +
        result.timing.averageMs +
        " ms"
      );

      if (
        outcome.status === "error"
      ) {
        console.error(
          "Unexpected error: " +
          outcome.errorMessage
        );
      }

      await saveResults(
        filename,
        {
          version: VERSION,

          manifestVersion:
            manifest.version,

          startedAt,

          completed: false,

          options,

          selectedCount:
            records.length,

          summary:
            summarize(results),

          results,
        }
      );
    }

    const summary =
      summarize(results);

    const duration =
      round(
        performance.now() - start
      );

    await saveResults(
      filename,
      {
        version: VERSION,

        manifestVersion:
          manifest.version,

        startedAt,

        completedAt:
          new Date().toISOString(),

        completed: true,

        options,

        selectedCount:
          records.length,

        durationMs: duration,

        summary,

        results,
      }
    );

    console.log(
      "\n========================================"
    );

    console.log(
      "BENCHMARK EXECUTION SUMMARY"
    );

    console.log(
      "========================================"
    );

    console.log(
      "Split: " + options.split
    );

    console.log(
      "Total: " + summary.total
    );

    console.log(
      "Scored: " + summary.scored
    );

    console.log(
      "Rejected: " + summary.rejected
    );

    console.log(
      "Unexpected errors: " +
      summary.unexpectedErrors
    );

    console.log(
      "Repeatability checked: " +
      summary.repeatabilityChecked
    );

    console.log(
      "Deterministic: " +
      summary.deterministic
    );

    console.log(
      "Nondeterministic: " +
      summary.nondeterministic
    );

    console.log(
      "Repeatability rate: " +
      (
        summary.repeatabilityRate === null
          ? "N/A"
          : summary.repeatabilityRate + "%"
      )
    );

    console.log(
      "Average quality score: " +
      (
        summary.averageQualityScore ??
        "N/A"
      )
    );

    console.log(
      "High-confidence roles: " +
      summary.highConfidenceRoles
    );

    console.log(
      "Occupational unavailable: " +
      summary.occupationalUnavailable
    );

    console.log(
      "Incomplete analysis: " +
      summary.incompleteAnalysis
    );

    console.log(
      "Unsafe role recommendations: " +
      summary.unsafeRecommendations
    );

    console.log(
      "Integrity penalty eligible documents: " +
      summary.integrityPenaltyEligibleDocuments
    );

    console.log(
      "Average execution: " +
      summary.timing.averageMs +
      " ms"
    );

    console.log(
      "Median execution: " +
      summary.timing.medianMs +
      " ms"
    );

    console.log(
      "P95 execution: " +
      summary.timing.p95Ms +
      " ms"
    );

    console.log(
      "Maximum execution: " +
      summary.timing.maximumMs +
      " ms"
    );

    console.log(
      "Total duration: " +
      duration +
      " ms"
    );

    console.log(
      "Results: " +
      path.relative(
        process.cwd(),
        filename
      )
    );

    const successful =
      summary.unexpectedErrors === 0 &&
      summary.nondeterministic === 0 &&
      summary.unsafeRecommendations === 0;

    console.log(
      "Status: " +
      (
        successful
          ? "SUCCESS"
          : "REVIEW REQUIRED"
      )
    );

    console.log(
      "========================================"
    );

    if (!successful) {
      process.exitCode = 1;
    }
  } finally {
    await Promise.all([
      sql.end(),
      knowledgeSql.end(),
    ]);
  }
}

main().catch((error) => {
  console.error(
    "Benchmark execution failed."
  );

  console.error(error);

  process.exitCode = 1;
});