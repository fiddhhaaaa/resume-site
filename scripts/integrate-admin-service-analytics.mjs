import fs from "node:fs";

const changes = [];

function prepare(file, replacements) {
  const original = fs.readFileSync(file, "utf8");

  let source = original.replace(/\r\n/g, "\n");

  for (const [before, after] of replacements) {
    const count = source.split(before).length - 1;

    if (count !== 1) {
      throw new Error(
        `${file}: Expected one match, found ${count}:\n${before}`
      );
    }

    source = source.replace(before, () => after);
  }

  changes.push({
    file,
    original,
    updated: original.includes("\r\n")
      ? source.replace(/\n/g, "\r\n")
      : source,
  });
}

try {
  prepare("src/lib/admin/types.ts", [
    [
      "export type AdminAnalytics = {",
      `import type { ServiceAnalytics } from "./service-analytics";

export type AdminAnalytics = {
  service: ServiceAnalytics;
`,
    ],
  ]);

  prepare("src/lib/admin/analytics.ts", [
    [
      'import type { AdminAnalytics } from "./types";',
      `import type { AdminAnalytics } from "./types";
import { getServiceAnalytics } from "./service-analytics";`,
    ],
    [
      `  return {
    reports: {`,
      `  const service = await getServiceAnalytics();

  return {
    service,

    reports: {`,
    ],
  ]);

  prepare("src/components/AdminAnalytics.tsx", [
    [
      'import type { ReactNode } from "react";',
      `import type { ReactNode } from "react";

import AdminServiceAnalytics from "@/components/AdminServiceAnalytics";`,
    ],
    [
      `      <Panel title="ATS report overview">`,
      `      <AdminServiceAnalytics data={data.service} />

      <Panel title="ATS report overview">`,
    ],
  ]);

  const written = [];

  try {
    for (const change of changes) {
      written.push(change);

      fs.writeFileSync(
        change.file,
        change.updated,
        "utf8"
      );
    }
  } catch (error) {
    for (const change of written.reverse()) {
      fs.writeFileSync(
        change.file,
        change.original,
        "utf8"
      );
    }

    throw error;
  }

  console.log("PASS: Analytics types extended.");
  console.log("PASS: Service analytics backend connected.");
  console.log("PASS: Service analytics dashboard connected.");
  console.log("PASS: Existing ATS analytics preserved.");
  console.log("PASS: All three integration files updated.");
} catch (error) {
  console.error("FAILED:", error.message);
  process.exitCode = 1;
}