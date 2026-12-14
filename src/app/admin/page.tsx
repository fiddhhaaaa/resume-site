
import { Suspense } from "react";
import type { Metadata } from "next";

import { assertAdmin } from "@/lib/admin-guard";
import { getAdminAnalytics } from "@/lib/admin/analytics";

import AdminAnalytics from "@/components/AdminAnalytics";

export const metadata: Metadata = {
  title: "Admin dashboard",

  robots: {
    index: false,
    follow: false,
  },

  referrer: "no-referrer",
};

// --------------------------------------------------
// Admin navigation
// --------------------------------------------------

const NAVIGATION = [
  {
    label: "Overview",
    href: "/admin",
  },
  {
    label: "Reports",
    href: "/admin/reports",
  },
  {
    label: "Orders",
    href: "/admin/orders",
  },
  {
    label: "System",
    href: "/admin/system",
  },
  {
    label: "Privacy",
    href: "/admin/privacy",
  },
];

// --------------------------------------------------
// Analytics section
// --------------------------------------------------

async function AnalyticsSection() {
  try {
    const data = await getAdminAnalytics();

    return <AdminAnalytics data={data} />;
  } catch {
    console.error(
      "Unable to load admin analytics."
    );

    return (
      <div
        className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5"
        role="alert"
      >

        <h2 className="font-semibold text-red-800">
          Analytics temporarily unavailable
        </h2>

        <p className="mt-1 text-sm text-red-700">
          Unable to retrieve dashboard statistics.
        </p>

        <a
          href="/admin"
          className="mt-3 inline-flex text-sm font-semibold text-red-800 underline"
        >
          Try again
        </a>

      </div>
    );
  }
}

// --------------------------------------------------
// Analytics loading state
// --------------------------------------------------

function AnalyticsLoading() {
  return (
    <div
      className="mt-6 space-y-4"
      role="status"
      aria-label="Loading dashboard analytics"
    >

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">

        {Array.from(
          { length: 4 },
          (_, index) => (
            <div
              key={index}
              className="animate-pulse rounded-xl border border-zinc-200 bg-white p-4"
              aria-hidden="true"
            >

              <div className="h-3 w-24 rounded bg-zinc-100" />

              <div className="mt-4 h-7 w-16 rounded bg-zinc-100" />

            </div>
          )
        )}

      </div>

      <p className="text-sm text-zinc-500">
        Loading dashboard...
      </p>

    </div>
  );
}

// --------------------------------------------------
// Protected admin dashboard
// --------------------------------------------------

async function AdminDashboard() {
  await assertAdmin();

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-6 sm:px-6 lg:py-8">

      {/* Dashboard header */}

      <header className="flex flex-wrap items-center justify-between gap-4">

        <div>

          <a
            href="/"
            className="text-xs font-semibold tracking-wide text-primary"
          >
            POSTING GLOBAL
          </a>

          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
            Dashboard
          </h1>

          <p className="mt-1 text-sm text-zinc-500">
            Business performance and customer operations
          </p>

        </div>

        <a
          href="/admin"
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:border-purple-200 hover:bg-purple-50 hover:text-primary"
        >

          <svg
            xmlns="http://www.w3.org/2000/svg"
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
            <path d="M20 7v5h-5" />
            <path d="M4 17v-5h5" />
            <path d="M6 7a8 8 0 0 1 13 2l1 3" />
            <path d="M18 17a8 8 0 0 1-13-2l-1-3" />
          </svg>

          Refresh

        </a>

      </header>

      {/* Compact navigation */}

      <nav
        aria-label="Admin navigation"
        className="mt-5 flex flex-wrap items-center gap-x-1 gap-y-2 border-b border-zinc-200 pb-3"
      >

        {NAVIGATION.map((item) => {
          const isActive =
            item.href === "/admin";

          return (
            <a
              key={item.href}
              href={item.href}
              aria-current={
                isActive ? "page" : undefined
              }
              className={
                "rounded-lg px-3 py-2 text-sm font-medium transition-colors " +
                (
                  isActive
                    ? "bg-purple-50 font-semibold text-primary"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                )
              }
            >
              {item.label}
            </a>
          );
        })}

      </nav>

      {/* Business analytics */}

      <Suspense
        fallback={<AnalyticsLoading />}
      >
        <AnalyticsSection />
      </Suspense>

    </main>
  );
}

// --------------------------------------------------
// Page entry point
// --------------------------------------------------

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <p
          className="p-8 text-center text-sm text-zinc-500"
          role="status"
        >
          Loading dashboard...
        </p>
      }
    >
      <AdminDashboard />
    </Suspense>
  );
}
