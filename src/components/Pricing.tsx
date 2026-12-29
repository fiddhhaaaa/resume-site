import PayAfterButton from "./PayAfterButton";
import { Suspense } from "react";
import { headers } from "next/headers";
import { detectVisitorCountry } from "@/lib/visitor-country";
import Link from "next/link";
import type { ReactNode } from "react";

import {
  getCountryPricing,
} from "@/lib/pricing";

import type {
  CountryCode,
} from "@/config/prices";

import {
  getPaymentAvailability,
} from "@/config/payment-availability";

// --------------------------------------------------
// SERVICE FEATURES
// --------------------------------------------------

const SERVICE_FEATURES = [
  "Professionally written ATS-friendly resume",
  "Job-specific keyword optimization",
  "Professional formatting and structure",
  "Resume in PDF and editable Word formats",
  "Personalized WhatsApp assistance",
];

const PREPAID_STEPS = [
  "Complete your payment",
  "Our executive contacts you on WhatsApp",
  "Share your resume and career requirements",
  "Receive your professionally prepared resume",
];

const PAY_AFTER_STEPS = [
  "Connect with our executive on WhatsApp",
  "Share your resume and career requirements",
  "We prepare your resume before payment",
  "Pay before receiving the final resume files",
];

const FREE_FEATURES = [
  "ATS readiness score out of 100",
  "Resume performance analysis",
  "Priority improvement recommendations",
  "Complete free ATS report through WhatsApp",
  "India and UAE job market analysis",
];

// --------------------------------------------------
// ICONS
// --------------------------------------------------

type IconName =
  | "scan"
  | "sparkles"
  | "check"
  | "arrow"
  | "shield"
  | "globe"
  | "payment"
  | "whatsapp"
  | "clock"
  | "file"
  | "wallet";

function Icon({
  name,
  className = "h-5 w-5",
}: {
  name: IconName;
  className?: string;
}) {
  const paths: Record<IconName, ReactNode> = {
    scan: (
      <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3M21 16v3a2 2 0 0 1-2 2h-3M3 12h18" />
    ),

    sparkles: (
      <>
        <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z" />
        <path d="M5 2v4M3 4h4M20 18v4M18 20h4" />
      </>
    ),

    check: (
      <path d="m5 12 4 4L19 6" />
    ),

    arrow: (
      <path d="M5 12h14m-7-7 7 7-7 7" />
    ),

    shield: (
      <>
        <path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6Z" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),

    globe: (
      <>
        <circle cx="12" cy="12" r="9" />
        <ellipse cx="12" cy="12" rx="4" ry="9" />
        <path d="M3 12h18" />
      </>
    ),

    payment: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 10h18M7 15h4" />
      </>
    ),

    whatsapp: (
      <>
        <path d="M20.5 11.5a8.5 8.5 0 0 1-12.7 7.4L3 20l1.2-4.7A8.5 8.5 0 1 1 20.5 11.5Z" />
        <path d="M9 8c-.5 3 2 5.5 5 6l1-2" />
      </>
    ),

    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),

    file: (
      <>
        <path d="M6 3h8l4 4v14H6Z" />
        <path d="M14 3v5h5M9 12h6M9 16h6" />
      </>
    ),

    wallet: (
      <>
        <rect x="3" y="5" width="18" height="15" rx="3" />
        <path d="M3 8h18M16 12h5v5h-5a2.5 2.5 0 0 1 0-5Z" />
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

// --------------------------------------------------
// SHARED FEATURE LIST
// --------------------------------------------------

function FeatureList({
  features,
  dark = false,
}: {
  features: string[];
  dark?: boolean;
}) {
  return (
    <ul className="space-y-4">

      {features.map((feature) => (
        <li
          key={feature}
          className={`flex items-start gap-3 text-sm leading-relaxed ${
            dark
              ? "text-zinc-200"
              : "text-zinc-600"
          }`}
        >
          <span
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
              dark
                ? "bg-purple-400/15 text-purple-200"
                : "bg-lavender text-primary"
            }`}
          >
            <Icon
              name="check"
              className="h-3.5 w-3.5"
            />
          </span>

          <span>{feature}</span>
        </li>
      ))}

    </ul>
  );
}

// --------------------------------------------------
// PAYMENT PROCESS
// --------------------------------------------------

function PaymentSteps({
  steps,
  dark = false,
}: {
  steps: string[];
  dark?: boolean;
}) {
  return (
    <ol className="space-y-4">

      {steps.map((step, index) => (
        <li
          key={step}
          className="flex items-start gap-3"
        >
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
              dark
                ? "bg-purple-400/15 text-purple-200"
                : "bg-lavender text-primary"
            }`}
          >
            {index + 1}
          </span>

          <span
            className={`pt-1 text-sm leading-relaxed ${
              dark
                ? "text-zinc-200"
                : "text-zinc-600"
            }`}
          >
            {step}
          </span>
        </li>
      ))}

    </ol>
  );
}

