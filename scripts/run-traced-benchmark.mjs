import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync, execFileSync } from "node:child_process";

const ROOT = process.cwd();

const BENCHMARK = path.join(
  ROOT,
  "tests",
  "benchmark"
);

const RESULTS = path.join(
  BENCHMARK,
  "results"
);

function git(args) {
  return execFileSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    windowsHide: true,
  }).trim();
}

function sha256(filename) {
  return createHash("sha256")
    .update(fs.readFileSync(filename))
    .digest("hex");
}

function main() {
  const manifestPath = path.join(
    BENCHMARK,
    "manifest.json"
  );

  const manifest = JSON.parse(
    fs.readFileSync(manifestPath, "utf8")
  );

  const commit = git(["rev-parse", "HEAD"]);

  const workingTree = git([
    "status",
    "--porcelain",
  ]);

  const traceability = {
    version: "1.0.0",

    capturedAt: new Date().toISOString(),

    datasetVersion:
      manifest.datasetVersion ?? null,

    manifestVersion:
      manifest.version ?? null,

    manifestSha256:
      sha256(manifestPath),

    independentlyValidated:
      manifest.independentlyValidated === true,

    gitCommit: commit,

    gitBranch: git([
      "rev-parse",
      "--abbrev-ref",
      "HEAD",
    ]),

    workingTreeClean:
      workingTree.length === 0,

    nodeVersion: process.version,

    benchmarkRunnerSha256: sha256(
      path.join(
        ROOT,
        "scripts",
        "run-benchmark.ts"
      )
    ),

    databaseContentVerified: false,

    executionScope:
      "Internal scoring engine benchmark",
  };

  fs.mkdirSync(RESULTS, {
    recursive: true,
  });

  const existing = new Set(
    fs.readdirSync(RESULTS)
  );

  console.log(
    "\nPOSTING GLOBAL - TRACED BENCHMARK"
  );

  console.log(
    "Dataset version: " +
      traceability.datasetVersion
  );

  console.log(
    "Git commit: " +
      traceability.gitCommit
  );

  console.log(
    "Working tree clean: " +
      traceability.workingTreeClean
  );

  const execution = spawnSync(
    process.execPath,
    [
      "--env-file=.env.local",

      path.join(
        ROOT,
        "node_modules",
        "tsx",
        "dist",
        "cli.mjs"
      ),

      path.join(
        ROOT,
        "scripts",
        "run-benchmark.ts"
      ),

      ...process.argv.slice(2),
    ],
    {
      cwd: ROOT,
      stdio: "inherit",
      windowsHide: true,
    }
  );

  const created = fs
    .readdirSync(RESULTS)
    .filter(
      (filename) =>
        !existing.has(filename) &&
        /^(calibration|evaluation)-.*\.json$/
          .test(filename)
    );

  if (created.length !== 1) {
    throw new Error(
      "Expected exactly one new benchmark result."
    );
  }

  const filename = path.join(
    RESULTS,
    created[0]
  );

  const result = JSON.parse(
    fs.readFileSync(filename, "utf8")
  );

  const updated = {
    ...result,

    traceability: {
      ...traceability,

      capturedAfterExecution:
        new Date().toISOString(),

      gitCommitUnchanged:
        git(["rev-parse", "HEAD"]) === commit,

      manifestUnchanged:
        sha256(manifestPath) ===
        traceability.manifestSha256,

      runnerUnchanged:
        sha256(
          path.join(
            ROOT,
            "scripts",
            "run-benchmark.ts"
          )
        ) === traceability.benchmarkRunnerSha256,

      executionExitCode:
        execution.status,
    },
  };

  const temporary = filename + ".tmp";

  fs.writeFileSync(
    temporary,
    JSON.stringify(updated, null, 2),
    "utf8"
  );

  fs.renameSync(
    temporary,
    filename
  );

  console.log(
    "\nTraceability metadata saved."
  );

  console.log(
    "Result: " + filename
  );

  process.exitCode =
    execution.status === 0 &&
    !execution.error &&
    result.completed === true &&
    updated.traceability.gitCommitUnchanged &&
    updated.traceability.manifestUnchanged &&
    updated.traceability.runnerUnchanged
      ? 0
      : 1;
}

try {
  main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}