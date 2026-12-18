"use client";

import { useState } from "react";

import type {
  StripeDiagnosticResult,
} from "@/lib/admin/stripe-diagnostics";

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

export default function AdminStripeDiagnostics() {
  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const [result, setResult] =
    useState<StripeDiagnosticResult | null>(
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
        "/api/admin/system/stripe",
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
          StripeDiagnosticResult;

      setResult(data);
    } catch {
      setError(
        "Unable to complete the Stripe diagnostic. Check administrator access and server configuration."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="premium-card p-6 lg:col-span-2">
      <h2 className="text-lg font-bold text-zinc-900">
        Stripe production diagnostics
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
          ? "Checking Stripe..."
          : "Run Stripe connection test"}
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
            label="Secret key configured"
            value={yesNo(
              result.secretKeyConfigured
            )}
          />

          <DiagnosticRow
            label="Restricted live key format"
            value={yesNo(
              result.restrictedLiveKey
            )}
          />

          <DiagnosticRow
            label="Publishable key format"
            value={yesNo(
              result.publishableKeyValid
            )}
          />

          <DiagnosticRow
            label="Webhook secret format"
            value={yesNo(
              result.webhookSecretValid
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
            label="Checkout Sessions read"
            value={checkLabel(
              result.checkoutSessions
            )}
          />

          <DiagnosticRow
            label="Payment Intents read"
            value={checkLabel(
              result.paymentIntents
            )}
          />

          <DiagnosticRow
            label="Charges read"
            value={checkLabel(
              result.charges
            )}
          />

          <DiagnosticRow
            label="Stripe API connection"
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
        checkout write access, webhook signatures,
        payment settlement or bank payouts.
        Credentials are never displayed.
      </p>
    </section>
  );
}