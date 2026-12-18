"use client";

import { useState } from "react";

import type {
  RazorpayDiagnosticResult,
} from "@/lib/admin/razorpay-diagnostics";

function DiagnosticRow({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  const passed =
    value === "Passed" ||
    value === "Yes" ||
    value === "Disabled";

  return (
    <div className="flex items-center justify-between gap-4 border-b border-zinc-100 py-3 last:border-0">
      <span className="text-sm text-zinc-600">
        {label}
      </span>

      <span
        className={
          "rounded-full px-3 py-1 text-xs font-semibold " +
          (
            passed
              ? "bg-green-50 text-green-700"
              : "bg-amber-50 text-amber-700"
          )
        }
      >
        {value}
      </span>
    </div>
  );
}

function yesNo(value: boolean): string {
  return value ? "Yes" : "No";
}

function checkLabel(
  value: "passed" | "failed" | "not-run"
): string {
  if (value === "passed") {
    return "Passed";
  }

  if (value === "failed") {
    return "Failed";
  }

  return "Not run";
}

export default function AdminRazorpayDiagnostics() {
  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const [result, setResult] =
    useState<RazorpayDiagnosticResult | null>(
      null
    );

  async function runTest() {
    if (loading) {
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);

    try {
      const response = await fetch(
        "/api/admin/system/razorpay",
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
        }
      );

      if (!response.ok) {
        throw new Error(
          "Diagnostic unavailable."
        );
      }

      const data =
        await response.json() as
          RazorpayDiagnosticResult;

      setResult(data);
    } catch {
      setError(
        "Unable to complete the Razorpay diagnostic. Check administrator access and server configuration."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="premium-card p-6 lg:col-span-2">
      <h2 className="text-lg font-bold text-zinc-900">
        Razorpay production diagnostics
      </h2>

      <p className="mt-2 text-sm text-zinc-500">
        Verify live API credentials and read
        permissions without enabling payments
        or creating transactions.
      </p>

      <button
        type="button"
        onClick={runTest}
        disabled={loading}
        className="btn-secondary mt-4 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading
          ? "Checking Razorpay..."
          : "Run Razorpay connection test"}
      </button>

      {error && (
        <p
          role="alert"
          className="mt-4 text-sm text-red-600"
        >
          {error}
        </p>
      )}

      {result && (
        <div
          className="mt-5"
          aria-live="polite"
        >
          <DiagnosticRow
            label="Production environment"
            value={yesNo(result.production)}
          />

          <DiagnosticRow
            label="Razorpay provider configured"
            value={yesNo(
              result.providerConfigured
            )}
          />

          <DiagnosticRow
            label="Live key ID format"
            value={yesNo(
              result.keyIdValid
            )}
          />

          <DiagnosticRow
            label="Key secret configured"
            value={yesNo(
              result.keySecretConfigured
            )}
          />

          <DiagnosticRow
            label="Webhook secret configured"
            value={yesNo(
              result.webhookSecretConfigured
            )}
          />

          <DiagnosticRow
            label="Live payments"
            value={
              result.livePaymentsDisabled
                ? "Disabled"
                : "Not confirmed disabled"
            }
          />

          <DiagnosticRow
            label="Sandbox payments"
            value={
              result.sandboxDisabled
                ? "Disabled"
                : "Not confirmed disabled"
            }
          />

          <DiagnosticRow
            label="Orders read access"
            value={checkLabel(
              result.ordersRead
            )}
          />

          <DiagnosticRow
            label="Payments read access"
            value={checkLabel(
              result.paymentsRead
            )}
          />

          <DiagnosticRow
            label="Razorpay API connection"
            value={
              result.connected
                ? "Passed"
                : "Not verified"
            }
          />

          <p className="mt-4 text-xs text-zinc-500">
            Last checked: {result.checkedAt}
          </p>
        </div>
      )}

      <p className="mt-4 text-xs text-zinc-500">
        Read-only diagnostic. Does not verify
        merchant eligibility, order creation,
        webhook signatures, payment methods,
        settlement or bank payouts.
        Credentials are never displayed.
      </p>
    </section>
  );
}