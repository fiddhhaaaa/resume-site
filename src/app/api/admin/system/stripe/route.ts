import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import { allow } from "@/lib/rate-limit";

import {
  runStripeDiagnostics,
} from "@/lib/admin/stripe-diagnostics";

export async function POST(
  req: Request
): Promise<Response> {
  const denied = guardAdminApi(req);

  if (denied) {
    return denied;
  }

  const headers = adminResponseHeaders();

  if (
    process.env.VERCEL_ENV !== "production"
  ) {
    return Response.json(
      {
        error:
          "Production diagnostics only.",
      },
      {
        status: 403,
        headers,
      }
    );
  }

  const permitted = await allow(
    req,
    "admin-stripe-diagnostics",
    5,
    3600,
    {
      failClosed: true,
    }
  );

  if (!permitted) {
    return Response.json(
      {
        error:
          "Diagnostic temporarily unavailable.",
      },
      {
        status: 429,
        headers,
      }
    );
  }

  try {
    const result =
      await runStripeDiagnostics();

    return Response.json(result, {
      status: 200,
      headers,
    });
  } catch {
    console.error(
      "Admin Stripe diagnostic failed."
    );

    return Response.json(
      {
        error:
          "Unable to complete diagnostic.",
      },
      {
        status: 503,
        headers,
      }
    );
  }
}