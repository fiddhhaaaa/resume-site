"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const CYCLE_MS = 2 * 60 * 60 * 1000;
const STORAGE_KEY = "posting-global-offer-cycle-start";

type Countdown = {
  hours: number;
  minutes: number;
  seconds: number;
};

function getCountdown(): Countdown {
  const now = Date.now();
  const storedStart = Number(
    window.localStorage.getItem(STORAGE_KEY)
  );
  const start =
    Number.isFinite(storedStart) && storedStart > 0
      ? storedStart
      : now;

  if (!Number.isFinite(storedStart) || storedStart <= 0) {
    window.localStorage.setItem(STORAGE_KEY, String(start));
  }

  const elapsed = (now - start) % CYCLE_MS;
  const remaining =
    elapsed === 0
      ? CYCLE_MS
      : CYCLE_MS - elapsed;

  return {
    hours: Math.floor(remaining / 3_600_000),
    minutes: Math.floor((remaining / 60_000) % 60),
    seconds: Math.floor((remaining / 1_000) % 60),
  };
}

function CountdownUnit({
  value,
  label,
}: {
  value: number;
  label: string;
}) {
  return (
    <div className="w-[54px] rounded-lg border border-white/15 bg-black/20 px-2 py-2 text-center">
      <span className="block font-display text-lg font-extrabold text-white">
        {String(value).padStart(2, "0")}
      </span>
      <span className="text-[8px] font-bold uppercase tracking-widest text-purple-200">
        {label}
      </span>
    </div>
  );
}

export default function LimitedOfferBanner({
  className = "",
}: {
  className?: string;
}) {
  const [countdown, setCountdown] =
    useState<Countdown>({
      hours: 2,
      minutes: 0,
      seconds: 0,
    });

  useEffect(() => {
    const update = () => setCountdown(getCountdown());

    update();
    const timer = window.setInterval(update, 1_000);

    return () => window.clearInterval(timer);
  }, []);

  return (
    <aside
      aria-label="Limited time offer"
      className={`relative w-full rounded-2xl border border-purple-300/25 bg-[#21182e]/95 p-4 text-white shadow-2xl backdrop-blur-xl sm:max-w-[420px] lg:fixed lg:left-4 lg:top-[84px] lg:z-40 lg:w-[270px] lg:max-w-[270px] ${className}`}
    >
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 animate-pulse rounded-full bg-amber-300" />
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-200">
          Limited time offer
        </p>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-[auto_1fr] sm:items-center">
        <span className="hidden text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400 sm:block">
          Offer ends in
        </span>
        <div className="grid grid-cols-3 gap-2">
          <CountdownUnit value={countdown.hours} label="hrs" />
          <CountdownUnit value={countdown.minutes} label="min" />
          <CountdownUnit value={countdown.seconds} label="sec" />
        </div>
      </div>

      <Link
        href="/pricing"
        className="btn-primary mt-4 w-full text-center !px-3 !py-2.5"
      >
        Claim offer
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
          <path d="M5 12h14" />
          <path d="m12 5 7 7-7 7" />
        </svg>
      </Link>
    </aside>
  );
}
