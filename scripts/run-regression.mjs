import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { performance } from "node:perf_hooks";

const ROOT = process.cwd();
const SCRIPTS = path.join(ROOT, "scripts");

const TSX = path.join(
  ROOT,
  "node_modules",
  "tsx",
  "dist",
  "cli.mjs"
);

const TIMEOUT_MS = 180000;

const OFFLINE_SUITES = new Set([
  "test-admin-analytics.ts",
  "test-admin-auth.ts",

  "test-cache-approved-text.ts",
  "test-cache-foundation.ts",
  "test-cache-payload-schema.ts",
  "test-cache-relevance-text.ts",

  "test-fresher-confidence.ts",

  "test-manipulation-foundation.ts",
  "test-manipulation-integrity.ts",
  "test-manipulation-repetition.ts",

  "test-nlp-foundation.ts",
  "test-nlp-context.ts",
  "test-nlp-document.ts",
  "test-nlp-phrases.ts",

  "test-parser.ts",
  "test-physical-lines.ts",
  "test-physical-mutations.ts",
  "test-physical-safeguards.ts",

  "test-preprocessing.ts",
  "test-preprocessing-integration.ts",

  "test-quality-foundation.ts",
  "test-quality-modules.ts",
  "test-quality-integration.ts",

  "test-reading-order.ts",

  "test-relevance-foundation.ts",
  "test-relevance-scoring.ts",
  "test-relevance-recommendations.ts",

  "test-report-dashboard.ts",
  "test-report-email.ts",
  "test-report-presentation.ts",

  "test-role-candidates.ts",
  "test-role-confidence.ts",
  "test-role-foundation.ts",
  "test-role-ranking.ts",

  "test-scoring.ts",

  "test-shared-header.ts",
  "test-shared-header-mutations.ts",

  "test-skill-classification.ts",
  "test-skill-hierarchy.ts",
  "test-skill-importance.ts",

  "test-structure.ts",
  "test-structure-integration.ts",
]);

function readCount(output, label) {
  const pattern = new RegExp(
    "^\\s*" + label + "\\s*:\\s*(\\d+)\\s*$",
    "gim"
  );

  const matches = Array.from(
    output.matchAll(pattern)
  );

  if (matches.length === 0) {
    return null;
  }

  return Number(
    matches[matches.length - 1][1]
  );
}

function getTestCounts(output) {
  const total =
    readCount(output, "Total tests") ??
    readCount(output, "Total");

  const passed = readCount(output, "Passed");
  const failed = readCount(output, "Failed");

  if (
    total === null ||
    passed === null ||
    failed === null ||
    total !== passed + failed
  ) {
    return null;
  }

  return {
    total,
    passed,
    failed,
  };
}

function formatDuration(ms) {
  return (ms / 1000).toFixed(2) + "s";
}

function runSuite(file) {
  const start = performance.now();

  const env = {
    ...process.env,
  };

  const blockedEnvironment = [
    "DATABASE_URL",
    "DATABASE_URL_UNPOOLED",
    "DIRECT_URL",
    "POSTGRES_URL",
    "POSTGRES_URL_NON_POOLING",
    "RESEND_API_KEY",
    "RAZORPAY_KEY_ID",
    "RAZORPAY_KEY_SECRET",
    "CRON_SECRET",
    "TURNSTILE_SECRET_KEY",
    "ADMIN_USER",
    "ADMIN_PASSWORD",
    "NODE_OPTIONS",
  ];

  for (const key of blockedEnvironment) {
    delete env[key];
  }

  const result = spawnSync(
    process.execPath,
    [
      TSX,
      path.join(SCRIPTS, file),
    ],
    {
      cwd: ROOT,
      env,
      encoding: "utf8",
      timeout: TIMEOUT_MS,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
    }
  );

  const duration = performance.now() - start;

  const output = [
    result.stdout || "",
    result.stderr || "",
    result.error?.message || "",
  ].join("\n");

  const counts = getTestCounts(output);

  const failureMarker =
    /^\s*(?:FAIL(?:ED)?[ \t]*-[ \t]*|FAIL[ \t]*:[ \t]*|Failed[ \t]*:[ \t]*[1-9]\d*\b|Status[ \t]*:[ \t]*(?:FAILURE|FAILED|ERROR)\b)/im
      .test(output);

  const success =
    result.status === 0 &&
    !result.error &&
    !failureMarker &&
    (counts === null || counts.failed === 0);

  return {
    file,
    success,
    exitCode: result.status,
    duration,
    counts,
    output,
  };
}

