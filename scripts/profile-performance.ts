import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { createHash } from "node:crypto";
import path from "node:path";

import { db, knowledgeDb } from "@/lib/db";
import { extractResumeText } from "@/lib/parsers";
import { preprocessResume } from "@/lib/preprocessing";

import {
  findSkillsBatch,
  getOccupationProfile,
} from "@/lib/knowledge";

import {
  findOccupationsBatch,
} from "@/lib/role-detection/lookup";

import {
  findOccupationsBySkills,
} from "@/lib/role-detection/skill-lookup";

import {
  getSkillHierarchyBatch,
  analyzePreparedResumeSkills,
} from "@/lib/skill-classification";

import type {
  ResumeSkillAnalysisOptions,
} from "@/lib/skill-classification";

import { runScoring } from "@/lib/scoring";

const DEVELOPMENT_HOST =
  "ep-odd-dew-bdalitxu-pooler.c-8.us-east-2.aws.neon.tech";

const FIXTURE = path.join(
  process.cwd(),
  "tests",
  "fixtures",
  "resumes",
  "single-column",
  "T01_standard.pdf"
);

const REPEATS = 3;
const VOCABULARY_MATCH_LIMIT = 20;

type CareerLevel = "fresher" | "experienced";

interface Measurement {
  name: string;
  calls: number;
  durations: number[];
  inputCount: number;
  failures: number;
}

const measurements =
  new Map<string, Measurement>();

