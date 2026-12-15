
"use client";

import { useRef, useState } from "react";
import Link from "next/link";

import Turnstile from "./Turnstile";
import type { CountryCode } from "@/config/prices";

type ServiceRequestResponse = {
  ok?: boolean;
  publicReference?: string;
  whatsappUrl?: string;
  error?: string;
};

type Props = {
  country: CountryCode;
};

const REFERENCE_RE = /^PG-REQ-[A-F0-9]{32}$/;

const REQUEST_TIMEOUT = 30000;

const FAILURE_MESSAGE =
  "Unable to prepare your service request. Please try again later.";

function isValidWhatsAppUrl(
  value: string,
  reference: string
): boolean {
  try {
    const url = new URL(value);

    const message = url.searchParams.get("text");

    return (
      url.protocol === "https:" &&
      url.hostname === "wa.me" &&
      url.port === "" &&
      url.username === "" &&
      url.password === "" &&
      url.hash === "" &&
      /^\/[1-9][0-9]{7,14}$/.test(url.pathname) &&
      url.searchParams.getAll("text").length === 1 &&
      Boolean(message?.includes(reference))
    );
  } catch {
    return false;
  }
}

function WhatsAppIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5 shrink-0"
      aria-hidden="true"
    >
      <path d="M20.5 11.5a8.5 8.5 0 0 1-12.7 7.4L3 20l1.2-4.7A8.5 8.5 0 1 1 20.5 11.5Z" />
      <path d="M9 8c-.5 3 2 5.5 5 6l1-2" />
    </svg>
  );
}

export default function PayAfterButton({
  country,
}: Props) {
  const [status, setStatus] = useState<
    "idle" | "sending" | "ready"
  >("idle");

  const [error, setError] = useState("");

  const [token, setToken] =
    useState<string | null>(null);

  const [resetKey, setResetKey] = useState(0);

  const [whatsappUrl, setWhatsappUrl] =
    useState("");

  const [publicReference, setPublicReference] =
    useState("");

  const requestInProgress = useRef(false);

  const hasSiteKey = Boolean(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  );

  const sending = status === "sending";

  async function submit(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (
      requestInProgress.current ||
      status === "ready" ||
      !hasSiteKey ||
      !token
    ) {
      return;
    }

    requestInProgress.current = true;

    setStatus("sending");
    setError("");

    const controller = new AbortController();

    const timeout = window.setTimeout(
      () => controller.abort(),
      REQUEST_TIMEOUT
    );

    try {
      const response = await fetch(
        "/api/service-request",
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          cache: "no-store",

          credentials: "same-origin",

          signal: controller.signal,

          body: JSON.stringify({
            country,
            turnstileToken: token,
          }),
        }
      );

      const data =
        (await response.json()) as
          ServiceRequestResponse;

      if (
        response.status !== 201 ||
        data.ok !== true
      ) {
        if (response.status === 429) {
          throw new Error(
            "Too many requests. Please try again later."
          );
        }

        if (response.status === 403) {
          throw new Error(
            "Security verification failed. Please try again."
          );
        }

        if (response.status === 503) {
          throw new Error(
            "Pay-after requests are currently unavailable. Please contact our team."
          );
        }

        throw new Error(FAILURE_MESSAGE);
      }

      if (
        typeof data.publicReference !== "string" ||
        !REFERENCE_RE.test(data.publicReference) ||
        typeof data.whatsappUrl !== "string" ||
        !isValidWhatsAppUrl(
          data.whatsappUrl,
          data.publicReference
        )
      ) {
        throw new Error(
          "Unable to prepare a valid WhatsApp link."
        );
      }

      setPublicReference(data.publicReference);

      setWhatsappUrl(data.whatsappUrl);

      setStatus("ready");

      // Open WhatsApp in the current tab.
      // The customer must send the message manually.

      window.location.assign(data.whatsappUrl);

    } catch (err) {
      if (controller.signal.aborted) {
        setError(
          "The request timed out. Please try again or contact our team."
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : FAILURE_MESSAGE
        );
      }

      setStatus("idle");

    } finally {
      window.clearTimeout(timeout);

      requestInProgress.current = false;

      setToken(null);

      setResetKey(
        (previous) => previous + 1
      );
    }
  }

  // Fail closed if the public Turnstile
  // configuration is missing.

  if (!hasSiteKey) {
    return (
      <div className="space-y-3">
        <Link
          href="/contact"
          className="btn-secondary w-full"
        >
          Contact our team
          <WhatsAppIcon />
        </Link>

        <p className="text-center text-xs text-zinc-500">
          Online service requests are currently
          unavailable.
        </p>
      </div>
    );
  }

  // Keep the original request reference and
  // WhatsApp link available after success.
  //
  // Opening WhatsApp again does not create
  // another service request.

  if (status === "ready") {
    return (
      <div className="space-y-4">

        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4"
        >
          <p className="text-sm font-semibold text-emerald-800">
            Your service request is ready!
          </p>

          <p className="mt-2 text-xs leading-relaxed text-emerald-700">
            Send the prefilled WhatsApp message
            to connect with our executive.
          </p>

          <p className="mt-3 text-xs font-semibold text-emerald-800">
            Request ID
          </p>

          <p className="mt-1 break-all font-mono text-xs text-emerald-700">
            {publicReference}
          </p>
        </div>

        <a
          href={whatsappUrl}
          rel="noreferrer"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#128C7E] px-5 py-4 text-sm font-bold text-white transition hover:bg-[#08776B]"
        >
          <WhatsAppIcon />
          Open WhatsApp
        </a>

        <p className="text-center text-xs text-zinc-500">
          If WhatsApp did not open automatically,
          use the button above.
        </p>

      </div>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-4"
      aria-busy={sending}
    >

      <div className="flex justify-center">
        <Turnstile
          onToken={setToken}
          resetKey={resetKey}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={sending || !token}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#128C7E] px-5 py-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#08776B] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-600"
      >
        {sending ? (
          <>
            <span
              className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white"
              aria-hidden="true"
            />
            Preparing your request...
          </>
        ) : (
          <>
            <WhatsAppIcon />
            Continue on WhatsApp
          </>
        )}
      </button>

      {!token && !sending && (
        <p
          role="status"
          className="text-center text-xs text-zinc-500"
        >
          Waiting for security verification.
        </p>
      )}

      <p className="text-center text-xs text-zinc-500">
        No registration. No upfront payment.
      </p>

      <p className="text-center text-xs leading-relaxed text-zinc-500">
        By continuing, your service request
        will be saved and WhatsApp will open.
        Send the message to contact our team.
        Read our{" "}
        <Link
          href="/privacy"
          className="underline underline-offset-2 hover:text-zinc-700"
        >
          Privacy Policy
        </Link>
        .
      </p>

    </form>
  );
}
