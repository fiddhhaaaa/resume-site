import fs from "node:fs";

const file = "src/app/admin/service-requests/page.tsx";

const original = fs.readFileSync(file, "utf8");
const source = original.replace(/\r\n/g, "\n");

const before = [
  '                <p className="max-w-[200px] break-all font-mono text-xs font-medium text-zinc-800">',
  "                  {row.public_reference}",
  "                </p>",
].join("\n");

const after = [
  "                <a",
  "                  href={`/admin/service-requests/${encodeURIComponent(row.id)}`}",
  '                  className="block max-w-[200px] break-all font-mono text-xs font-semibold text-primary hover:underline"',
  "                >",
  "                  {row.public_reference}",
  "                </a>",
  "",
  "                <a",
  "                  href={`/admin/service-requests/${encodeURIComponent(row.id)}`}",
  '                  className="mt-2 inline-block text-xs font-semibold text-primary hover:underline"',
  "                >",
  "                  View details",
  "                </a>",
].join("\n");

if (source.includes(after)) {
  console.log("PASS: Navigation already implemented.");
  process.exit(0);
}

const matches = source.split(before).length - 1;

if (matches !== 1) {
  console.error(
    `FAILED: Expected one matching reference cell, found ${matches}.`
  );

  process.exit(1);
}

const updated = source.replace(before, after);

fs.writeFileSync(
  file,
  original.includes("\r\n")
    ? updated.replace(/\n/g, "\r\n")
    : updated,
  "utf8"
);

console.log("PASS: Request reference is now clickable.");
console.log("PASS: View details link added.");
console.log("PASS: Existing listing logic preserved.");