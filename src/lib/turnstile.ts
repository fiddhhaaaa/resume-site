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

    return process.env.NODE_ENV !== "production";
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
        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          secret,
          response: token,
        }),
        cache: "no-store",
      }
    );

    let data: TurnstileResponse;

    try {
      data =
        (await res.json()) as TurnstileResponse;
    } catch {
      console.warn(
        "[Turnstile] Invalid Siteverify response:",
        res.status
      );

      return false;
    }

    const errorCodes = Array.isArray(
      data?.["error-codes"]
    )
      ? data["error-codes"].filter(
          (code) =>
            typeof code === "string" &&
            /^[a-z0-9-]{1,80}$/.test(code)
        )
      : [];

    if (!res.ok || data?.success !== true) {
      console.warn(
        "[Turnstile] Verification rejected:",
        {
          httpStatus: res.status,
          errorCodes:
            errorCodes.length > 0
              ? errorCodes
              : ["unknown"],
        }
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
