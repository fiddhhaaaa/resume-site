import type { Metadata } from "next";

import AdminLoginForm from
  "@/components/AdminLoginForm";

export const metadata: Metadata = {
  title: "Admin login",

  robots: {
    index: false,
    follow: false,
  },

  referrer: "no-referrer",
};

export default function AdminLoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-5 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="font-display text-3xl font-extrabold tracking-tight text-zinc-900">
            posting
            <span className="text-primary">
              .
            </span>
          </div>

          <p className="mt-1 text-[10px] font-semibold tracking-[0.35em] text-zinc-500">
            GLOBAL
          </p>
        </div>

        <section className="rounded-2xl border border-zinc-200 bg-white p-7 shadow-sm sm:p-8">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
              Welcome back
            </h1>

            <p className="mt-2 text-sm leading-relaxed text-zinc-500">
              Sign in to your admin workspace.
            </p>
          </div>

          <AdminLoginForm />
        </section>

        <p className="mt-6 text-center text-xs text-zinc-400">
          Authorized personnel only
        </p>
      </div>
    </main>
  );
}