// --------------------------------------------------
// BILLING COUNTRY DISPLAY
// --------------------------------------------------

function BillingCountry({
  country,
}: {
  country: CountryCode;
}) {
  return (
    <div className="mx-auto mt-7 flex w-fit items-center gap-3 rounded-full border border-purple-100 bg-white px-5 py-3 shadow-sm">

      <Icon
        name="globe"
        className="h-5 w-5 text-primary"
      />

      <span className="text-sm text-zinc-500">
        Pricing for
      </span>

      <span className="text-sm font-bold text-zinc-900">
        {country === "IN"
          ? "🇮🇳 India"
          : "🇦🇪 UAE"}
      </span>

    </div>
  );
}

// --------------------------------------------------
// COUNTRY-SPECIFIC PRICING CARDS
// --------------------------------------------------

async function PaidPricingCards() {
  const country =
    detectVisitorCountry(await headers());

  if (!country) {
    return (
      <section className="premium-card mx-auto mt-10 max-w-2xl p-8 text-center sm:p-10">

        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-lavender text-primary">
          <Icon name="globe" className="h-7 w-7" />
        </div>

        <h3 className="mt-5 text-2xl font-extrabold text-zinc-900">
          Contact us for pricing
        </h3>

        <p className="mt-3 text-sm leading-relaxed text-zinc-500">
          Our online pricing is currently available
          for customers in India and the UAE.
          Please contact our team for assistance
          with your resume requirements.
        </p>

        <Link
          href="/contact"
          className="btn-primary mt-6 inline-flex"
        >
          Contact our team
          <Icon name="arrow" />
        </Link>

      </section>
    );
  }

  const pricing =
    getCountryPricing(country);

  const limitedOfferPayAfterOld =
    country === "IN"
      ? "₹800"
      : "AED 40";

  // Resolve service availability on the server.
  //
  // Pricing, checkout and payment creation
  // now share the same availability configuration.

  const availability =
    getPaymentAvailability(country);

  const prepaidAvailable =
    availability.prepaid;

  const payAfterAvailable =
    availability.payAfter;

  return (
    <>

      <BillingCountry country={country} />

      <p className="mt-3 text-center text-xs text-zinc-500">
        Pricing is automatically displayed based
        on your current location.
      </p>

      <div className="mx-auto mt-10 grid max-w-5xl items-stretch gap-6 md:grid-cols-2 lg:gap-8">

        {/* =====================================
            PREPAID OPTION
            ===================================== */}

        <article className="hero-dark relative flex flex-col overflow-hidden rounded-3xl p-6 shadow-xl sm:p-9">

          <div className="relative z-10 flex h-full flex-col">

            <div className="flex flex-wrap items-center justify-between gap-3">

              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-purple-400/20 bg-purple-500/20 text-purple-200">

                <Icon
                  name="payment"
                  className="h-7 w-7"
                />

              </div>

              <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-2 text-xs font-semibold text-emerald-200">

                Save {pricing.savings.formatted}

              </span>

            </div>

            <h3 className="mt-6 text-2xl font-extrabold text-white">
              Prepaid
            </h3>

            <p className="mt-3 text-sm leading-relaxed text-zinc-300">
              Pay upfront and get the same professional
              resume writing service at a lower price.
            </p>

            <div className="mt-7">

              <p className="text-sm text-zinc-400 line-through">
                {pricing.payAfter.formatted}
              </p>

              <p className="font-display mt-1 text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
                {pricing.prepaid.formatted}
              </p>

              <p className="mt-3 text-sm text-purple-200">
                One-time upfront payment
              </p>

            </div>

            <div className="my-7 border-t border-white/10" />

            <h4 className="mb-5 text-sm font-bold text-white">
              How it works
            </h4>

            <PaymentSteps
              steps={PREPAID_STEPS}
              dark
            />

            <div className="mt-auto pt-9">

              {prepaidAvailable ? (

                <Link
                  href="/order"
                  className="btn-primary w-full"
                >
                  Pay now
                  <Icon name="arrow" />
                </Link>

              ) : (

                <Link
                  href="/contact"
                  className="btn-primary w-full"
                >
                  Enquire about prepaid
                  <Icon name="arrow" />
                </Link>

              )}

              <p className="mt-4 text-center text-xs leading-relaxed text-zinc-400">

                {prepaidAvailable
                  ? "Our executive will contact you through WhatsApp after payment."
                  : country === "AE"
                    ? "UAE online payments are currently unavailable."
                    : "Online ordering is currently unavailable."}

              </p>

            </div>

          </div>

        </article>

        {/* =====================================
            PAY-AFTER OPTION
            ===================================== */}

        <article className="premium-card flex flex-col p-6 sm:p-9">

          <div className="flex flex-wrap items-center justify-between gap-3">

            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-lavender text-primary">

              <Icon
                name="wallet"
                className="h-7 w-7"
              />

            </div>

            <span className="rounded-full border border-purple-100 bg-lavender px-3 py-2 text-xs font-semibold text-primary">

              Flexible payment

            </span>

          </div>

          <h3 className="mt-6 text-2xl font-extrabold text-zinc-900">
            Pay after
          </h3>

          <p className="mt-3 text-sm leading-relaxed text-zinc-500">
            Start your resume preparation without
            paying upfront.
          </p>

          <div className="mt-7">

            <p className="text-sm font-medium text-primary">
              No upfront payment
            </p>

            <p className="mt-2 text-sm text-zinc-400 line-through">
              {limitedOfferPayAfterOld}
            </p>

            <p className="font-display mt-1 text-4xl font-extrabold tracking-tight text-zinc-900 sm:text-5xl">
              {pricing.payAfter.formatted}
            </p>

            <p className="mt-3 text-sm text-zinc-500">
              Pay after preparation, before final handover
            </p>

          </div>

          <div className="my-7 border-t border-zinc-100" />

          <h4 className="mb-5 text-sm font-bold text-zinc-900">
            How it works
          </h4>

          <PaymentSteps steps={PAY_AFTER_STEPS} />

          <div className="mt-auto pt-9">

            {payAfterAvailable ? (

              <PayAfterButton key={country} country={country} />

            ) : (

              <Link
                href="/contact"
                className="btn-secondary w-full"
              >
                Enquire about pay after
                <Icon name="arrow" />
              </Link>

            )}

            <p className="mt-4 text-center text-xs leading-relaxed text-zinc-500">
              {payAfterAvailable
                ? "Payment is required before final resume file delivery."
                : "Pay-after online requests are currently unavailable."}
            </p>

          </div>

        </article>

      </div>

    </>
  );
}

