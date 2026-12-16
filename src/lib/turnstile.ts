type TurnstileResponse = {
  success?: boolean;
  "error-codes"?: string[];
};

// true: the visitor passed the check.
// false: refuse the request.
export async function verifyTurnstile(
  token: unknown
): Promise<boolean> {
  const secret =
    process.env.TURNSTILE_SECRET_KEY?.trim();

  if (!secret) {
    console.warn(
      "[Turnstile] Secret key is not configured."
    );

    // Allow local development only.
    return (
      process.env.NODE_ENV !== "production"
    );
  }

  if (
    typeof token !== "string" ||
    token.trim().length === 0 ||
    token.length > 2048
  ) {
    console.warn(
      "[Turnstile] Missing or invalid verification token."
    );

    return false;
  }

  try {
    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        body: new URLSearchParams({
          secret,
          response: token,
        }),
        cache: "no-store",
      }
    );

    if (!res.ok) {
      console.warn(
        "[Turnstile] Siteverify HTTP failure:",
        res.status
      );

      return false;
    }

    const data =
      (await res.json()) as TurnstileResponse;

    if (data.success !== true) {
      console.warn(
        "[Turnstile] Verification rejected:",
        data["error-codes"] ?? ["unknown"]
      );

      return false;
    }

    return true;
  } catch {
    console.error(
      "[Turnstile] Siteverify request failed."
    );

    return false;
  }
}