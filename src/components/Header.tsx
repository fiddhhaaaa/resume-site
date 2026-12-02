
import { Suspense } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import CountrySelector from "./CountrySelector";
import MobileMenu from "./MobileMenu";
import { resolveCountry } from "@/lib/pricing";

async function Selector() {
  const store = await cookies();

  return (
    <CountrySelector
      current={resolveCountry(store.get("country")?.value)}
    />
  );
}

const NAV_LINKS = [
  { label: "Home", href: "/" },
  { label: "ATS Checker", href: "/resume-checker" },
  { label: "Contact", href: "/contact" },
];

export default function Header() {
  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#191919]/95 text-white backdrop-blur-xl">

      <div className="section-container flex h-[64px] items-center justify-between gap-2 !px-4 sm:h-[76px] sm:gap-4 sm:!px-6">

        {/* BRAND LOGO */}

        <Link
          href="/"
          aria-label="Posting Global homepage"
          className="group flex shrink-0 flex-col"
        >
          <span className="font-display text-[25px] font-extrabold italic leading-none tracking-[-0.07em] text-white transition-colors group-hover:text-purple-200 sm:text-[30px]">
            posting
            <span className="text-purple-400">.</span>
          </span>

          <span className="mt-1 text-right text-[8px] font-semibold uppercase tracking-[0.35em] text-zinc-300 sm:text-[9px]">
            Global
          </span>
        </Link>

        {/* DESKTOP NAVIGATION */}

        <nav
          aria-label="Main navigation"
          className="hidden items-center gap-6 lg:flex xl:gap-8"
        >
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="group relative whitespace-nowrap py-2 text-sm font-medium text-zinc-300 transition-colors hover:text-white"
            >
              {link.label}

              <span className="absolute bottom-0 left-0 h-[2px] w-0 rounded-full bg-purple-400 transition-all duration-300 group-hover:w-full" />
            </Link>
          ))}
        </nav>

        {/* RIGHT SIDE ACTIONS */}

        <div className="flex min-w-0 items-center gap-2 sm:gap-3">

          {/* PRICING BUTTON */}

          <Link
            href="/pricing"
            className="flex min-h-[40px] shrink-0 items-center justify-center rounded-lg border border-purple-400/30 bg-purple-500/10 px-2.5 text-xs font-semibold text-purple-200 transition-colors hover:border-purple-400/60 hover:bg-purple-500/20 sm:px-4 sm:text-sm"
          >
            Pricing
          </Link>

          {/* COUNTRY SELECTOR */}

          <div className="header-country shrink-0">
            <Suspense
              fallback={
                <div className="h-10 w-24 animate-pulse rounded-lg bg-white/10 sm:w-32" />
              }
            >
              <Selector />
            </Suspense>
          </div>

          {/* DESKTOP CTA */}

          <div className="hidden lg:block">
            <Link
              href="/resume-checker"
              className="btn-primary whitespace-nowrap !px-5 !py-3"
            >
              Get started

              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M7 17 17 7M7 7h10v10" />
              </svg>
            </Link>
          </div>

          {/* MOBILE NAVIGATION */}

          <MobileMenu links={NAV_LINKS} />

        </div>

      </div>

    </header>
  );
}
