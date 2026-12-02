
"use client";

import { useState } from "react";
import Turnstile from "./Turnstile";
import ResumeOffer from "./ResumeOffer";

type IconName =
  | "mail"
  | "check"
  | "lock"
  | "arrow"
  | "inbox"
  | "warning";

function Icon({
  name,
  className = "h-5 w-5",
}: {
  name: IconName;
  className?: string;
}) {
  const paths: Record<IconName, React.ReactNode> = {
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </>
    ),
    check: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),
    lock: (
      <>
        <rect x="5" y="10" width="14" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
      </>
    ),
    arrow: (
      <path d="M5 12h14m-7-7 7 7-7 7" />
    ),
    inbox: (
      <>
        <path d="M4 4h16l2 10v5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-5Z" />
        <path d="M2 14h6l2 3h4l2-3h6" />
      </>
    ),
    warning: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v6M12 17h.01" />
      </>
    ),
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

export default function EmailGate({
  claimId,
}: {
  claimId: string;
}) {
  const [email, setEmail] = useState("");
  const [marketing, setMarketing] = useState(false);
  const [website, setWebsite] = useState("");

  const [status, setStatus] = useState<
    "idle" | "sending" | "sent"
  >("idle");

  const [error, setError] = useState("");

  // POPUP STATE
  const [showOffer, setShowOffer] = useState(false);

  const [token, setToken] =
    useState<string | null>(null);

  const [resetKey, setResetKey] = useState(0);

  const needsCheck = Boolean(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  );

  const sending = status === "sending";

  /* ========================================
     EMAIL SUBMISSION
  ======================================== */

  async function submit(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    if (
      sending ||
      !email.trim() ||
      (needsCheck && !token)
    ) {
      return;
    }

    setStatus("sending");
    setError("");
    setShowOffer(false);

    try {
      const res = await fetch("/api/lead", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          claimId,
          email: email.trim(),
          marketing,
          website,
          turnstileToken: token,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(
          data.error ?? "Something went wrong."
        );
      }

      // EMAIL REQUEST SUCCESSFUL
      setStatus("sent");

      // AUTOMATICALLY OPEN RESUME OFFER POPUP
      setShowOffer(true);

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong."
      );

      setStatus("idle");
      setShowOffer(false);

    } finally {
      // Turnstile tokens are single-use.
      setToken(null);
      setResetKey((k) => k + 1);
    }
  }

  /* ========================================
     EMAIL SENT SUCCESS STATE
  ======================================== */

  if (status === "sent") {
    return (
      <>
        <div
          role="status"
          className="results-reveal rounded-3xl border border-green-200 bg-white p-6 shadow-sm sm:p-8"
        >

          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">

            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-green-50 text-green-600">

              <Icon
                name="inbox"
                className="h-7 w-7"
              />

            </div>

            <div className="min-w-0 flex-1">

              <p className="text-xs font-bold uppercase tracking-widest text-green-700">
                Report sent successfully
              </p>

              <h3 className="mt-2 text-xl font-extrabold text-zinc-900 sm:text-2xl">
                Check your inbox!
              </h3>

              <p className="mt-2 text-sm leading-relaxed text-zinc-500">
                Your complete ATS report has been sent to{" "}

                <strong className="break-all font-semibold text-zinc-800">
                  {email.trim()}
                </strong>
                .
              </p>

              <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                Allow a minute for delivery. Remember to
                check your spam or promotions folder.
              </p>

            </div>

            <Icon
              name="check"
              className="hidden h-8 w-8 shrink-0 text-green-600 sm:block"
            />

          </div>

        </div>

        {/* REOPEN OFFER AFTER DISMISSAL */}

        {!showOffer && (
          <div className="mt-4 flex justify-center">

            <button
              type="button"
              onClick={() => setShowOffer(true)}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-primary transition hover:bg-lavender"
            >
              Explore professional resume writing

              <Icon
                name="arrow"
                className="h-4 w-4"
              />

            </button>

          </div>
        )}

        {/* AUTOMATIC RESUME PURCHASE POPUP */}

        {showOffer && (
          <ResumeOffer
            onClose={() => setShowOffer(false)}
          />
        )}

      </>
    );
  }

  /* ========================================
     COMPACT EMAIL REPORT FORM
  ======================================== */

  return (
    <div className="rounded-3xl border border-purple-200 bg-white p-5 shadow-sm sm:p-7">

      {/* REPORT HEADER */}

      <div className="flex items-start gap-4 sm:items-center">

        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-lavender text-primary sm:h-14 sm:w-14">

          <Icon
            name="mail"
            className="h-6 w-6 sm:h-7 sm:w-7"
          />

        </div>

        <div className="min-w-0 flex-1">

          <h3 className="text-lg font-extrabold tracking-tight text-zinc-900 sm:text-2xl">
            Get your complete report for free
          </h3>

          <p className="mt-1 text-sm leading-relaxed text-zinc-500">
            Detailed analysis, missing keywords and
            personalized improvement tips.
          </p>

        </div>

      </div>

      {/* EMAIL FORM */}

      <form
        onSubmit={submit}
        className="mt-5"
      >

        <label
          htmlFor="report-email"
          className="sr-only"
        >
          Email address
        </label>

        {/* EMAIL INPUT AND SEND BUTTON */}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">

          <div className="relative min-w-0 flex-1">

            <Icon
              name="mail"
              className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-zinc-400"
            />

            <input
              id="report-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              disabled={sending}
              onChange={(e) =>
                setEmail(e.target.value)
              }
              placeholder="Enter your email address"
              className="form-input h-full min-h-[52px] !pl-12 disabled:opacity-60"
            />

          </div>

          <button
            type="submit"
            disabled={
              sending ||
              (needsCheck && !token) ||
              !email.trim()
            }
            className="btn-primary min-h-[52px] shrink-0 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60"
          >

            {sending ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />

                Sending...
              </>
            ) : (
              <>
                Send report

                <Icon
                  name="arrow"
                  className="h-4 w-4"
                />
              </>
            )}

          </button>

        </div>

        {/* HONEYPOT BOT PROTECTION */}

        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          value={website}
          onChange={(e) =>
            setWebsite(e.target.value)
          }
          className="hidden"
        />

        {/* OPTIONAL MARKETING CONSENT */}

        <label className="mt-4 flex cursor-pointer items-start gap-2">

          <input
            type="checkbox"
            checked={marketing}
            disabled={sending}
            onChange={(e) =>
              setMarketing(e.target.checked)
            }
            className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-primary"
          />

          <span className="text-xs leading-relaxed text-zinc-500">

            Send me occasional resume tips and offers
            (optional). Unsubscribe at any time.

          </span>

        </label>

        {/* CLOUDFLARE TURNSTILE */}

        {needsCheck && (
          <div className="mt-4 flex min-w-0 justify-center">

            <Turnstile
              onToken={setToken}
              resetKey={resetKey}
            />

          </div>
        )}

        {/* SECURITY VERIFICATION STATUS */}

        {needsCheck && !token && !sending && (
          <p className="mt-2 text-center text-xs text-zinc-500">
            Waiting for security verification.
          </p>
        )}

        {/* ERROR MESSAGE */}

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-3 rounded-xl border border-red-100 bg-red-50 p-4"
          >

            <Icon
              name="warning"
              className="mt-0.5 h-5 w-5 shrink-0 text-red-600"
            />

            <p className="text-sm leading-relaxed text-red-700">
              {error}
            </p>

          </div>
        )}

        {/* PRIVACY INFORMATION */}

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">

          <Icon
            name="lock"
            className="h-4 w-4 shrink-0 text-primary"
          />

          <p className="text-xs font-medium text-zinc-500 sm:text-sm">
            Free report · No payment required
          </p>

        </div>

        <p className="mt-3 text-center text-[11px] leading-relaxed text-zinc-400">

          We use your email to send this report.
          We never sell your data. See our{" "}

          <a
            href="/privacy"
            className="font-medium text-primary underline underline-offset-2"
          >
            Privacy Policy
          </a>

          .

        </p>

      </form>

    </div>
  );
}
