"use client";

import {
  useState,
  type FormEvent,
} from "react";

export default function AdminLoginForm() {
  const [username, setUsername] =
    useState("");

  const [password, setPassword] =
    useState("");

  const [showPassword, setShowPassword] =
    useState(false);

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) {
      return;
    }

    setError("");
    setLoading(true);

    try {
      const response = await fetch(
        "/api/admin/login",
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          credentials: "same-origin",

          cache: "no-store",

          body: JSON.stringify({
            username,
            password,
          }),
        }
      );

      const result = await response
        .json()
        .catch(() => null);

      if (
        !response.ok ||
        result?.ok !== true
      ) {
        setError(
          typeof result?.error === "string"
            ? result.error
            : "Unable to sign in. Try again."
        );

        return;
      }

      setPassword("");

      window.location.replace("/admin");
    } catch {
      setError(
        "Unable to connect. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-8 space-y-5"
    >
      <div>
        <label
          htmlFor="admin-username"
          className="mb-2 block text-sm font-medium text-zinc-700"
        >
          Username
        </label>

        <input
          id="admin-username"
          name="username"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={256}
          value={username}
          disabled={loading}
          onChange={(event) =>
            setUsername(event.target.value)
          }
          placeholder="Enter your username"
          className="w-full rounded-lg border border-zinc-200 bg-white px-4 py-3 text-sm outline-none focus:border-primary"
        />
      </div>

      <div>
        <label
          htmlFor="admin-password"
          className="mb-2 block text-sm font-medium text-zinc-700"
        >
          Password
        </label>

        <div className="relative">
          <input
            id="admin-password"
            name="password"
            type={
              showPassword
                ? "text"
                : "password"
            }
            autoComplete="current-password"
            required
            maxLength={1024}
            value={password}
            disabled={loading}
            onChange={(event) =>
              setPassword(event.target.value)
            }
            placeholder="Enter your password"
            className="w-full rounded-lg border border-zinc-200 bg-white py-3 pl-4 pr-16 text-sm outline-none focus:border-primary"
          />

          <button
            type="button"
            aria-controls="admin-password"
            aria-pressed={showPassword}
            onClick={() =>
              setShowPassword(
                (current) => !current
              )
            }
            className="absolute inset-y-0 right-3 text-xs font-medium text-zinc-500 hover:text-zinc-900"
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={
          loading ||
          !username ||
          !password
        }
        className="w-full rounded-lg bg-zinc-900 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-zinc-700 disabled:opacity-50"
      >
        {loading ? "Signing in..." : "Sign in"}
      </button>
    </form>
  );
}