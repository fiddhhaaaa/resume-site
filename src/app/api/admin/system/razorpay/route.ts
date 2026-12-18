import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import { allow } from "@/lib/rate-limit";

import {
  runRazorpayDiagnostics,
} from "@/lib/admin/razorpay-diagnostics";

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
        error: "Production diagnostics only.",
      },
      {
        status: 403,
        headers,
      }
    );
  }

  const permitted = await allow(
    req,
    "admin-razorpay-diagnostics",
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
      await runRazorpayDiagnostics();

    return Response.json(result, {
      status: 200,
      headers,
    });
  } catch {
    console.error(
      "Admin Razorpay diagnostic failed."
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