
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatPrice, resolveCountry } from "@/lib/pricing";
import type { CountryCode } from "@/config/prices";

const FEATURES = [
  "Professional resume writing",
  "ATS-friendly resume formatting",
  "Job-specific keyword optimization",
  "PDF and Word formats",
];

function getSelectedCountry(): CountryCode {
  const countryCookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith("country="));

  return resolveCountry(
    countryCookie?.split("=")[1]
  );
}

export default function ResumeOffer({
  onClose,
}: {
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [country, setCountry] =
    useState<CountryCode | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) return;

    setCountry(getSelectedCountry());

    const previousOverflow =
      document.body.style.overflow;

    const previousFocus =
      document.activeElement as HTMLElement | null;

    if (!dialog.open) {
      dialog.showModal();
    }

    document.body.style.overflow = "hidden";

    return () => {
      if (dialog.open) {
        dialog.close();
      }

      document.body.style.overflow =
        previousOverflow;

      if (previousFocus?.isConnected) {
        previousFocus.focus();
      }
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="resume-offer-title"
      aria-describedby="resume-offer-description"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 m-auto max-h-[94dvh] max-w-[520px] overflow-y-auto rounded-3xl border-0 bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
      style={{
        width: "calc(100% - 24px)",
      }}
    >
      <div className="overflow-hidden rounded-3xl">

        {/* COMPACT DARK HEADER */}

        <div className="relative bg-gradient-to-br from-[#191919] via-[#21182e] to-[#301b3b] px-5 py-4 sm:px-6">

          {/* CLOSE BUTTON */}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close resume offer"
            className="absolute right-3 top-3 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>

          {/* SPARKLE ICON */}

          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-purple-400/20 bg-purple-500/20 text-purple-200">

            <svg
              viewBox="0 0 24 24"
              className="h-6 w-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z" />
              <path d="M5 2v4M3 4h4M20 18v4M18 20h4" />
            </svg>

          </div>

          <p className="mt-3 text-[10px] font-bold uppercase tracking-wider text-purple-300 sm:text-xs">
            Your free report has been sent
          </p>

          <h2
            id="resume-offer-title"
            className="mt-2 text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl"
          >
            Let the experts fix your resume.
          </h2>

          <p
            id="resume-offer-description"
            className="mt-1 text-sm leading-snug text-zinc-300"
          >
            Get a professionally written, ATS-friendly resume.
          </p>

        </div>

        {/* COMPACT OFFER BODY */}

        <div className="px-5 py-4 sm:px-6">

          {/* SERVICE NAME AND COUNTRY */}

          <div className="flex flex-wrap items-center justify-between gap-2">

            <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              Professional resume rewrite
            </p>

            {country && (
              <span className="rounded-full bg-lavender px-3 py-1 text-xs font-semibold text-primary">
                {country === "IN" ? "India" : "UAE"}
              </span>
            )}

          </div>

          {/* DYNAMIC REGIONAL PRICE */}

          <div className="mt-2 flex flex-wrap items-baseline gap-2">

            <span className="font-display text-4xl font-extrabold tracking-tight text-primary">
              {country ? formatPrice(country) : "…"}
            </span>

            <span className="text-sm text-zinc-500">
              / one-time
            </span>

          </div>

          <div className="my-3 border-t border-zinc-100" />

          {/* SERVICE FEATURES - SINGLE COLUMN */}

          <p className="text-xs font-semibold text-zinc-500">
            Planned service inclusions
          </p>

          <ul className="mt-3 space-y-2">

            {FEATURES.map((feature) => (
              <li
                key={feature}
                className="flex items-center gap-2.5 text-sm leading-snug text-zinc-700"
              >

                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4 shrink-0 text-primary"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="m8 12 3 3 5-6" />
                </svg>

                <span>{feature}</span>

              </li>
            ))}

          </ul>

          {/* PROFESSIONAL RESUME CTA */}

          <Link
            href="/contact"
            onClick={onClose}
            className="btn-primary mt-4 w-full !py-3 text-center text-sm"
          >
            Get my professional resume

            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12h14m-7-7 7 7-7 7" />
            </svg>

          </Link>

          {/* COMPACT FOOTER */}

          <div className="mt-2 flex flex-col items-center gap-0.5 text-center">

            <p className="text-[11px] leading-tight text-zinc-500">
              Enquiries open. Online ordering coming soon.
            </p>

            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-lg py-1 text-center text-sm font-medium leading-tight text-zinc-500 transition hover:text-primary"
            >
              No thanks, maybe later
            </button>

            <div className="flex items-center justify-center gap-1.5 text-[11px] leading-tight text-zinc-400">

              <svg
                viewBox="0 0 24 24"
                className="h-3 w-3 text-primary"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="5" y="10" width="14" height="11" rx="2" />
                <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
              </svg>

              One-time payment · No subscription

            </div>

          </div>

        </div>

      </div>
    </dialog>
  );
}
