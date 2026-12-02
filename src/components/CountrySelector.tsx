
"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { CountryCode } from "@/config/prices";

export default function CountrySelector({
  current,
}: {
  current: CountryCode;
}) {
  const router = useRouter();

  const [selected, setSelected] =
    useState<CountryCode>(current);

  const [isPending, startTransition] = useTransition();

  function change(e: React.ChangeEvent<HTMLSelectElement>) {
    const country = e.target.value;

    if (country !== "IN" && country !== "AE") {
      return;
    }

    setSelected(country);

    const secure =
      window.location.protocol === "https:"
        ? "; Secure"
        : "";

    document.cookie =
      `country=${country}; path=/; max-age=31536000; SameSite=Lax${secure}`;

    startTransition(() => {
      router.refresh();
    });
  }

  return (
    <div className="relative flex shrink-0 items-center">

      {/* GLOBE ICON - DESKTOP */}

      <svg
        className="pointer-events-none absolute left-3 hidden h-[17px] w-[17px] text-purple-300 lg:block"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18" />
        <ellipse cx="12" cy="12" rx="4" ry="9" />
      </svg>

      {/* COUNTRY DROPDOWN */}

      <select
        value={selected}
        onChange={change}
        disabled={isPending}
        aria-label="Choose your country and currency"
        aria-busy={isPending}
        className="h-10 w-[72px] cursor-pointer appearance-none rounded-lg border border-white/15 bg-[#242424] pl-2 pr-5 text-xs font-medium text-transparent transition-colors hover:border-purple-400 focus:border-purple-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 disabled:cursor-wait disabled:opacity-70 lg:h-11 lg:w-[155px] lg:rounded-xl lg:pl-9 lg:pr-9 lg:text-sm lg:text-white"
      >
        <option
          value="IN"
          className="bg-[#242424] text-white"
        >
          India (₹)
        </option>

        <option
          value="AE"
          className="bg-[#242424] text-white"
        >
          UAE (AED)
        </option>
      </select>

      {/* COMPACT MOBILE LABEL */}

      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-2 text-xs font-semibold text-white lg:hidden"
      >
        {selected === "IN" ? "IN ₹" : "UAE"}
      </span>

      {/* DROPDOWN ARROW */}

      <div className="pointer-events-none absolute right-1.5 flex items-center lg:right-3">

        {isPending ? (
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-purple-300/30 border-t-purple-300" />
        ) : (
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-zinc-400"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        )}

      </div>

    </div>
  );
}
