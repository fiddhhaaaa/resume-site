"use client";

import { useState, type FormEvent } from "react";

export default function PrivacyTool() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (loading) return;

    const normalizedEmail = email.trim().toLowerCase();

    setError("");
    setMessage("");

    if (!normalizedEmail) {
      setError("Enter a valid email address.");
      return;
    }

    const confirmed = window.confirm(
      "Permanently delete the data for " +
        normalizedEmail +
        "? This cannot be undone."
    );

    if (!confirmed) {
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("/admin/privacy/delete", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: normalizedEmail,
        }),
      });

      if (res.status === 401) {
        throw new Error(
          "Authentication required. Refresh the page and sign in again."
        );
      }

      if (res.status === 403) {
        throw new Error(
          "Request forbidden. Check the website configuration."
        );
      }

      if (res.status === 429) {
        throw new Error(
          "Too many requests. Please try again later."
        );
      }

      const contentType =
        res.headers.get("content-type") ?? "";

      if (!contentType.includes("application/json")) {
        throw new Error(
          "Unexpected server response (HTTP " +
            res.status +
            "). Check the server logs and verify the deletion result before retrying."
        );
      }

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        throw new Error(
          typeof data?.error === "string"
            ? data.error
            : "Unable to complete deletion."
        );
      }

      if (
        data?.ok !== true ||
        !Number.isInteger(data.leads) ||
        !Number.isInteger(data.orders) ||
        data.leads < 0 ||
        data.orders < 0
      ) {
        throw new Error(
          "The server returned an unexpected deletion result. Verify the database before retrying."
        );
      }

      if (data.leads === 0 && data.orders === 0) {
        setMessage(
          "No matching email records or orders were found."
        );
      } else {
        setMessage(
          "Done. Removed " +
            data.leads +
            " email record(s) and erased personal data from " +
            data.orders +
            " order(s). Payment records were preserved."
        );
      }

      setEmail("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="mt-6 max-w-md"
      autoComplete="off"
    >
      <label
        htmlFor="privacyEmail"
        className="text-sm font-medium"
      >
        Email address of the person
      </label>

      <input
        id="privacyEmail"
        type="email"
        required
        maxLength={254}
        autoComplete="off"
        disabled={loading}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
      />

      {error && (
        <p
          role="alert"
          className="mt-3 text-sm text-red-600"
        >
          {error}
        </p>
      )}

      {message && (
        <p
          role="status"
          className="mt-3 text-sm text-green-700"
        >
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={loading || !email.trim()}
        className="mt-4 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
      >
        {loading
          ? "Deleting..."
          : "Delete this person's data"}
      </button>
    </form>
  );
}