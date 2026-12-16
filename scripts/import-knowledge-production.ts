import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import postgres from "postgres";

const PRODUCTION_HOST =
  "ep-small-lab-bbas4mhf-pooler.c-15.us-east-1.aws.neon.tech";

const DATA_DIRECTORY = path.join(
  process.cwd(),
  "data",
  "processed",
  "knowledge"
);

const BATCH_SIZE = 500;

const TABLES = [
  "sources",
  "occupations",
  "occupation_aliases",
  "skills",
  "skill_aliases",
  "groups",
  "occupation_skills",
  "tasks",
  "ratings",
  "hierarchy",
] as const;

type TableName = (typeof TABLES)[number];

type DataRow = Record<string, postgres.JSONValue>;

type ManifestEntry = {
  file: string;
  records: number;
  sha256: string;
};

type Manifest = {
  schemaVersion: number;
  sources: string[];
  tables: Record<TableName, ManifestEntry>;
  diagnostics: Record<string, number>;
};

const COLUMNS: Record<TableName, string[]> = {
  sources: [
    "id",
    "source_name",
    "source_version",
    "source_url",
    "license_name",
    "license_url",
    "attribution",
    "geographic_scope",
    "checksum",
    "metadata",
  ],

  occupations: [
    "id",
    "source_id",
    "external_id",
    "title",
    "normalized_title",
    "description",
    "classification_code",
    "isco_group",
    "status",
    "metadata",
  ],

  occupation_aliases: [
    "occupation_id",
    "alias",
    "normalized_alias",
    "alias_type",
    "metadata",
  ],

  skills: [
    "id",
    "source_id",
    "external_id",
    "label",
    "normalized_label",
    "skill_type",
    "reuse_level",
    "description",
    "status",
    "metadata",
  ],

  skill_aliases: [
    "skill_id",
    "alias",
    "normalized_alias",
    "alias_type",
    "metadata",
  ],

  groups: [
    "id",
    "source_id",
    "external_id",
    "group_type",
    "label",
    "code",
    "description",
    "metadata",
  ],

  occupation_skills: [
    "occupation_id",
    "skill_id",
    "source_id",
    "relation_type",
    "metadata",
  ],

  tasks: [
    "id",
    "occupation_id",
    "source_id",
    "external_id",
    "task_text",
    "task_type",
    "metadata",
  ],

  ratings: [
    "id",
    "occupation_id",
    "source_id",
    "skill_id",
    "domain",
    "element_id",
    "element_name",
    "scale_id",
    "scale_name",
    "category",
    "data_value",
    "scale_min",
    "scale_max",
    "sample_size",
    "suppressed",
    "not_relevant",
    "metadata",
  ],

  hierarchy: [
    "source_id",
    "child_id",
    "child_type",
    "parent_id",
    "parent_type",
    "relation_type",
    "metadata",
  ],
};

function getProductionDatabaseUrl(): string {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("DATABASE_URL is missing.");
  }

  if (new URL(databaseUrl).hostname !== PRODUCTION_HOST) {
    throw new Error(
      "Import is restricted to the production database."
    );
  }

  return databaseUrl;
}

async function loadManifest(): Promise<Manifest> {
  const filename = path.join(
    DATA_DIRECTORY,
    "manifest.json"
  );

  const manifest = JSON.parse(
    await readFile(filename, "utf8")
  ) as Manifest;

  if (manifest.schemaVersion !== 1) {
    throw new Error("Unsupported manifest version.");
  }

  if (
    manifest.sources.length !== 2 ||
    !manifest.sources.includes("esco-1.2.1") ||
    !manifest.sources.includes("onet-31.0")
  ) {
    throw new Error("Unexpected dataset sources.");
  }

  for (const table of TABLES) {
    const entry = manifest.tables[table];

    if (
      !entry ||
      entry.file !== `${table}.jsonl` ||
      !Number.isSafeInteger(entry.records) ||
      entry.records <= 0 ||
      !/^[a-f0-9]{64}$/.test(entry.sha256)
    ) {
      throw new Error(
        `Invalid manifest entry: ${table}`
      );
    }

    const hash = createHash("sha256");

    const stream = createReadStream(
      path.join(DATA_DIRECTORY, entry.file)
    );

    for await (const chunk of stream) {
      hash.update(chunk);
    }

    if (hash.digest("hex") !== entry.sha256) {
      throw new Error(
        `Dataset checksum mismatch: ${table}`
      );
    }

    console.log(
      `PASS - ${table} checksum verified`
    );
  }

  return manifest;
}

function validateRow(
  table: TableName,
  value: unknown
): DataRow {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    throw new Error(`Invalid ${table} record.`);
  }

  const row = value as DataRow;

  const expected = COLUMNS[table];
  const actual = Object.keys(row);

  if (
    actual.length !== expected.length ||
    expected.some(
      (column) => !Object.hasOwn(row, column)
    )
  ) {
    throw new Error(
      `Unexpected record columns: ${table}`
    );
  }

  return row;
}

