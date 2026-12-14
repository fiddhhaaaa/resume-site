"use client";

import { useRef, useState } from "react";
import Link from "next/link";

import Turnstile from "./Turnstile";

type ReportRequestResponse = {
  ok?: boolean;
  publicReference?: string;
  whatsappUrl?: string;
  error?: string;
};

const FEATURES = [
  "Detailed ATS analysis",
  "Personalized resume recommendations",
  "Keyword and content improvements",
  "Actionable suggestions to improve your score",
];

function getBillingCountry(): "IN" | "AE" | null {
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) =>
      item.startsWith("country=")
    );

  const value = cookie?.slice(
    "country=".length
  );

  if (value === "IN" || value === "AE") {
    return value;
  }

  return null;
}

function isValidWhatsAppUrl(
  value: string
): boolean {
  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      url.hostname === "wa.me" &&
      url.port === "" &&
      url.username === "" &&
      url.password === "" &&
      /^[/][1-9][0-9]{7,14}$/.test(
        url.pathname
      ) &&
      Boolean(url.searchParams.get("text"))
    );
  } catch {
    return false;
  }
}

function WhatsAppIcon({
  className = "h-5 w-5",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M12.04 2a9.84 9.84 0 0 0-8.53 14.74L2 22l5.39-1.42A9.98 9.98 0 1 0 12.04 2Zm0 18.08a8.12 8.12 0 0 1-4.14-1.13l-.3-.18-3.2.84.85-3.12-.2-.32a8.15 8.15 0 1 1 6.99 3.91Zm4.47-6.1c-.25-.12-1.45-.71-1.67-.79-.23-.08-.39-.12-.55.12-.16.25-.63.79-.77.95-.14.17-.28.19-.53.06-.24-.12-1.03-.38-1.97-1.22-.73-.65-1.22-1.46-1.36-1.71-.14-.24-.02-.38.11-.5.11-.11.24-.29.36-.43.13-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.41-.55-.42h-.47c-.16 0-.43.06-.65.31-.23.24-.86.84-.86 2.05s.88 2.38 1 2.54c.12.17 1.74 2.66 4.21 3.73.59.25 1.05.4 1.41.51.59.19 1.12.16 1.55.1.47-.07 1.45-.59 1.65-1.16.2-.58.2-1.07.14-1.17-.06-.1-.22-.16-.47-.29Z" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5 shrink-0 text-emerald-600"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  );
}

