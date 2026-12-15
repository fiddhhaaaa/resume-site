import fs from "node:fs";

const uploadPath = "src/components/UploadBox.tsx";
const gatePath = "src/components/WhatsAppReportGate.tsx";
const resultsPath = "src/components/ResultsView.tsx";

function read(file) {
  return fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
}

function replaceOnce(source, before, after, label) {
  const parts = source.split(before);

  if (parts.length !== 2) {
    throw new Error(
      "Expected exactly one match: " + label
    );
  }

  console.log("PASS: " + label);

  return parts[0] + after + parts[1];
}

let upload = read(uploadPath);
let gate = read(gatePath);
let results = read(resultsPath);

// 1. Use the WhatsApp component directly.

upload = replaceOnce(
  upload,
  'import EmailGate from "./EmailGate";',
  'import WhatsAppReportGate from "./WhatsAppReportGate";',
  "WhatsApp component import"
);

upload = replaceOnce(
  upload,
  "<EmailGate claimId={claimId} />",
  "<WhatsAppReportGate claimId={claimId} />",
  "WhatsApp component rendering"
);

// 2. Add session persistence helpers.

upload = replaceOnce(
  upload,
  'const ALLOWED = [".pdf"];',
  `const ALLOWED = [".pdf"];

const RESULT_STORAGE_KEY =
  "postingglobal:ats-preview:v1";

const RESULT_STORAGE_TTL =
  24 * 60 * 60 * 1000;

type SavedPreview = {
  result: CheckResult;
  claimId: string;
  lockedIssueCount: number;
  savedAt: number;
};

function clearSavedPreview() {
  try {
    sessionStorage.removeItem(
      RESULT_STORAGE_KEY
    );
  } catch {
    // Storage may be unavailable.
  }
}

function savePreview(preview: SavedPreview) {
  try {
    sessionStorage.setItem(
      RESULT_STORAGE_KEY,
      JSON.stringify(preview)
    );
  } catch {
    // The current result remains usable.
  }
}

function readSavedPreview(): SavedPreview | null {
  try {
    const raw = sessionStorage.getItem(
      RESULT_STORAGE_KEY
    );

    if (!raw) return null;

    const saved = JSON.parse(raw);
    const now = Date.now();

    if (
      !saved ||
      typeof saved !== "object" ||
      typeof saved.savedAt !== "number" ||
      !Number.isFinite(saved.savedAt) ||
      saved.savedAt > now ||
      now - saved.savedAt >= RESULT_STORAGE_TTL ||
      typeof saved.claimId !== "string" ||
      !/^[A-Za-z0-9_-]{32}$/.test(saved.claimId) ||
      !Number.isInteger(saved.lockedIssueCount) ||
      saved.lockedIssueCount < 0 ||
      saved.lockedIssueCount > 2 ||
      !saved.result ||
      typeof saved.result !== "object" ||
      !Array.isArray(saved.result.topIssues)
    ) {
      clearSavedPreview();
      return null;
    }

    return saved as SavedPreview;
  } catch {
    clearSavedPreview();
    return null;
  }
}`,
  "Session persistence helpers"
);

// 3. Restore the result after navigation.

upload = replaceOnce(
  upload,
  "  const ready = Boolean(file && level && applyingTo);",
  `  const [restoring, setRestoring] = useState(true);

  const ready = Boolean(file && level && applyingTo);

  useEffect(() => {
    const saved = readSavedPreview();

    if (saved) {
      setResult(saved.result);
      setClaimId(saved.claimId);
      setLockedIssueCount(
        saved.lockedIssueCount
      );
    }

    setRestoring(false);
  }, []);`,
  "Restore saved ATS result"
);

// 4. Clear the saved result when resetting.

upload = replaceOnce(
  upload,
  "  function reset() {\n    setStep(1);",
  `  function reset() {
    clearSavedPreview();
    setStep(1);`,
  "Clear saved result on reset"
);

