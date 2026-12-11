import { NextResponse } from "next/server";
import { prices } from "@/config/prices";
import { db } from "@/lib/db";
import {
  createCheckout,
  resolvePaymentProvider,
} from "@/lib/payments";
import { minorAmount } from "@/lib/pricing";
import { randomToken } from "@/lib/tokens";
import { allow } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function fail(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function POST(req: Request) {
  const body = (
    await req.json().catch(() => null)
  ) as Record<string, unknown> | null;

  const name =
    typeof body?.name === "string"
      ? body.name.trim().slice(0, 100)
      : "";

  const email =
    typeof body?.email === "string"
      ? body.email.trim().toLowerCase()
      : "";

  const country =
    body?.country === "IN" ||
    body?.country === "AE"
      ? body.country
      : null;

  if (!name) {
    return fail("Please enter your name.", 400);
  }

  if (
    email.length > 254 ||
    !EMAIL_RE.test(email)
  ) {
    return fail(
      "Please enter a valid email address.",
      400
    );
  }

  if (!country) {
    return fail("Please choose a country.", 400);
  }

  if (body?.agreed !== true) {
    return fail(
      "Please accept the Terms and Refund Policy.",
      400
    );
  }

  try {
    if (!(await allow(req, "checkout", 10, 3600))) {
      return fail(
        "Too many attempts. Please try again later.",
        429
      );
    }

    if (
      !(await verifyTurnstile(body?.turnstileToken))
    ) {
      return fail(
        "Please complete the spam check and try again.",
        400
      );
    }

    if (
      country === "AE" &&
      process.env.PAYMENT_PROVIDER === "razorpay"
    ) {
      return fail(
        "UAE online payments are not available yet.",
        503
      );
    }

    const provider = resolvePaymentProvider(country);

    const sql = db();

    const recent = await sql<{ n: number }[]>`
      select count(*)::int as n
      from orders
      where email = ${email}
        and status = 'pending'
        and created_at > now() - interval '1 hour'`;

    if (recent[0].n >= 5) {
      return fail(
        "Too many attempts. Please try again later.",
        429
      );
    }

    const currency = prices[country].currency;
    const amount = minorAmount(country);
    const token = randomToken();

    const rows = await sql<{ id: string }[]>`
      insert into orders (
        token,
        email,
        name,
        country,
        currency,
        amount,
        provider,
        terms_accepted_at
      )
      values (
        ${token},
        ${email},
        ${name},
        ${country},
        ${currency},
        ${amount},
        ${provider},
        now()
      )
      returning id`;

    if (rows.length !== 1) {
      throw new Error("Unable to create order");
    }

    const checkout = await createCheckout({
      id: rows[0].id,
      token,
      name,
      email,
      country,
      currency,
      amount,
      provider,
    });

    return NextResponse.json(checkout, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error(
      "checkout error:",
      error instanceof Error
        ? error.message
        : "unknown"
    );

    return fail(
      "Payments aren't available right now. Please try again later.",
      503
    );
  }
}