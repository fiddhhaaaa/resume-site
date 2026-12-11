import { Suspense } from "react";
import type { Metadata } from "next";

import {
  assertAdmin,
} from "@/lib/admin-guard";

import {
  getAdminAnalytics,
} from "@/lib/admin/analytics";

import AdminAnalytics from "@/components/AdminAnalytics";

export const metadata: Metadata = {
  title: "Admin dashboard",

  robots: {
    index: false,
    follow: false,
  },

  referrer: "no-referrer",
};

async function AnalyticsSection() {
  try {
    const data =
      await getAdminAnalytics();

    return (
      <AdminAnalytics data={data} />
    );
  } catch {
    console.error(
      "Unable to load admin analytics."
    );

    return (
      <div className="mt-8 rounded-xl border border-red-200 bg-red-50 p-6">

        <h2 className="font-bold text-red-800">
          Analytics temporarily unavailable
        </h2>

        <p className="mt-2 text-sm text-red-700">
          Statistics could not be retrieved.
          Please refresh the page and try again.
        </p>

      </div>
    );
  }
}

async function AdminDashboard() {
  await assertAdmin();

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-10 sm:px-6">

      <a
        href="/"
        className="text-sm font-medium text-primary"
      >
        &larr; Posting Global
      </a>

      <header className="mt-6 flex flex-wrap items-end justify-between gap-4">

        <div>

          <p className="section-label">
            ADMINISTRATION
          </p>

          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-zinc-900">
            Admin dashboard
          </h1>

          <p className="mt-2 text-sm text-zinc-500">
            Resume intelligence, customer orders,
            analytics and system administration.
          </p>

        </div>

        <a
          href="/admin"
          className="btn-secondary inline-flex"
        >
          Refresh dashboard
        </a>

      </header>

      <nav
        aria-label="Admin navigation"
        className="mt-6 flex flex-wrap gap-3"
      >

        <a
          href="/admin"
          aria-current="page"
          className="btn-secondary inline-flex"
        >
          Overview
        </a>

        <a
          href="/admin/orders"
          className="btn-secondary inline-flex"
        >
          Order management
        </a>

        <a
          href="/admin/reports"
          className="btn-secondary inline-flex"
        >
          Report management
        </a>

        <a
          href="/admin/system"
          className="btn-secondary inline-flex"
        >
          System monitoring
        </a>

        <a
          href="/admin/privacy"
          className="btn-secondary inline-flex"
        >
          Privacy tools
        </a>

      </nav>

      <Suspense
        fallback={
          <p className="mt-8 text-sm text-zinc-500">
            Loading analytics...
          </p>
        }
      >
        <AnalyticsSection />
      </Suspense>

      <section className="mt-10">

        <h2 className="text-xl font-bold text-zinc-900">
          Administration tools
        </h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">

          <article className="premium-card p-6">

            <h3 className="text-lg font-bold text-zinc-900">
              Order management
            </h3>

            <p className="mt-2 text-sm leading-relaxed text-zinc-500">
              Monitor customer payments,
              resume submissions, order
              progress and completed deliveries.
            </p>

            <a
              href="/admin/orders"
              className="btn-secondary mt-5 inline-flex"
            >
              Open order management
            </a>

          </article>

          <article className="premium-card p-6">

            <h3 className="text-lg font-bold text-zinc-900">
              Report management
            </h3>

            <p className="mt-2 text-sm leading-relaxed text-zinc-500">
              Monitor report retention,
              email activity and expiration.
            </p>

            <a
              href="/admin/reports"
              className="btn-secondary mt-5 inline-flex"
            >
              Open report management
            </a>

          </article>

          <article className="premium-card p-6">

            <h3 className="text-lg font-bold text-zinc-900">
              System monitoring
            </h3>

            <p className="mt-2 text-sm leading-relaxed text-zinc-500">
              Monitor database connectivity,
              configuration and engine versions.
            </p>

            <a
              href="/admin/system"
              className="btn-secondary mt-5 inline-flex"
            >
              Open system monitoring
            </a>

          </article>

          <article className="premium-card p-6">

            <h3 className="text-lg font-bold text-zinc-900">
              Privacy tools
            </h3>

            <p className="mt-2 text-sm leading-relaxed text-zinc-500">
              Process personal data deletion
              requests securely.
            </p>

            <a
              href="/admin/privacy"
              className="btn-secondary mt-5 inline-flex"
            >
              Open privacy tools
            </a>

          </article>

        </div>

      </section>

    </main>
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <p className="p-10 text-center text-sm text-zinc-500">
          Loading admin dashboard...
        </p>
      }
    >
      <AdminDashboard />
    </Suspense>
  );
}