function verifyDevelopmentDatabase(): void {
  const value = process.env.DATABASE_URL;

  if (!value) {
    throw new Error("DATABASE_URL is missing.");
  }

  const url = new URL(value);

  if (
    url.hostname !== DEVELOPMENT_HOST ||
    url.pathname !== "/neondb"
  ) {
    throw new Error(
      "Refusing to profile a non-development database."
    );
  }

  console.log(
    "PASS - Development database safety check"
  );
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function total(values: number[]): number {
  return values.reduce(
    (sum, value) => sum + value,
    0
  );
}

function average(values: number[]): number {
  return values.length === 0
    ? 0
    : total(values) / values.length;
}

function median(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort(
    (a, b) => a - b
  );

  const middle = Math.floor(
    sorted.length / 2
  );

  return sorted.length % 2 === 0
    ? (
        sorted[middle - 1] +
        sorted[middle]
      ) / 2
    : sorted[middle];
}

function fingerprint(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex");
}

async function measure<T>(
  name: string,
  inputCount: number,
  callback: () => Promise<T>
): Promise<T> {
  let item = measurements.get(name);

  if (!item) {
    item = {
      name,
      calls: 0,
      durations: [],
      inputCount: 0,
      failures: 0,
    };

    measurements.set(name, item);
  }

  item.calls++;
  item.inputCount += inputCount;

  const start = performance.now();

  try {
    return await callback();
  } catch (error) {
    item.failures++;
    throw error;
  } finally {
    item.durations.push(
      performance.now() - start
    );
  }
}

function createProfileOptions():
  ResumeSkillAnalysisOptions {
  return {
    vocabularyLookup:
      async (terms) =>
        measure(
          "Vocabulary lookup",
          terms.length,
          () =>
            findSkillsBatch(terms, {
              limit: VOCABULARY_MATCH_LIMIT,
            })
        ),

    occupationLookup:
      async (terms, options) =>
        measure(
          "Occupation title lookup",
          terms.length,
          () =>
            findOccupationsBatch(
              terms,
              options
            )
        ),

    skillLookup:
      async (ids) =>
        measure(
          "Occupation skill relations",
          ids.length,
          () =>
            findOccupationsBySkills(ids)
        ),

    hierarchyLookup:
      async (ids) =>
        measure(
          "Skill hierarchy lookup",
          ids.length,
          () =>
            getSkillHierarchyBatch(ids)
        ),

    profileLookup:
      async (id) =>
        measure(
          "Occupation profile lookup",
          1,
          () =>
            getOccupationProfile(id)
        ),
  };
}

function printMeasurements(): void {
  console.log("\nLOOKUP PERFORMANCE");

  console.table(
    Array.from(
      measurements.values()
    ).map((item) => ({
      Stage: item.name,
      Calls: item.calls,
      Inputs: item.inputCount,
      TotalMs: round(
        total(item.durations)
      ),
      AverageMs: round(
        average(item.durations)
      ),
      MedianMs: round(
        median(item.durations)
      ),
      MaximumMs: round(
        Math.max(0, ...item.durations)
      ),
      Failures: item.failures,
    }))
  );
}

async function loadFixture() {
  const buffer = await readFile(FIXTURE);

  const parseStart = performance.now();

  const parsed = await extractResumeText(
    buffer,
    path.basename(FIXTURE)
  );

  console.log(
    "PDF parsing: " +
      round(
        performance.now() - parseStart
      ) +
      " ms"
  );

  const preprocessStart = performance.now();

  const prepared = preprocessResume(parsed);

  console.log(
    "Preprocessing: " +
      round(
        performance.now() -
        preprocessStart
      ) +
      " ms"
  );

  return {
    parsed,
    prepared,
  };
}

async function profileLevel(
  fixture: Awaited<
    ReturnType<typeof loadFixture>
  >,
  level: CareerLevel
): Promise<void> {
  measurements.clear();

  console.log(
    "\n================================"
  );

  console.log(
    "CAREER LEVEL: " +
      level.toUpperCase()
  );

  console.log(
    "================================"
  );

  const qualityInput = {
    parsed: fixture.parsed,
    level,
    applyingTo: "IN" as const,
    role: null,
    jobAd: "",
  };

  const qualityBefore =
    await runScoring(qualityInput);

  const initialStart = performance.now();

  const reference =
    await analyzePreparedResumeSkills(
      fixture.prepared,
      level
    );

  const initialDuration =
    performance.now() - initialStart;

  assert.equal(
    reference.coverage.status,
    "complete",
    "Reference analysis is incomplete."
  );

  console.log(
    "Initial uninstrumented analysis: " +
      round(initialDuration) +
      " ms"
  );

  const durations: number[] = [];
  const reusedDurations: number[] = [];

  for (
    let index = 0;
    index < REPEATS;
    index++
  ) {
    const start = performance.now();

    const result =
      await analyzePreparedResumeSkills(
        fixture.prepared,
        level,
        createProfileOptions()
      );

    const duration =
      performance.now() - start;

    durations.push(duration);

    assert.deepEqual(
      result,
      reference,
      "Instrumented analysis changed the result."
    );

    console.log(
      "Full run " +
        (index + 1) +
        ": " +
        round(duration) +
        " ms"
    );
  }

  printMeasurements();

  const measuredLookupMs =
    Array.from(
      measurements.values()
    ).reduce(
      (sum, item) =>
        sum + total(item.durations),
      0
    );

  console.log("\nFULL ANALYSIS SUMMARY");

  console.log(
    "Average: " +
      round(average(durations)) +
      " ms"
  );

  console.log(
    "Median: " +
      round(median(durations)) +
      " ms"
  );

  console.log(
    "Total measured lookup time: " +
      round(measuredLookupMs) +
      " ms"
  );

  console.log(
    "Cumulative lookup time per full run: " +
      round(
        measuredLookupMs / REPEATS
      ) +
      " ms"
  );

  console.log(
    "Lookup durations include network and database waiting time."
  );

  console.log(
    "Concurrent lookup durations may overlap."
  );

  for (
    let index = 0;
    index < REPEATS;
    index++
  ) {
    const start = performance.now();

    const result =
      await analyzePreparedResumeSkills(
        fixture.prepared,
        level,
        {
          document:
            reference.detection.document,
        }
      );

    const duration =
      performance.now() - start;

    reusedDurations.push(duration);

    assert.deepEqual(
      result,
      reference,
      "Reused NLP changed the analysis result."
    );

    console.log(
      "Reused NLP run " +
        (index + 1) +
        ": " +
        round(duration) +
        " ms"
    );
  }

  const qualityAfter =
    await runScoring(qualityInput);

  assert.deepEqual(
    qualityAfter,
    qualityBefore,
    "ATS quality scoring changed."
  );

  console.log("\nRESULT VERIFICATION");

  console.log(
    "Quality score: " +
      qualityAfter.total
  );

  console.log(
    "Role confidence: " +
      reference.detection.confidence.status
  );

  console.log(
    "Primary occupation: " +
      (
        reference.detection.confidence
          .primaryRole?.occupation.title ??
        "Unresolved"
      )
  );

  console.log(
    "Recognized skills: " +
      reference.classification.skills.length
  );

  console.log(
    "Occupational assessment: " +
      reference.assessment.status
  );

  console.log(
    "Coverage: " +
      reference.coverage.status
  );

  console.log(
    "Role recommendations allowed: " +
      reference.coverage
        .allowRoleRecommendations
  );

  console.log(
    "Analysis fingerprint: " +
      fingerprint(reference)
  );

  console.log(
    "Quality fingerprint: " +
      fingerprint(qualityAfter)
  );

  console.log(
    "Average full analysis: " +
      round(average(durations)) +
      " ms"
  );

  console.log(
    "Average reused NLP analysis: " +
      round(average(reusedDurations)) +
      " ms"
  );

  console.log(
    "PASS - Full analysis repeatability"
  );

  console.log(
    "PASS - Reused NLP equivalence"
  );

  console.log(
    "PASS - Quality score unchanged"
  );
}

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - PERFORMANCE PROFILING\n"
  );

  verifyDevelopmentDatabase();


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

  try {
    const connectionStart =
      performance.now();

    await sql`SELECT 1`;

    console.log(
      "Initial database connection: " +
        round(
          performance.now() -
          connectionStart
        ) +
        " ms"
    );

    const pingDurations: number[] = [];

    for (
      let index = 0;
      index < 5;
      index++
    ) {
      const start = performance.now();

      await sql`SELECT 1`;

      pingDurations.push(
        performance.now() - start
      );
    }

    console.log(
      "Average database round trip: " +
        round(average(pingDurations)) +
        " ms"
    );

    console.log(
      "Median database round trip: " +
        round(median(pingDurations)) +
        " ms"
    );

    const fixture = await loadFixture();

    await profileLevel(
      fixture,
      "experienced"
    );

    await profileLevel(
      fixture,
      "fresher"
    );

    console.log(
      "\nPERFORMANCE PROFILING SUMMARY"
    );

    console.log(
      "Career levels tested: 2"
    );

    console.log(
      "Measured full runs: " +
        REPEATS * 2
    );

    console.log(
      "Measured reused NLP runs: " +
        REPEATS * 2
    );

    console.log(
      "Database writes: None requested"
    );

    console.log(
      "Status: SUCCESS"
    );
  } finally {
    await Promise.all([
      sql.end(),
      knowledgeSql.end(),
    ]);
  }
}

main().catch((error) => {
  console.error(
    "\nPERFORMANCE PROFILING FAILED"
  );

  console.error(error);

  process.exitCode = 1;
});