// --------------------------------------------------
// PRICING LOADING STATE
// --------------------------------------------------

function PricingSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading regional pricing"
      className="mx-auto mt-10 max-w-5xl"
    >

      <div className="mx-auto h-12 w-52 animate-pulse rounded-full bg-purple-100" />

      <div className="mt-10 grid gap-6 md:grid-cols-2">

        {[1, 2].map((item) => (

          <div
            key={item}
            className="premium-card space-y-5 p-8"
          >

            <div className="h-14 w-14 animate-pulse rounded-2xl bg-purple-100" />

            <div className="h-7 w-32 animate-pulse rounded bg-zinc-100" />

            <div className="h-12 w-40 animate-pulse rounded bg-zinc-100" />

            <div className="h-5 w-full animate-pulse rounded bg-zinc-100" />

            <div className="h-5 w-4/5 animate-pulse rounded bg-zinc-100" />

            <div className="h-5 w-3/4 animate-pulse rounded bg-zinc-100" />

            <div className="h-12 w-full animate-pulse rounded-xl bg-purple-100" />

          </div>

        ))}

      </div>

    </div>
  );
}

// --------------------------------------------------
// SHARED PROFESSIONAL SERVICE INCLUSIONS
// --------------------------------------------------

function ServiceInclusions() {
  return (
    <section className="premium-card mx-auto mt-8 max-w-5xl p-6 sm:p-8">

      <div className="flex items-start gap-4">

        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-lavender text-primary">

          <Icon
            name="sparkles"
            className="h-6 w-6"
          />

        </div>

        <div>

          <h3 className="text-xl font-extrabold text-zinc-900">
            Same professional service
          </h3>

          <p className="mt-2 text-sm leading-relaxed text-zinc-500">
            Both payment options include the same
            professional resume writing service.
            Only the payment timing and price differ.
          </p>

        </div>

      </div>

      <div className="mt-7 grid gap-5 sm:grid-cols-2">

        {SERVICE_FEATURES.map((feature) => (

          <div
            key={feature}
            className="flex items-start gap-3 text-sm leading-relaxed text-zinc-600"
          >

            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-lavender text-primary">

              <Icon
                name="check"
                className="h-3.5 w-3.5"
              />

            </span>

            <span>{feature}</span>

          </div>

        ))}

      </div>

      <p className="mt-6 border-t border-zinc-100 pt-5 text-xs leading-relaxed text-zinc-500">
        Service requirements, turnaround time and
        applicable revision terms will be confirmed
        before work begins.
      </p>

    </section>
  );
}

