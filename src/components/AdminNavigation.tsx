"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";

const navigation = [
  {
    label: "Dashboard",
    href: "/admin",
  },
  {
    label: "Customers",
    href: "/admin/customers",
  },
  {
    label: "ATS Reports",
    href: "/admin/reports",
  },
];

export default function AdminNavigation() {
  const pathname = usePathname();

  const [loggingOut, setLoggingOut] =
    useState(false);

  const [error, setError] = useState("");

  if (pathname === "/admin/login") {
    return null;
  }

  async function logout() {
    if (loggingOut) return;

    setLoggingOut(true);
    setError("");

    try {
      const response = await fetch(
        "/api/admin/logout",
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
        }
      );

      if (
        response.ok ||
        response.status === 401
      ) {
        window.location.replace("/admin/login");
        return;
      }

      setError("Unable to sign out. Try again.");
    } catch {
      setError("Unable to connect. Try again.");
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <header className="border-b border-zinc-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 py-5">
          <a href="/admin" className="inline-block">
            <div className="font-display text-2xl font-extrabold tracking-tight text-zinc-900">
              posting
              <span className="text-primary">.</span>
            </div>

            <div className="text-[9px] font-semibold tracking-[0.3em] text-zinc-500">
              GLOBAL
            </div>
          </a>

          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-zinc-500 sm:inline">
              Admin workspace
            </span>

            <button
              type="button"
              onClick={logout}
              disabled={loggingOut}
              className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M10 17l5-5-5-5" />
                <path d="M15 12H3" />
                <path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" />
              </svg>

              {loggingOut
                ? "Signing out..."
                : "Logout"}
            </button>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        <nav
          aria-label="Admin navigation"
          className="flex flex-wrap items-center gap-1 pb-3 sm:gap-2"
        >
          {navigation.map((item) => {
            const active =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname === item.href ||
                  pathname.startsWith(
                    item.href + "/"
                  );

            return (
              <a
                key={item.href}
                href={item.href}
                aria-current={
                  active ? "page" : undefined
                }
                className={
                  "rounded-lg px-3 py-2 text-sm font-medium transition-colors " +
                  (active
                    ? "bg-purple-50 text-primary"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900")
                }
              >
                {item.label}
              </a>
            );
          })}

          <details className="relative ml-auto">
            <summary className="cursor-pointer list-none rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100">
              Settings
              <span className="ml-1">▾</span>
            </summary>

            <div className="absolute right-0 z-50 mt-2 w-48 rounded-xl border border-zinc-200 bg-white p-1 shadow-lg">
              <a
                href="/admin/service-requests"
                className="block rounded-lg px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-100"
              >
                Service requests
              </a>

              <a
                href="/admin/system"
                className="block rounded-lg px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-100"
              >
                System
              </a>

              <a
                href="/admin/privacy"
                className="block rounded-lg px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-100"
              >
                Privacy
              </a>

              <a
                href="/"
                className="block rounded-lg px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-100"
              >
                View website
              </a>
            </div>
          </details>
        </nav>
      </div>
    </header>
  );
}