export default function WhatsAppReportGate({
  claimId,
}: {
  claimId: string;
}) {
  const [status, setStatus] = useState<
    "idle" | "sending" | "ready"
  >("idle");

  const [error, setError] = useState("");

  const [token, setToken] =
    useState<string | null>(null);

  const [resetKey, setResetKey] =
    useState(0);

  const [whatsappUrl, setWhatsappUrl] =
    useState("");

  const [publicReference, setPublicReference] =
    useState("");

  const requestInProgress = useRef(false);

  const needsCheck = Boolean(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  );

  const sending = status === "sending";

  async function submit(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (
      requestInProgress.current ||
      (needsCheck && !token)
    ) {
      return;
    }

    requestInProgress.current = true;

    setStatus("sending");
    setError("");

    try {
      const response = await fetch(
        "/api/report-request",
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          cache: "no-store",

          body: JSON.stringify({
            claimId,

            billingCountry:
              getBillingCountry(),

            turnstileToken: token,
          }),
        }
      );

      const data =
        (await response.json()) as
          ReportRequestResponse;

      if (
        !response.ok ||
        data.ok !== true
      ) {
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : "Unable to prepare your report request. Please try again."
        );
      }

      if (
        typeof data.whatsappUrl !== "string" ||
        !isValidWhatsAppUrl(data.whatsappUrl) ||
        typeof data.publicReference !== "string" ||
        !/^PG-RPT-[A-F0-9]{32}$/.test(
          data.publicReference
        )
      ) {
        throw new Error(
          "Unable to prepare a valid WhatsApp link."
        );
      }

      setWhatsappUrl(data.whatsappUrl);

      setPublicReference(
        data.publicReference
      );

      setStatus("ready");

      // Open WhatsApp in the current tab.
      //
      // Avoid asynchronous popup windows
      // that browsers may block.
      //
      // The customer must manually send
      // the prefilled message.

      window.location.assign(
        data.whatsappUrl
      );

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again."
      );

      setStatus("idle");

    } finally {
      requestInProgress.current = false;

      setToken(null);

      setResetKey(
        (previous) => previous + 1
      );
    }
  }

  return (
    <section
      className="premium-card relative mt-8 overflow-hidden p-6 sm:p-8"
      aria-labelledby="whatsapp-report-heading"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-emerald-100/60 blur-3xl"
      />

      <div className="relative">

        {status === "ready" ? (
          <div className="text-center">

            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <WhatsAppIcon className="h-8 w-8" />
            </div>

            <h2
              id="whatsapp-report-heading"
              className="mt-5 text-2xl font-bold text-zinc-900"
            >
              Your report request is ready!
            </h2>

            <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-zinc-600">
              Send the prefilled message on
              WhatsApp. Our executive will help
              you receive your complete ATS
              resume report.
            </p>

            <div className="mt-5 rounded-xl border border-zinc-200 bg-zinc-50 p-4">

              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Your report ID
              </p>

              <p className="mt-2 break-all font-mono text-xs font-semibold text-zinc-700">
                {publicReference}
              </p>

            </div>

            <a
              href={whatsappUrl}
              rel="noreferrer"
              className="mt-5 inline-flex w-full items-center justify-center gap-3 rounded-xl bg-[#128C7E] px-5 py-4 text-sm font-bold text-white transition hover:bg-[#08776B] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-600"
            >
              <WhatsAppIcon />
              Open WhatsApp
            </a>

            <p className="mt-3 text-xs text-zinc-500">
              If WhatsApp did not open
              automatically, use the button above.
            </p>

          </div>
        ) : (
          <>

            <div className="flex items-start gap-4">

              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">

                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-6 w-6"
                  aria-hidden="true"
                >
                  <rect
                    x="5"
                    y="10"
                    width="14"
                    height="11"
                    rx="2"
                  />
                  <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
                </svg>

              </div>

              <div className="min-w-0">

                <p className="text-xs font-bold uppercase tracking-wider text-emerald-600">
                  Free complete report
                </p>

                <h2
                  id="whatsapp-report-heading"
                  className="mt-2 text-xl font-bold tracking-tight text-zinc-900 sm:text-2xl"
                >
                  Unlock your complete ATS report
                </h2>

                <p className="mt-2 text-sm leading-relaxed text-zinc-500">
                  Discover what is holding your
                  resume back and how to improve it.
                </p>

              </div>

            </div>

            <div className="mt-6 rounded-2xl border border-zinc-100 bg-zinc-50/80 p-4 sm:p-5">

              <p className="text-sm font-semibold text-zinc-800">
                Your complete report includes:
              </p>

              <ul className="mt-4 space-y-3">

                {FEATURES.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-start gap-3 text-sm leading-relaxed text-zinc-600"
                  >
                    <CheckIcon />
                    <span>{feature}</span>
                  </li>
                ))}

              </ul>

            </div>

            <form
              onSubmit={submit}
              className="mt-6"
            >

              {needsCheck && (
                <div className="mb-4 flex justify-center">

                  <Turnstile
                    onToken={setToken}
                    resetKey={resetKey}
                  />

                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={
                  sending ||
                  (needsCheck && !token)
                }
                className="flex w-full items-center justify-center gap-3 rounded-xl bg-[#128C7E] px-5 py-4 text-center text-sm font-bold text-white shadow-sm transition hover:bg-[#08776B] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-600 sm:text-base"
              >

                {sending ? (
                  <>
                    <span
                      className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white"
                      aria-hidden="true"
                    />

                    Preparing your report request...
                  </>
                ) : (
                  <>
                    <WhatsAppIcon className="h-6 w-6" />

                    Get My Complete Report — FREE
                  </>
                )}

              </button>

              {needsCheck && !token && !sending && (
                <p
                  role="status"
                  className="mt-3 text-center text-xs text-zinc-500"
                >
                  Waiting for security verification.
                </p>
              )}

              <p className="mt-4 text-center text-sm text-zinc-600">
                Receive your complete report
                through WhatsApp.
              </p>

              <p className="mt-2 text-center text-xs text-zinc-500">
                No registration. No email.
                No payment.
              </p>

              <p className="mt-3 text-center text-xs leading-relaxed text-zinc-500">
                By continuing, you will open
                WhatsApp to contact our team.
                Your report request will be
                stored as described in our{" "}
                <Link
                  href="/privacy"
                  className="underline underline-offset-2 hover:text-zinc-700"
                >
                  Privacy Policy
                </Link>
                .
              </p>

            </form>

          </>
        )}

        <div className="mt-6 border-t border-zinc-200 pt-5 text-center">

          <p className="text-sm text-zinc-500">
            Want a professionally written ATS resume?
          </p>

          <Link
            href="/pricing"
            className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
          >
            Explore Resume Writing Services

            <span aria-hidden="true">
              &rarr;
            </span>

          </Link>

        </div>

      </div>

    </section>
  );
}