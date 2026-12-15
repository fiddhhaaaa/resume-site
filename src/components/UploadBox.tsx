"use client";

import { useEffect, useRef, useState } from "react";
import type { Level, Market } from "@/lib/types";
import type { CheckResult } from "@/lib/scoring/types";
import ResultsView from "./ResultsView";
import WhatsAppReportGate from "./WhatsAppReportGate";

const MAX_BYTES = 4 * 1024 * 1024;
const ALLOWED = [".pdf"];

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
}

const PDF_REQUIRED_MESSAGE =
  "Please upload a text-based PDF. If your resume is a Word document, save it as a PDF before uploading.";

const STEPS = [
  "Upload resume",
  "Career profile",
  "Review & analyze",
];

type IconName =
  | "upload"
  | "file"
  | "check"
  | "arrow"
  | "back"
  | "graduate"
  | "briefcase"
  | "lock"
  | "sparkles"
  | "close"
  | "scan"
  | "plus"
  | "minus";

function Icon({
  name,
  className = "h-5 w-5",
}: {
  name: IconName;
  className?: string;
}) {
  const paths: Record<IconName, React.ReactNode> = {
    upload: (
      <>
        <path d="M12 16V4" />
        <path d="m7 9 5-5 5 5" />
        <path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
      </>
    ),
    file: (
      <>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
        <path d="M14 2v6h6M8 13h8M8 17h8" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    arrow: <path d="M5 12h14m-7-7 7 7-7 7" />,
    back: <path d="M19 12H5m7-7-7 7 7 7" />,
    graduate: (
      <>
        <path d="m2 10 10-5 10 5-10 5Z" />
        <path d="M6 12v5c3 3 9 3 12 0v-5M22 10v6" />
      </>
    ),
    briefcase: (
      <>
        <rect x="3" y="7" width="18" height="14" rx="2" />
        <path d="M8 7V4h8v3M3 12h18M10 12v3h4v-3" />
      </>
    ),
    lock: (
      <>
        <rect x="5" y="10" width="14" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
      </>
    ),
    sparkles: (
      <>
        <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z" />
        <path d="M5 2v4M3 4h4M20 18v4M18 20h4" />
      </>
    ),
    close: <path d="m6 6 12 12M18 6 6 18" />,
    scan: (
      <>
        <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3M21 16v3a2 2 0 0 1-2 2h-3M3 12h18" />
      </>
    ),
    plus: <path d="M12 5v14m-7-7h14" />,
    minus: <path d="M5 12h14" />,
  };

  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

function SelectionCard<T extends string>({
  value,
  selected,
  title,
  description,
  icon,
  onChange,
}: {
  value: T;
  selected: boolean;
  title: string;
  description: string;
  icon: React.ReactNode;
  onChange: (value: T) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onChange(value)}
      className={
        "career-option " +
        (selected ? "is-selected" : "")
      }
    >
      <span className="career-icon">
        {icon}
      </span>

      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-zinc-900 sm:text-base">
          {title}
        </span>

        <span className="mt-1 block text-xs leading-relaxed text-zinc-500 sm:text-sm">
          {description}
        </span>
      </span>

      <span
        className={
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-all " +
          (selected
            ? "border-primary bg-primary text-white"
            : "border-zinc-200 bg-white")
        }
      >
        {selected && (
          <Icon name="check" className="h-4 w-4" />
        )}
      </span>
    </button>
  );
}

export default function UploadBox() {
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const wizardRef = useRef<HTMLDivElement>(null);

  const [step, setStep] = useState(1);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  const [level, setLevel] = useState<Level | null>(null);

  const [applyingTo, setApplyingTo] =
    useState<Market | null>(null);

  const [loading, setLoading] = useState(false);

  const [result, setResult] =
    useState<CheckResult | null>(null);

  const [claimId, setClaimId] =
    useState<string | null>(null);

  const [lockedIssueCount, setLockedIssueCount] =
    useState(0);

  const [restoring, setRestoring] = useState(true);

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
  }, []);

  useEffect(() => {
    if (result) {
      resultRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }, [result]);

  function goToStep(nextStep: number) {
    setError("");
    setStep(nextStep);

    wizardRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  function reset() {
    clearSavedPreview();
    setStep(1);
    setResult(null);
    setFile(null);
    setError("");
    setClaimId(null);
    setLockedIssueCount(0);
    setLevel(null);
    setApplyingTo(null);

    if (inputRef.current) {
      inputRef.current.value = "";
    }

    wizardRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  function removeFile() {
    setFile(null);
    setError("");

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  function pick(selectedFile: File | undefined) {
    if (!selectedFile) return;

    const okType = ALLOWED.some((extension) =>
      selectedFile.name
        .toLowerCase()
        .endsWith(extension)
    );

    if (!okType) {
      setFile(null);
      setError(PDF_REQUIRED_MESSAGE);
      return;
    }

    if (selectedFile.size === 0) {
      setFile(null);
      setError(
        "This file is empty. Please choose another resume."
      );
      return;
    }

    if (selectedFile.size > MAX_BYTES) {
      setFile(null);
      setError(
        "That file is too large. The maximum size is 4 MB."
      );
      return;
    }

    setError("");
    setFile(selectedFile);
  }

  function formatFileSize(bytes: number) {
    if (bytes >= 1024 * 1024) {
      return (
        (bytes / (1024 * 1024)).toFixed(2) +
        " MB"
      );
    }

    return (bytes / 1024).toFixed(1) + " KB";
  }

  async function handleCheck() {
    if (!file || !level || !applyingTo || loading) {
      return;
    }

    clearSavedPreview();
    setLoading(true);
    setError("");
    setResult(null);
    setClaimId(null);
    setLockedIssueCount(0);

    try {
      const body = new FormData();

      body.append("file", file);
      body.append("level", level);
      body.append("applyingTo", applyingTo);

      const res = await fetch("/api/check", {
        method: "POST",
        body,
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(
          data.error ?? "Something went wrong."
        );
      }

      setClaimId(
        typeof data.claimId === "string"
          ? data.claimId
          : null
      );

      setLockedIssueCount(
        typeof data.lockedIssueCount === "number"
          ? Math.min(
              2,
              Math.max(
                0,
                Math.floor(data.lockedIssueCount)
              )
            )
          : 0
      );

      if (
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
      }
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      id="check"
      ref={wizardRef}
      className={
        "mx-auto w-full min-w-0 scroll-mt-28 " +
        (result ? "max-w-6xl" : "max-w-3xl")
      }
    >
      {restoring && (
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

      {!restoring && !result && (
        <div className="premium-card mx-auto w-full max-w-3xl overflow-hidden">

          {/* WIZARD HEADER */}
          <div className="border-b border-zinc-100 bg-white p-5 sm:p-8">

            <div className="flex items-center gap-4">

              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-purple-100 text-primary sm:h-14 sm:w-14">
                <Icon
                  name="scan"
                  className="h-6 w-6"
                />
              </div>

              <div className="min-w-0 flex-1">
                <h3 className="text-lg font-bold text-zinc-900 sm:text-xl">
                  Resume analysis
                </h3>

                <p className="mt-1 text-xs text-zinc-500 sm:text-sm">
                  Your next career move starts here.
                </p>
              </div>

              <span className="shrink-0 rounded-full bg-lavender px-3 py-2 text-[10px] font-bold tracking-wide text-primary sm:text-xs">
                STEP {step} OF 3
              </span>
            </div>

            {/* PROGRESS BAR */}
            <div
              className="mt-7 grid grid-cols-3 gap-2"
              aria-label={"Step " + step + " of 3"}
            >
              {STEPS.map((label, index) => (
                <div key={label}>

                  <div
                    className={
                      "h-1.5 rounded-full transition-all duration-500 " +
                      (index + 1 <= step
                        ? "bg-primary"
                        : "bg-purple-100")
                    }
                  />

                  <p
                    className={
                      "mt-3 text-[10px] font-medium sm:text-xs " +
                      (index + 1 === step
                        ? "text-primary"
                        : "text-zinc-400")
                    }
                  >
                    {label}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* WIZARD BODY */}
          <div className="p-5 text-left sm:p-8">

            {/* STEP 1: UPLOAD */}
            {step === 1 && (
              <div className="animate-fade-up">

                <h3 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
                  First, let&apos;s see your resume.
                </h3>

                <p className="mt-3 text-sm leading-relaxed text-zinc-500">
                  Upload your latest resume as a
                  text-based PDF to begin your
                  personalized ATS analysis.
                </p>

                <input
                  ref={inputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  className="hidden"
                  onChange={(event) => {
                    pick(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />

                {!file ? (
                  <div
                    onDragOver={(event) => {
                      event.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(event) => {
                      event.preventDefault();
                      setDragging(false);
                      pick(event.dataTransfer.files[0]);
                    }}
                    className={
                      "upload-zone mt-7 " +
                      (dragging ? "is-dragging" : "")
                    }
                  >
                    <div className="upload-icon">
                      <Icon
                        name="upload"
                        className="h-8 w-8"
                      />
                    </div>

                    <h4 className="text-lg font-bold text-zinc-900">
                      Drag and drop your resume
                    </h4>

                    <p className="mt-2 text-sm text-zinc-500">
                      or browse files from your device
                    </p>

                    <button
                      type="button"
                      onClick={() =>
                        inputRef.current?.click()
                      }
                      className="btn-primary mt-5"
                    >
                      Browse files
                      <Icon name="arrow" />
                    </button>

                    <p className="mt-4 text-xs text-zinc-400">
                      Text-based PDF only &middot; Maximum 4 MB
                    </p>
                  </div>
                ) : (
                  <div className="mt-7 rounded-2xl border border-purple-200 bg-lavender p-4 sm:p-5">

                    <div className="flex items-center gap-4">

                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-white text-primary shadow-sm">
                        <Icon
                          name="file"
                          className="h-7 w-7"
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p
                          className="truncate text-sm font-semibold text-zinc-900"
                          title={file.name}
                        >
                          {file.name}
                        </p>

                        <p className="mt-1 text-xs text-zinc-500">
                          {formatFileSize(file.size)}
                          {" - "}
                          {file.name
                            .split(".")
                            .pop()
                            ?.toUpperCase()}
                        </p>

                        <div className="mt-2 flex items-center gap-1 text-xs font-medium text-green-700">
                          <Icon
                            name="check"
                            className="h-4 w-4"
                          />
                          File selected
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={removeFile}
                        aria-label="Remove resume"
                        className="rounded-lg p-2 text-zinc-400 transition hover:bg-white hover:text-red-600"
                      >
                        <Icon name="close" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        inputRef.current?.click()
                      }
                      className="mt-4 text-xs font-semibold text-primary hover:underline"
                    >
                      Replace file
                    </button>
                  </div>
                )}

                {!file && (
                  <div className="mt-4 rounded-xl border border-purple-100 bg-purple-50 p-4">

                    <p className="text-sm font-semibold text-zinc-900">
                      Have a Word resume?
                    </p>

                    <p className="mt-1 text-xs leading-relaxed text-zinc-600 sm:text-sm">
                      Open your resume in Microsoft Word,
                      choose File, then Save As or Export,
                      and select PDF.
                      Upload the exported PDF here.
                    </p>

                    <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                      Make sure the text can be selected
                      and copied. Scanned or image-only
                      PDFs cannot be reliably analyzed.
                    </p>
                  </div>
                )}

                <div className="mt-5 flex items-center justify-center gap-2 text-xs text-zinc-500">
                  <Icon
                    name="lock"
                    className="h-4 w-4 text-primary"
                  />
                  We never sell your resume.
                </div>

                {error && (
                  <div
                    role="alert"
                    className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="button"
                  disabled={!file}
                  onClick={() => goToStep(2)}
                  className="btn-primary mt-7 w-full"
                >
                  Continue
                  <Icon name="arrow" />
                </button>
              </div>
            )}

            {/* STEP 2: CAREER PROFILE */}
            {step === 2 && (
              <div className="animate-fade-up">

                <h3 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
                  Tell us about your career.
                </h3>

                <p className="mt-3 text-sm leading-relaxed text-zinc-500">
                  We&apos;ll tailor your analysis to your
                  experience and target job market.
                </p>

                <fieldset className="mt-7">

                  <legend className="mb-3 text-sm font-semibold text-zinc-900">
                    Where are you in your career?
                  </legend>

                  <div className="space-y-3">

                    <SelectionCard<Level>
                      value="fresher"
                      selected={level === "fresher"}
                      title="Starting my career"
                      description="Fresher, graduate or 0-1 year of experience"
                      icon={
                        <Icon
                          name="graduate"
                          className="h-6 w-6"
                        />
                      }
                      onChange={setLevel}
                    />

                    <SelectionCard<Level>
                      value="experienced"
                      selected={level === "experienced"}
                      title="Growing my career"
                      description="Professional with work experience"
                      icon={
                        <Icon
                          name="briefcase"
                          className="h-6 w-6"
                        />
                      }
                      onChange={setLevel}
                    />

                  </div>
                </fieldset>

                {/* COUNTRY SELECTION */}
                <fieldset className="mt-8">

                  <legend className="mb-3 text-sm font-semibold text-zinc-900">
                    Where are you applying for jobs?
                  </legend>

                  <div className="grid gap-3 sm:grid-cols-2">

                    <SelectionCard<Market>
                      value="IN"
                      selected={applyingTo === "IN"}
                      title="India"
                      description="Indian job market"
                      icon={
                        <span className="text-2xl">
                          🇮🇳
                        </span>
                      }
                      onChange={setApplyingTo}
                    />

                    <SelectionCard<Market>
                      value="AE"
                      selected={applyingTo === "AE"}
                      title="UAE"
                      description="United Arab Emirates"
                      icon={
                        <span className="text-2xl">
                          🇦🇪
                        </span>
                      }
                      onChange={setApplyingTo}
                    />

                  </div>
                </fieldset>

                <div className="mt-8 flex gap-3">

                  <button
                    type="button"
                    onClick={() => goToStep(1)}
                    className="btn-secondary"
                  >
                    <Icon name="back" />
                    Back
                  </button>

                  <button
                    type="button"
                    disabled={!level || !applyingTo}
                    onClick={() => goToStep(3)}
                    className="btn-primary flex-1"
                  >
                    Continue
                    <Icon name="arrow" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: REVIEW & ANALYZE */}
            {step === 3 && (
              <div className="animate-fade-up">

                <h3 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
                  Ready to analyze your resume?
                </h3>

                <p className="mt-3 text-sm leading-relaxed text-zinc-500">
                  Review your career profile and start
                  your personalized resume analysis.
                </p>

                {/* ANALYSIS SUMMARY */}
                <div className="mt-7 rounded-2xl border border-purple-100 bg-lavender p-5">

                  <div className="flex items-center gap-3">

                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-primary">
                      <Icon
                        name="sparkles"
                        className="h-6 w-6"
                      />
                    </div>

                    <div>
                      <p className="font-semibold text-zinc-900">
                        Your analysis is ready to begin
                      </p>

                      <p className="mt-1 text-xs text-zinc-500">
                        Review your information below.
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 space-y-3 text-sm">

                    <div className="flex items-center justify-between gap-4">
                      <span className="text-zinc-500">
                        Resume
                      </span>

                      <span
                        className="max-w-[65%] truncate font-medium text-zinc-900"
                        title={file?.name}
                      >
                        {file?.name}
                      </span>
                    </div>

                    <div className="flex justify-between gap-4">
                      <span className="text-zinc-500">
                        Career level
                      </span>

                      <span className="font-medium text-zinc-900">
                        {level === "fresher"
                          ? "Fresher"
                          : "Experienced"}
                      </span>
                    </div>

                    <div className="flex justify-between gap-4">
                      <span className="text-zinc-500">
                        Target market
                      </span>

                      <span className="font-medium text-zinc-900">
                        {applyingTo === "IN"
                          ? "India"
                          : "UAE"}
                      </span>
                    </div>

                    <div className="flex justify-between gap-4">
                      <span className="text-zinc-500">
                        Analysis cost
                      </span>

                      <span className="font-bold text-green-700">
                        Free
                      </span>
                    </div>
                  </div>
                </div>

                {/* ERROR */}
                {error && (
                  <div
                    role="alert"
                    className="mt-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700"
                  >
                    {error}
                  </div>
                )}

                {/* LOADING STATE */}
                {loading && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="mt-6 rounded-2xl border border-purple-100 bg-purple-50 p-6 text-center"
                  >
                    <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-purple-200 border-t-primary" />

                    <p className="mt-4 font-semibold text-zinc-900">
                      Analyzing your resume...
                    </p>

                    <p className="mt-2 text-sm text-zinc-500">
                      Checking readability, structure,
                      keywords and ATS compatibility.
                    </p>

                    <p className="mt-2 text-xs text-zinc-400">
                      Please keep this page open.
                    </p>
                  </div>
                )}

                {/* ACTION BUTTONS */}
                <div className="mt-8 flex gap-3">

                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => goToStep(2)}
                    className="btn-secondary disabled:opacity-40"
                  >
                    <Icon name="back" />
                    Back
                  </button>

                  <button
                    type="button"
                    onClick={handleCheck}
                    disabled={!ready || loading}
                    className="btn-primary flex-1"
                  >
                    {loading ? (
                      <>
                        <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                        Analyzing...
                      </>
                    ) : (
                      <>
                        <Icon name="sparkles" />
                        Analyze my resume
                      </>
                    )}
                  </button>
                </div>

                <p className="mt-4 text-center text-xs text-zinc-500">
                  Free analysis. No payment or account required.
                </p>
              </div>
            )}
          </div>

          {/* WIZARD FOOTER */}
          <div className="border-t border-zinc-100 bg-zinc-50 px-5 py-4 sm:px-8">

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-zinc-500">

              <span className="flex items-center gap-1.5">
                <Icon
                  name="lock"
                  className="h-4 w-4 text-primary"
                />
                Privacy focused
              </span>

              <span className="flex items-center gap-1.5">
                <Icon
                  name="check"
                  className="h-4 w-4 text-primary"
                />
                Free ATS check
              </span>

              <span className="flex items-center gap-1.5">
                <Icon
                  name="sparkles"
                  className="h-4 w-4 text-primary"
                />
                Personalized insights
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ATS RESULTS AND WHATSAPP GATE */}
      <div
        ref={resultRef}
        className="mx-auto w-full min-w-0 max-w-6xl scroll-mt-28"
      >
        {result && (
          <ResultsView
            result={result}
            mode="preview"
            lockedIssueCount={lockedIssueCount}
            onReset={reset}
            afterScore={
              claimId
                ? <WhatsAppReportGate claimId={claimId} />
                : undefined
            }
          />
        )}
      </div>
    </div>
  );
}