import { NextResponse } from "next/server";

import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import {
  deleteCustomerData,
} from "@/lib/privacy-delete";

const EMAIL_RE =
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function POST(req: Request) {
  const blocked = guardAdminApi(req);

  if (blocked) {
    return blocked;
  }

  const body = (
    await req.json().catch(() => null)
  ) as { email?: unknown } | null;

  const email =
    typeof body?.email === "string"
      ? body.email.trim().toLowerCase()
      : "";

  if (
    email.length > 254 ||
    !EMAIL_RE.test(email)
  ) {
    return NextResponse.json(
      {
        error: "Enter a valid email address.",
      },
      {
        status: 400,
        headers: adminResponseHeaders(),
      }
    );
  }

  try {
    const result =
      await deleteCustomerData(email);

    return NextResponse.json(
      {
        ok: true,
        leads: result.leads,
        orders: result.orders,
      },
      {
        headers: adminResponseHeaders(),
      }
    );
  } catch {
    console.error(
      "Admin privacy deletion failed."
    );

    return NextResponse.json(
      {
        error:
          "Unable to complete deletion. Please try again.",
      },
      {
        status: 500,
        headers: adminResponseHeaders(),
      }
    );
  }
}