function main() {
  if (!fs.existsSync(TSX)) {
    console.error(
      "Local tsx installation was not found."
    );

    process.exitCode = 1;
    return;
  }

  const files = fs
    .readdirSync(SCRIPTS)
    .filter((file) =>
      /^test-.*\.ts$/.test(file)
    )
    .sort();

  const selected = files.filter((file) =>
    OFFLINE_SUITES.has(file)
  );

  const deferred = files.filter((file) =>
    !OFFLINE_SUITES.has(file)
  );

  const missing = Array.from(
    OFFLINE_SUITES
  ).filter((file) =>
    !files.includes(file)
  );

  console.log("");
  console.log(
    "POSTING GLOBAL - OFFLINE REGRESSION"
  );
  console.log("========================================");
  console.log("Discovered suites: " + files.length);
  console.log("Selected suites: " + selected.length);
  console.log("Deferred suites: " + deferred.length);
  console.log("Missing suites: " + missing.length);
  console.log("========================================");
  console.log("");

  if (missing.length > 0) {
    console.error(
      "Expected test files are missing:"
    );

    for (const file of missing) {
      console.error(" - " + file);
    }

    process.exitCode = 1;
    return;
  }

  if (selected.length === 0) {
    console.error("No test suites selected.");
    process.exitCode = 1;
    return;
  }

  const results = [];
  const start = performance.now();

  for (let i = 0; i < selected.length; i++) {
    const file = selected[i];

    console.log(
      "[" +
        (i + 1) +
        "/" +
        selected.length +
        "] Running " +
        file
    );

    const result = runSuite(file);

    results.push(result);

    console.log(
      (result.success ? "PASS" : "FAIL") +
        " - " +
        file +
        " (" +
        formatDuration(result.duration) +
        ")"
    );

    if (result.counts) {
      console.log(
        "Tests: " +
          result.counts.passed +
          "/" +
          result.counts.total
      );
    } else {
      console.log(
        "Individual test count unavailable."
      );
    }

    if (!result.success) {
      console.log(result.output);
    }

    console.log("");
  }

  const duration = performance.now() - start;

  const passedSuites = results.filter(
    (result) => result.success
  );

  const failedSuites = results.filter(
    (result) => !result.success
  );

  const countedSuites = results.filter(
    (result) => result.counts !== null
  );

  const totals = countedSuites.reduce(
    (sum, result) => ({
      total: sum.total + result.counts.total,
      passed: sum.passed + result.counts.passed,
      failed: sum.failed + result.counts.failed,
    }),
    {
      total: 0,
      passed: 0,
      failed: 0,
    }
  );

  const summary = {
    generatedAt: new Date().toISOString(),
    discoveredSuites: files.length,
    executedSuites: results.length,
    passedSuites: passedSuites.length,
    failedSuites: failedSuites.length,
    deferredSuites: deferred.length,
    countedSuites: countedSuites.length,
    uncountedSuites:
      results.length - countedSuites.length,
    countedTests: totals,
    durationSeconds: Number(
      (duration / 1000).toFixed(2)
    ),
    failedFiles: failedSuites.map(
      (result) => result.file
    ),
    deferredFiles: deferred,
    status:
      failedSuites.length === 0
        ? "SUCCESS"
        : "FAILURE",
  };

  const outputDirectory = path.join(
    ROOT,
    ".next",
    "regression"
  );

  fs.mkdirSync(outputDirectory, {
    recursive: true,
  });

  const log = results
    .map((result) => [
      "========================================",
      result.file,
      "Status: " +
        (result.success ? "PASS" : "FAIL"),
      "Duration: " +
        formatDuration(result.duration),
      "========================================",
      result.output,
    ].join("\n"))
    .join("\n\n");

  fs.writeFileSync(
    path.join(outputDirectory, "offline.log"),
    log,
    "utf8"
  );

  fs.writeFileSync(
    path.join(outputDirectory, "offline.json"),
    JSON.stringify(summary, null, 2),
    "utf8"
  );

  console.log("========================================");
  console.log("REGRESSION SUMMARY");
  console.log("========================================");
  console.log("Discovered suites: " + files.length);
  console.log("Executed suites: " + results.length);
  console.log("Passed suites: " + passedSuites.length);
  console.log("Failed suites: " + failedSuites.length);
  console.log("Deferred suites: " + deferred.length);
  console.log("Suites with counts: " + countedSuites.length);
  console.log(
    "Suites without counts: " +
      summary.uncountedSuites
  );
  console.log("Counted tests: " + totals.total);
  console.log("Counted passed: " + totals.passed);
  console.log("Counted failed: " + totals.failed);
  console.log(
    "Execution time: " +
      formatDuration(duration)
  );
  console.log("Status: " + summary.status);
  console.log("========================================");

  if (failedSuites.length > 0) {
    console.log("");
    console.log("FAILED SUITES:");

    for (const result of failedSuites) {
      console.log(" - " + result.file);
    }
  }

  console.log("");
  console.log("DEFERRED SUITES:");

  for (const file of deferred) {
    console.log(" - " + file);
  }

  console.log("");
  console.log(
    "Detailed log: .next/regression/offline.log"
  );

  console.log(
    "JSON summary: .next/regression/offline.json"
  );

  process.exitCode =
    failedSuites.length === 0 ? 0 : 1;
}

main();