// --------------------------------------------------
// FREE ATS CHECKER
// --------------------------------------------------

function FreeATSCard() {
  return (
    <section className="premium-card mx-auto mt-8 max-w-5xl p-6 sm:p-9">

      <div className="grid items-center gap-8 md:grid-cols-2">

        <div>

          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-lavender text-primary">

            <Icon
              name="scan"
              className="h-7 w-7"
            />

          </div>

          <p className="section-label mt-5">
            FREE ATS RESUME CHECKER
          </p>

          <h3 className="mt-3 text-2xl font-extrabold text-zinc-900">
            Not sure about your resume?
          </h3>

          <p className="mt-3 text-sm leading-relaxed text-zinc-500">
            Discover your ATS readiness score and
            understand what you can improve before
            applying for your next opportunity.
          </p>

          <p className="font-display mt-5 text-4xl font-extrabold tracking-tight text-primary">
            Free
          </p>

          <p className="mt-2 text-sm text-zinc-500">
            No payment or account required.
          </p>

          <Link
            href="/resume-checker"
            className="btn-secondary mt-6 inline-flex"
          >
            Check my resume
            <Icon name="arrow" />
          </Link>

        </div>

        <div className="rounded-2xl bg-surface p-5 sm:p-6">

          <h4 className="mb-5 text-sm font-bold text-zinc-900">
            What&apos;s included
          </h4>

          <FeatureList features={FREE_FEATURES} />

          <div className="mt-6 flex items-start gap-3 border-t border-zinc-200 pt-5">

            <Icon
              name="whatsapp"
              className="mt-0.5 h-6 w-6 shrink-0 text-green-600"
            />

            <p className="text-xs leading-relaxed text-zinc-500">
              Request your complete free ATS report
              through WhatsApp after checking
              your resume.
            </p>

          </div>

        </div>

      </div>

    </section>
  );
}

// --------------------------------------------------
// TRUST INDICATORS
// --------------------------------------------------

function TrustIndicators() {
  const items: {
    icon: IconName;
    label: string;
  }[] = [
    {
      icon: "globe",
      label: "India & UAE",
    },
    {
      icon: "shield",
      label: "Privacy focused",
    },
    {
      icon: "payment",
      label: "One-time pricing",
    },
    {
      icon: "whatsapp",
      label: "WhatsApp assistance",
    },
  ];

  return (
    <div className="mx-auto mt-10 flex max-w-4xl flex-wrap items-center justify-center gap-x-8 gap-y-5">

      {items.map((item) => (

        <div
          key={item.label}
          className="flex items-center gap-2 text-sm text-zinc-500"
        >

          <Icon
            name={item.icon}
            className="h-5 w-5 text-primary"
          />

          {item.label}

        </div>

      ))}

    </div>
  );
}

// --------------------------------------------------
// MAIN PRICING COMPONENT
// --------------------------------------------------

export default function Pricing() {
  return (
    <section className="section-spacing relative overflow-hidden bg-surface">

      {/* Decorative background */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-40 -top-40 h-96 w-96 rounded-full bg-purple-200/30 blur-3xl"
      />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-40 -left-40 h-96 w-96 rounded-full bg-purple-100/50 blur-3xl"
      />

      <div className="section-container relative z-10">

        {/* Page heading */}

        <div className="mx-auto max-w-2xl text-center">

          <p className="section-label">
            Simple &amp; transparent pricing
          </p>

          <h2 className="section-heading mt-4">
            Invest in your{" "}
            <span className="gradient-text">
              next opportunity.
            </span>
          </h2>

          <p className="section-description mt-5">
            Get a professionally written ATS-friendly
            resume with flexible payment options
            designed around your needs.
          </p>

        </div>

        {/* Dynamic regional pricing */}

        <Suspense fallback={<PricingSkeleton />}>

          <PaidPricingCards />

        </Suspense>

        {/* Common service features */}

        <ServiceInclusions />

        {/* Free ATS checker */}

        <FreeATSCard />

        {/* Trust indicators */}

        <TrustIndicators />

        {/* Customer support */}

        <p className="mt-8 text-center text-sm text-zinc-500">

          Have questions about our services?{" "}

          <Link
            href="/contact"
            className="font-semibold text-primary transition-colors hover:text-primary-dark hover:underline"
          >
            Contact our team
          </Link>

        </p>

      </div>

    </section>
  );
}