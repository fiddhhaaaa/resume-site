import {
  NextRequest,
  NextResponse,
} from "next/server";

import { allow } from "@/lib/rate-limit";

import {
  recordWebsiteVisit,
} from "@/lib/website-visits";

const COOKIE_NAME = "pg_visit_session";

const SESSION_SECONDS = 30 * 60;

const HEADERS = {
  "Cache-Control": "no-store",
};

function success() {
  return NextResponse.json(
    { ok: true },
    { headers: HEADERS }
  );
}

export async function POST(
  req: NextRequest
) {
  try {
    const origin = req.headers.get("origin");

    const fetchSite =
      req.headers.get("sec-fetch-site");

    if (
      !origin ||
      origin !== req.nextUrl.origin ||
      (
        fetchSite !== null &&
        fetchSite !== "same-origin"
      )
    ) {
      return NextResponse.json(
        { ok: false },
        {
          status: 403,
          headers: HEADERS,
        }
      );
    }

    const userAgent =
      req.headers.get("user-agent") ?? "";

    if (
      !userAgent ||
      /bot|crawler|spider|headless|curl|wget|preview|monitor/i.test(
        userAgent
      )
    ) {
      return success();
    }

    if (
      req.cookies.get(COOKIE_NAME)?.value ===
      "1"
    ) {
      const response = success();

      response.cookies.set(
        COOKIE_NAME,
        "1",
        {
          httpOnly: true,
          secure:
            process.env.NODE_ENV ===
            "production",
          sameSite: "lax",
          path: "/",
          maxAge: SESSION_SECONDS,
        }
      );

      return response;
    }

    const permitted = await allow(
      req,
      "website-visit",
      20,
      3600,
      { failClosed: true }
    );

    if (!permitted) {
      return NextResponse.json(
        { ok: false },
        {
          status: 429,
          headers: HEADERS,
        }
      );
    }

    await recordWebsiteVisit();

    const response = success();

    response.cookies.set(
      COOKIE_NAME,
      "1",
      {
        httpOnly: true,
        secure:
          process.env.NODE_ENV ===
          "production",
        sameSite: "lax",
        path: "/",
        maxAge: SESSION_SECONDS,
      }
    );

    return response;

  } catch {
    console.error(
      "Website visit tracking unavailable."
    );

    return NextResponse.json(
      { ok: false },
      {
        status: 503,
        headers: HEADERS,
      }
    );
  }
}