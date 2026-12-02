import { Suspense } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { formatPrice, resolveCountry } from "@/lib/pricing";

async function PriceText() {
  const store = await cookies();

  return (
    <>
      {formatPrice(
        resolveCountry(store.get("country")?.value)
      )}
    </>
  );
}

const FREE_FEATURES = [
  "ATS readiness score out of 100",
  "Category-wise performance analysis",
  "Keyword and skills assessment",
  "Priority improvement recommendations",
  "Complete ATS report by email",
  "India and UAE job market analysis",
];

const PAID_FEATURES = [
  "ATS-friendly resume in PDF and Word",
  "Written by a professional resume writer",
  "Cover letter",
  "Free changes for 7 days",
];

// Keep paid checkout disabled until the order page,
// payment gateway and service terms are ready.
const ORDERS_ENABLED = false;

type IconName =
  | "scan"
  | "sparkles"
  | "check"
  | "arrow"
  | "shield"
  | "globe"
  | "payment"
  | "mail";

function Icon({
  name,
  className = "h-5 w-5",
}: {
  name: IconName;
  className?: string;
}) {
  const paths: Record<IconName, React.ReactNode> = {
    scan: (
      <>
        <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3M21 16v3a2 2 0 0 1-2 2h-3M3 12h18" />
      </>
    ),
    sparkles: (
      <>
        <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z" />
        <path d="M5 2v4M3 4h4M20 18v4M18 20h4" />
      </>
    ),
    check: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m8 12 3 3 5-6" />
      </>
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
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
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

export default function Pricing() {
  return (
    <section className="section-spacing relative overflow-hidden bg-surface">

      {/* DECORATIVE BACKGROUND */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-40 -top-40 h-96 w-96 rounded-full bg-purple-200/30 blur-3xl"
      />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-40 -left-40 h-96 w-96 rounded-full bg-purple-100/50 blur-3xl"
      />

      <div className="section-container relative z-10">

        {/* SECTION HEADER */}

        <div className="mx-auto max-w-2xl text-center">

          <p className="section-label">
            Simple & transparent pricing
          </p>

          <h2 className="section-heading mt-4">
            Invest in your{" "}
            <span className="gradient-text">
              next opportunity.
            </span>
          </h2>

          <p className="section-description mt-5">
            Whether you&apos;re starting your career
            or taking the next step, choose the
            resume service that works for you.
          </p>

        </div>

        {/* PRICING CARDS */}

        <div className="mx-auto mt-14 grid max-w-5xl items-stretch gap-6 md:grid-cols-2 lg:gap-8">

          {/* FREE ATS CHECKER */}

          <article className="premium-card flex flex-col p-6 sm:p-9">

            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-lavender text-primary">

              <Icon
                name="scan"
                className="h-7 w-7"
              />

            </div>

            <h3 className="mt-6 text-2xl font-extrabold text-zinc-900">
              ATS Resume Check
            </h3>

            <p className="mt-3 text-sm leading-relaxed text-zinc-500">
              Understand how your resume performs
              and discover what you can improve.
            </p>

            {/* FREE PRICE */}

            <div className="mt-8">

              <p className="font-display text-5xl font-extrabold tracking-tight text-zinc-900">
                Free
              </p>

              <p className="mt-3 text-sm text-zinc-500">
                No payment or account required
              </p>

            </div>

            <div className="my-7 border-t border-zinc-100" />

            <p className="text-sm font-bold text-zinc-900">
              What&apos;s included
            </p>

            <ul className="mt-5 space-y-4">

              {FREE_FEATURES.map((feature) => (
                <li
                  key={feature}
                  className="flex items-start gap-3 text-sm leading-relaxed text-zinc-600"
                >

                  <Icon
                    name="check"
                    className="mt-0.5 h-5 w-5 shrink-0 text-primary"
                  />

                  <span>{feature}</span>

                </li>
              ))}

            </ul>

            {/* FREE CTA */}

            <div className="mt-auto pt-9">

              <Link
                href="/#resume-checker"
                className="btn-secondary w-full"
              >
                Check my resume

                <Icon name="arrow" />
              </Link>

              <p className="mt-4 text-center text-xs text-zinc-400">
                Discover your ATS score for free.
              </p>

            </div>

          </article>

          {/* PROFESSIONAL RESUME REWRITE */}

          <article className="hero-dark relative flex flex-col overflow-hidden rounded-3xl p-6 shadow-xl sm:p-9">

            <div className="relative z-10 flex h-full flex-col">

              <div className="flex items-center justify-between gap-3">

                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-purple-400/20 bg-purple-500/20 text-purple-200">

                  <Icon
                    name="sparkles"
                    className="h-7 w-7"
                  />

                </div>

                <span className="rounded-full border border-purple-400/20 bg-purple-500/10 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-purple-200">

                  Professional service

                </span>

              </div>

              <h3 className="mt-6 text-2xl font-extrabold text-white">
                Professional Resume Rewrite
              </h3>

              <p className="mt-3 text-sm leading-relaxed text-zinc-300">
                Get professional assistance to create
                a stronger resume for your next
                career opportunity.
              </p>

              {/* DYNAMIC COUNTRY PRICE */}

              <div className="mt-8">

                <div className="font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl">

                  <Suspense
                    fallback={
                      <span className="inline-block h-12 w-40 animate-pulse rounded-lg bg-white/10" />
                    }
                  >
                    <PriceText />
                  </Suspense>

                </div>

                <p className="mt-3 text-sm text-purple-200">
                  One-time payment
                </p>

              </div>

              <div className="my-7 border-t border-white/10" />

              <p className="text-sm font-bold text-white">
                Planned service inclusions
              </p>

              <ul className="mt-5 space-y-4">

                {PAID_FEATURES.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-start gap-3 text-sm leading-relaxed text-zinc-200"
                  >

                    <Icon
                      name="check"
                      className="mt-0.5 h-5 w-5 shrink-0 text-purple-300"
                    />

                    <span>{feature}</span>

                  </li>
                ))}

              </ul>

              <p className="mt-4 text-xs leading-relaxed text-zinc-400">
                Final service inclusions and revision
                terms will be confirmed before launch.
              </p>

              {/* PROFESSIONAL SERVICE CTA */}

              <div className="mt-auto pt-9">

                {ORDERS_ENABLED ? (
                  <Link
                    href="/order"
                    className="btn-primary w-full"
                  >
                    Get my resume rewritten

                    <Icon name="arrow" />
                  </Link>
                ) : (
                  <Link
                    href="/contact"
                    className="btn-primary w-full"
                  >
                    Enquire about resume writing

                    <Icon name="mail" />
                  </Link>
                )}

                <p className="mt-4 text-center text-xs text-zinc-400">

                  {ORDERS_ENABLED
                    ? "Professional resume writing service."
                    : "Online ordering coming soon."}

                </p>

              </div>

            </div>

          </article>

        </div>

        {/* TRUST INDICATORS */}

        <div className="mx-auto mt-10 flex max-w-4xl flex-wrap items-center justify-center gap-x-8 gap-y-5">

          <div className="flex items-center gap-2 text-sm text-zinc-500">

            <Icon
              name="globe"
              className="h-5 w-5 text-primary"
            />

            India & UAE

          </div>

          <div className="flex items-center gap-2 text-sm text-zinc-500">

            <Icon
              name="shield"
              className="h-5 w-5 text-primary"
            />

            Privacy focused

          </div>

          <div className="flex items-center gap-2 text-sm text-zinc-500">

            <Icon
              name="payment"
              className="h-5 w-5 text-primary"
            />

            One-time pricing

          </div>

          <div className="flex items-center gap-2 text-sm text-zinc-500">

            <Icon
              name="mail"
              className="h-5 w-5 text-primary"
            />

            Customer support

          </div>

        </div>

        {/* CONTACT LINK */}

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