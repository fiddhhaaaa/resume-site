import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { detectVisitorCountry } from "@/lib/visitor-country";
import Link from "next/link";

import Header from "@/components/Header";
import OrderForm from "@/components/OrderForm";

import type {
  CountryCode,
} from "@/config/prices";

import {
  isPrepaidAvailable,
} from "@/config/payment-availability";

import {
  formatPrice,
} from "@/lib/pricing";

// --------------------------------------------------
// PAGE METADATA
// --------------------------------------------------

export const metadata: Metadata = {
  title: "Order your ATS-friendly resume",

  description:
    "Order a professionally prepared ATS-friendly resume with personalized WhatsApp assistance.",

  robots: {
    index: false,
    follow: false,
  },

  referrer: "no-referrer",
};

// --------------------------------------------------
// CHECKOUT UNAVAILABLE
// --------------------------------------------------

function CheckoutUnavailable({
  country,
}: {
  country: CountryCode;
}) {
  const countryName =
    country === "AE"
      ? "UAE"
      : "India";

  return (
    <section className="premium-card p-6 sm:p-8">

      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-lavender text-primary">

        <svg
          className="h-7 w-7"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect
            x="3"
            y="5"
            width="18"
            height="14"
            rx="2"
          />

          <path d="M3 10h18M7 15h4" />
        </svg>

      </div>

      <p className="section-label mt-5">
        {countryName} RESUME SERVICE
      </p>

      <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-900">
        Online checkout is currently unavailable
      </h2>

      <p className="mt-3 text-sm leading-relaxed text-zinc-600">
        {country === "AE"
          ? "Online payments for UAE customers are not available yet. Our team can assist you with your resume service enquiries."
          : "Online ordering is not available at the moment. Please contact our team for assistance with our professional resume service."}
      </p>

      <div className="mt-6 rounded-2xl bg-surface p-5">

        <p className="text-sm font-medium text-zinc-500">
          Prepaid resume service
        </p>

        <p className="font-display mt-2 text-3xl font-extrabold text-primary">
          {formatPrice(
            country,
            "prepaid"
          )}
        </p>

        <p className="mt-2 text-xs leading-relaxed text-zinc-500">
          Professionally prepared ATS-friendly
          resume with personalized WhatsApp
          assistance.
        </p>

      </div>

      <div className="mt-6 space-y-3">

        <Link
          href="/contact"
          className="btn-primary w-full"
        >
          Contact our team
        </Link>

        <Link
          href="/pricing"
          className="btn-secondary w-full"
        >
          View pricing
        </Link>

      </div>

      <div className="mt-6 border-t border-zinc-100 pt-5">

        <p className="text-sm font-semibold text-zinc-900">
          Want to check your resume first?
        </p>

        <p className="mt-2 text-xs leading-relaxed text-zinc-500">
          Our free ATS resume checker remains
          available. No payment or registration
          is required.
        </p>

        <Link
          href="/resume-checker"
          className="mt-3 inline-flex text-sm font-semibold text-primary hover:underline"
        >
          Check my resume for free &rarr;
        </Link>

      </div>

    </section>
  );
}

// --------------------------------------------------
// SERVER-SIDE CHECKOUT CONTENT
// --------------------------------------------------

async function CheckoutContent() {
  const country =
    detectVisitorCountry(await headers());

  if (!country) {
    return (
      <section className="premium-card p-6 sm:p-8">

        <p className="section-label">
          PROFESSIONAL RESUME SERVICE
        </p>

        <h2 className="mt-3 text-2xl font-extrabold text-zinc-900">
          Contact us to place your order
        </h2>

        <p className="mt-3 text-sm leading-relaxed text-zinc-600">
          Online checkout is currently available
          for customers in India and the UAE.
          Our team can assist you with your
          resume service requirements.
        </p>

        <div className="mt-6 space-y-3">

          <Link
            href="/contact"
            className="btn-primary w-full"
          >
            Contact our team
          </Link>

          <Link
            href="/resume-checker"
            className="btn-secondary w-full"
          >
            Check my resume for free
          </Link>

        </div>

      </section>
    );
  }

  // Enforce server-side service availability.
  //
  // Never render the checkout form when
  // the corresponding prepaid service
  // is unavailable.

  if (!isPrepaidAvailable(country)) {
    return (
      <CheckoutUnavailable
        country={country}
      />
    );
  }

  return (
    <OrderForm
      country={country}
      priceText={formatPrice(
        country,
        "prepaid"
      )}
    />
  );
}

// --------------------------------------------------
// CHECKOUT LOADING STATE
// --------------------------------------------------

function CheckoutLoading() {
  return (
    <div
      role="status"
      aria-label="Checking service availability"
      className="premium-card animate-pulse space-y-5 p-6"
    >
      <div className="h-14 w-14 rounded-2xl bg-zinc-100" />

      <div className="h-6 w-3/4 rounded bg-zinc-100" />

      <div className="h-4 w-full rounded bg-zinc-100" />

      <div className="h-4 w-4/5 rounded bg-zinc-100" />

      <div className="h-24 rounded-xl bg-zinc-100" />

      <div className="h-12 rounded-xl bg-zinc-100" />

      <p className="text-center text-sm text-zinc-500">
        Checking service availability...
      </p>
    </div>
  );
}

// --------------------------------------------------
// MAIN ORDER PAGE
// --------------------------------------------------

export default function OrderPage() {
  return (
    <>
      <Header />

      <main className="mx-auto min-h-screen max-w-lg px-4 py-10 sm:px-6">

        <Link
          href="/pricing"
          className="text-sm font-medium text-primary"
        >
          &larr; Back to pricing
        </Link>

        <header className="mb-7 mt-6">

          <p className="section-label">
            PROFESSIONAL RESUME SERVICE
          </p>

          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-zinc-900">
            Order your ATS-friendly resume
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-zinc-600">
            Get a professionally prepared
            ATS-friendly resume with personalized
            WhatsApp assistance. No registration
            is required.
          </p>

        </header>

        <Suspense
          fallback={<CheckoutLoading />}
        >
          <CheckoutContent />
        </Suspense>

      </main>
    </>
  );
}