// 5. Remove old results before a new analysis.

upload = replaceOnce(
  upload,
  "    setLoading(true);\n    setError(\"\");",
  `    clearSavedPreview();
    setLoading(true);
    setError("");`,
  "Clear previous analysis"
);

// 6. Save the successful ATS preview.

upload = replaceOnce(
  upload,
  "      setResult(data.result as CheckResult);",
  `      if (
        !data.result ||
        typeof data.result !== "object" ||
        !Array.isArray(data.result.topIssues)
      ) {
        throw new Error(
          "Unable to display your resume analysis."
        );
      }

      const nextResult =
        data.result as CheckResult;

      const nextClaimId =
        typeof data.claimId === "string" &&
        /^[A-Za-z0-9_-]{32}$/.test(data.claimId)
          ? data.claimId
          : null;

      const nextLockedCount =
        typeof data.lockedIssueCount === "number" &&
        Number.isFinite(data.lockedIssueCount)
          ? Math.min(
              2,
              Math.max(
                0,
                Math.floor(data.lockedIssueCount)
              )
            )
          : 0;

      setClaimId(nextClaimId);
      setLockedIssueCount(nextLockedCount);
      setResult(nextResult);

      if (nextClaimId) {
        savePreview({
          result: nextResult,
          claimId: nextClaimId,
          lockedIssueCount: nextLockedCount,
          savedAt: Date.now(),
        });
      }`,
  "Save successful ATS preview"
);

// 7. Avoid flashing the upload wizard during restoration.

upload = replaceOnce(
  upload,
  "      {!result && (",
  `      {restoring && (
        <div
          role="status"
          className="premium-card p-8 text-center"
        >
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-purple-200 border-t-primary" />

          <p className="mt-4 text-sm text-zinc-500">
            Loading your resume checker...
          </p>
        </div>
      )}

      {!restoring && !result && (`,
  "Restore loading state"
);

upload = replaceOnce(
  upload,
  "{/* ATS RESULTS AND EMAIL GATE */}",
  "{/* ATS RESULTS AND WHATSAPP GATE */}",
  "Update results comment"
);

// 8. Remove automatic same-tab navigation.

gate = replaceOnce(
  gate,
  `      // Open WhatsApp in the current tab.
      //
      // Avoid asynchronous popup windows
      // that browsers may block.
      //
      // The customer must manually send
      // the prefilled message.

      window.location.assign(
        data.whatsappUrl
      );`,
  `      // Keep the ATS results page open.
      // The customer opens WhatsApp using
      // the ready-state link below.`,
  "Remove same-tab WhatsApp redirect"
);

// 9. Open WhatsApp in a separate tab.

gate = replaceOnce(
  gate,
  '              rel="noreferrer"',
  `              target="_blank"
              rel="noopener noreferrer"`,
  "Open WhatsApp in separate tab"
);

gate = replaceOnce(
  gate,
  `              If WhatsApp did not open
              automatically, use the button above.`,
  `              WhatsApp opens separately.
              Your resume score will remain
              available on this page.`,
  "Update WhatsApp instructions"
);

// 10. Correct outdated email wording.

results = replaceOnce(
  results,
  "with the free email report.",
  "with the free WhatsApp report.",
  "Replace outdated email wording"
);

results = replaceOnce(
  results,
  "{/* EXISTING EMAIL REPORT FORM */}",
  "{/* WHATSAPP REPORT REQUEST */}",
  "Update report form comment"
);

// Write only after every replacement succeeds.

fs.writeFileSync(uploadPath, upload, "utf8");
fs.writeFileSync(gatePath, gate, "utf8");
fs.writeFileSync(resultsPath, results, "utf8");

console.log("");
console.log("==============================");
console.log("ATS RESULT PERSISTENCE UPDATED");
console.log("==============================");
console.log("Updated files:");
console.log(uploadPath);
console.log(gatePath);
console.log(resultsPath);