async function main(): Promise<void> {
  console.log(
    "\nPOSTING GLOBAL - KNOWLEDGE DATABASE IMPORT\n"
  );

  const databaseUrl = getProductionDatabaseUrl();

  console.log(
    "PASS - Production database safety check"
  );

  const manifest = await loadManifest();

  const sql = postgres(databaseUrl, {
    ssl: "require",
    prepare: false,
    max: 1,
    idle_timeout: 20,
  });

  let totalImported = 0;

  try {
    await sql.begin(async (tx) => {
      await tx`
        SET LOCAL statement_timeout = '120s'
      `;

      await tx`
        SET LOCAL lock_timeout = '10s'
      `;

      // Prevent two importers from running simultaneously.
      await tx`
        SELECT pg_advisory_xact_lock(
          hashtextextended(
            'posting-global-knowledge-import',
            0::bigint
          )
        )
      `;

      // This initial importer deliberately refuses to
      // overwrite or delete previously imported data.
      for (const table of TABLES) {
        const result = await tx<{
          count: number;
        }[]>`
          SELECT COUNT(*)::int AS count
          FROM ${tx("knowledge")}.${tx(table)}
        `;

        if (result[0].count !== 0) {
          throw new Error(
            `knowledge.${table} is not empty. ` +
              "Import stopped to protect existing data."
          );
        }
      }

      for (const table of TABLES) {
        const entry = manifest.tables[table];

        const filename = path.join(
          DATA_DIRECTORY,
          entry.file
        );

        const lines = createInterface({
          input: createReadStream(filename, {
            encoding: "utf8",
          }),
          crlfDelay: Infinity,
        });

        let batch: DataRow[] = [];
        let imported = 0;

        async function flush(): Promise<void> {
          if (batch.length === 0) {
            return;
          }

          const columns = COLUMNS[table];

          await tx`
            INSERT INTO
              ${tx("knowledge")}.${tx(table)}
              (${tx(columns)})
            SELECT ${tx(columns)}
            FROM jsonb_populate_recordset(
              NULL::${tx("knowledge")}.${tx(table)},
              ${tx.json(batch)}::jsonb
            )
          `;

          imported += batch.length;
          if (imported % 5000 === 0 || imported === entry.records) {
            console.log(table, imported, entry.records, Math.round(100 * (totalImported + imported) / 739703));
          }
          batch = [];
        }

        for await (const line of lines) {
          if (!line.trim()) {
            continue;
          }

          const row = validateRow(
            table,
            JSON.parse(line)
          );

          batch.push(row);

          if (batch.length >= BATCH_SIZE) {
            await flush();
          }
        }

        await flush();

        if (imported !== entry.records) {
          throw new Error(
            `Import count mismatch: ${table}`
          );
        }

        const verified = await tx<{
          count: number;
        }[]>`
          SELECT COUNT(*)::int AS count
          FROM ${tx("knowledge")}.${tx(table)}
        `;

        if (verified[0].count !== entry.records) {
          throw new Error(
            `Database count mismatch: ${table}`
          );
        }

        totalImported += imported;

        console.log(
          `PASS - ${table}: ` +
            `${imported.toLocaleString()} records`
        );
      }

      const orphanHierarchy = await tx<{
        count: number;
      }[]>`
        WITH entities AS (
          SELECT id, 'occupation' AS entity_type
          FROM knowledge.occupations

          UNION ALL

          SELECT id, 'skill' AS entity_type
          FROM knowledge.skills

          UNION ALL

          SELECT id, 'group' AS entity_type
          FROM knowledge.groups
        )
        SELECT COUNT(*)::int AS count
        FROM knowledge.hierarchy h
        LEFT JOIN entities child
          ON child.id = h.child_id
          AND child.entity_type = h.child_type
        LEFT JOIN entities parent
          ON parent.id = h.parent_id
          AND parent.entity_type = h.parent_type
        WHERE child.id IS NULL
           OR parent.id IS NULL
      `;

      if (orphanHierarchy[0].count !== 0) {
        throw new Error(
          "Unresolved hierarchy references detected."
        );
      }

      console.log(
        "PASS - Hierarchy reference integrity"
      );
    });

    console.log(
      "\n========================================"
    );

    console.log("KNOWLEDGE IMPORT SUMMARY");

    console.log(
      `Tables imported: ${TABLES.length}`
    );

    console.log(
      `Total records: ${totalImported.toLocaleString()}`
    );

    console.log("Status: SUCCESS");

    console.log(
      "========================================\n"
    );

    console.log(
      "Existing resume scoring data was not modified."
    );
  } finally {
    await sql.end();
  }
}

main().catch((error: unknown) => {
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error
      ? String(error.code)
      : "unclassified";

  console.error(
    `\nKnowledge import failed (${code}).`
  );

  if (
    error instanceof Error &&
    code === "unclassified"
  ) {
    console.error(error.message);
  }

  console.error(
    "Any uncommitted import transaction is rolled back."
  );

  process.exitCode = 1;
});
