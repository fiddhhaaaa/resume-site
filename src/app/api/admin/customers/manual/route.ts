import { db } from "@/lib/db";

import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import { allow } from "@/lib/rate-limit";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EMAIL_RE =
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PHONE_RE =
  /^\+[1-9][0-9]{7,14}$/;

const RAZORPAY_REF_RE =
  /^pay_[A-Za-z0-9]{1,64}$/;

const STRIPE_REF_RE =
  /^pi_[A-Za-z0-9][A-Za-z0-9]{0,255}$/;

function reply(
  body: Record<string, unknown>,
  status = 200
) {
  return Response.json(body, {
    status,
    headers: adminResponseHeaders(),
  });
}

async function readBody(
  req: Request
): Promise<Record<string, unknown> | null> {
  try {
    const contentType =
      req.headers.get("content-type") ?? "";

    if (
      !contentType
        .split(";")[0]
        .trim()
        .toLowerCase()
        .startsWith("application/json")
    ) {
      return null;
    }

    if (!req.body) return null;

    const reader = req.body.getReader();

    const decoder = new TextDecoder(
      "utf-8",
      { fatal: true }
    );

    let size = 0;
    let text = "";

    while (true) {
      const { done, value } =
        await reader.read();

      if (done) break;

      size += value.byteLength;

      if (size > 8192) {
        await reader.cancel();
        return null;
      }

      text += decoder.decode(value, {
        stream: true,
      });
    }

    text += decoder.decode();

    const body: unknown = JSON.parse(text);

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return null;
    }

    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

function getString(value: unknown): string {
  return typeof value === "string"
    ? value.trim()
    : "";
}

function errorCode(error: unknown): string {
  if (
    error &&
    typeof error === "object" &&
    "code" in error
  ) {
    return String(error.code);
  }

  return "UNKNOWN";
}

export async function POST(req: Request) {
  const denied = guardAdminApi(req);

  if (denied) return denied;

  const body = await readBody(req);

  if (!body) {
    return reply(
      { error: "Invalid request." },
      400
    );
  }

  const name = getString(body.name);

  const email = getString(
    body.email
  ).toLowerCase();

  const phoneNumber = getString(
    body.phoneNumber
  ).replace(/[\s()-]/g, "");

  const country = body.country;

  const providerRef = getString(
    body.providerRef
  );

  const paidAt = getString(body.paidAt);

  const delivered = body.delivered;

  if (!name || name.length > 100) {
    return reply(
      { error: "Enter a valid customer name." },
      400
    );
  }

  if (
    email.length > 254 ||
    !EMAIL_RE.test(email) ||
    email.endsWith("@deleted.invalid")
  ) {
    return reply(
      { error: "Enter a valid email address." },
      400
    );
  }

  if (!PHONE_RE.test(phoneNumber)) {
    return reply(
      {
        error:
          "Enter a WhatsApp number with its country code.",
      },
      400
    );
  }

  if (country !== "IN" && country !== "AE") {
    return reply(
      { error: "Select India or UAE." },
      400
    );
  }

  if (body.confirmVerified !== true) {
    return reply(
      {
        error:
          "Confirm that the live payment has been verified.",
      },
      400
    );
  }

  if (typeof delivered !== "boolean") {
    return reply(
      { error: "Select a delivery status." },
      400
    );
  }

  const provider =
    country === "IN"
      ? "razorpay"
      : "stripe";

  const currency =
    country === "IN"
      ? "INR"
      : "AED";

  const amount =
    country === "IN"
      ? 70000
      : 3000;

  const validReference =
    provider === "razorpay"
      ? RAZORPAY_REF_RE.test(providerRef)
      : STRIPE_REF_RE.test(providerRef);

  if (!validReference) {
    return reply(
      {
        error:
          provider === "razorpay"
            ? "Enter a valid Razorpay pay_ reference."
            : "Enter a valid Stripe pi_ reference.",
      },
      400
    );
  }

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(paidAt)
  ) {
    return reply(
      { error: "Select a valid payment date." },
      400
    );
  }

  const calendarDate = new Date(
    `${paidAt}T00:00:00Z`
  );

  if (
    !Number.isFinite(calendarDate.getTime()) ||
    calendarDate.toISOString().slice(0, 10) !==
      paidAt ||
    paidAt < "2000-01-01"
  ) {
    return reply(
      { error: "Invalid payment date." },
      400
    );
  }

  const timeZone =
    country === "IN"
      ? "Asia/Kolkata"
      : "Asia/Dubai";

  const today = new Intl.DateTimeFormat(
    "en-CA",
    {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }
  ).format(new Date());

  if (paidAt > today) {
    return reply(
      {
        error:
          "Payment date cannot be in the future.",
      },
      400
    );
  }

  const offset =
    country === "IN"
      ? "+05:30"
      : "+04:00";

  const paymentTimestamp = new Date(
    `${paidAt}T00:00:00${offset}`
  ).toISOString();

  const permitted = await allow(
    req,
    "admin-manual-paid-customer",
    30,
    3600,
    { failClosed: true }
  );

  if (!permitted) {
    return reply(
      {
        error:
          "Unable to verify request limits. Try again later.",
      },
      429
    );
  }

  try {
    const sql = db();

    const result = await sql.begin(
      async (tx) => {
        await tx`
          SET LOCAL lock_timeout = '5s'
        `;

        await tx`
          SET LOCAL statement_timeout = '15s'
        `;

        const referenceKey =
          `manual-payment:${provider}:${providerRef}`;

        await tx`
          SELECT pg_advisory_xact_lock(
            hashtextextended(
              ${referenceKey}::text,
              0
            )
          )
        `;

        const existingOrder = await tx`
          SELECT id
          FROM public.orders
          WHERE provider = ${provider}
            AND provider_ref = ${providerRef}
          LIMIT 1
        `;

        if (existingOrder.length > 0) {
          return {
            duplicate: true as const,
          };
        }

        const inserted = await tx`
          INSERT INTO public.manual_paid_customers (
            name,
            email,
            phone_number,
            country,
            currency,
            amount,
            provider,
            provider_ref,
            paid_at,
            verified_at,
            delivered_at,
            created_at,
            updated_at
          )
          VALUES (
            ${name},
            ${email},
            ${phoneNumber},
            ${country},
            ${currency},
            ${amount},
            ${provider},
            ${providerRef},
            ${paymentTimestamp}::timestamptz,
            now(),
            CASE
              WHEN ${delivered}::boolean
              THEN now()
              ELSE NULL
            END,
            now(),
            now()
          )
          ON CONFLICT (
            provider,
            provider_ref
          )
          DO NOTHING
          RETURNING id
        `;

        if (!inserted.length) {
          return {
            duplicate: true as const,
          };
        }

        return {
          duplicate: false as const,
          id: String(inserted[0].id),
        };
      }
    );

    if (result.duplicate) {
      return reply(
        {
          error:
            "This payment reference has already been recorded.",
        },
        409
      );
    }

    return reply(
      {
        ok: true,
        id: result.id,
        message:
          "Paid customer added successfully.",
      },
      201
    );
  } catch (error) {
    console.error(
      "Manual customer save failed:",
      errorCode(error)
    );

    return reply(
      {
        error:
          "Unable to save customer. Please try again later.",
      },
      503
    );
  }
}


export async function PATCH(req: Request) {
  const denied = guardAdminApi(req);

  if (denied) return denied;

  const body = await readBody(req);

  if (!body) {
    return reply({ error: "Invalid request." }, 400);
  }

  const id = getString(body.id);
  const name = getString(body.name);
  const email = getString(body.email).toLowerCase();

  const phoneNumber = getString(body.phoneNumber)
    .replace(/[\s()-]/g, "");

  const delivered = body.delivered;

  if (
    !UUID_RE.test(id) ||
    !name ||
    name.length > 100 ||
    email.length > 254 ||
    !EMAIL_RE.test(email) ||
    email.endsWith("@deleted.invalid") ||
    !PHONE_RE.test(phoneNumber) ||
    typeof delivered !== "boolean"
  ) {
    return reply(
      { error: "Enter valid customer details." },
      400
    );
  }

  const permitted = await allow(
    req,
    "admin-manual-customer-edit",
    60,
    3600,
    { failClosed: true }
  );

  if (!permitted) {
    return reply(
      {
        error:
          "Unable to verify request limits. Try again later.",
      },
      429
    );
  }

  try {
    const sql = db();

    const updated = await sql`
      UPDATE public.manual_paid_customers
      SET
        name = ${name},
        email = ${email},
        phone_number = ${phoneNumber},
        delivered_at = CASE
          WHEN ${delivered}::boolean
          THEN coalesce(delivered_at, now())
          ELSE NULL
        END,
        updated_at = now()
      WHERE id = ${id}::uuid
        AND anonymized_at IS NULL
      RETURNING id
    `;

    if (!updated.length) {
      return reply(
        { error: "Customer not found." },
        404
      );
    }

    return reply({
      ok: true,
      message: "Customer updated successfully.",
    });
  } catch (error) {
    console.error(
      "Manual customer edit failed:",
      errorCode(error)
    );

    return reply(
      { error: "Unable to update customer." },
      503
    );
  }
}

export async function DELETE(req: Request) {
  const denied = guardAdminApi(req);

  if (denied) return denied;

  const body = await readBody(req);

  if (!body) {
    return reply({ error: "Invalid request." }, 400);
  }

  const id = getString(body.id);

  if (!UUID_RE.test(id)) {
    return reply(
      { error: "Invalid customer ID." },
      400
    );
  }

  const permitted = await allow(
    req,
    "admin-manual-customer-delete",
    20,
    3600,
    { failClosed: true }
  );

  if (!permitted) {
    return reply(
      {
        error:
          "Unable to verify request limits. Try again later.",
      },
      429
    );
  }

  try {
    const sql = db();

    const deleted = await sql`
      UPDATE public.manual_paid_customers
      SET
        name = 'Deleted customer',
        email = id::text || '@deleted.invalid',
        phone_number = NULL,
        anonymized_at = now(),
        updated_at = now()
      WHERE id = ${id}::uuid
        AND anonymized_at IS NULL
      RETURNING id
    `;

    if (!deleted.length) {
      return reply(
        { error: "Customer not found." },
        404
      );
    }

    return reply({
      ok: true,
      message: "Customer details deleted. Payment record retained.",
    });
  } catch (error) {
    console.error(
      "Manual customer deletion failed:",
      errorCode(error)
    );

    return reply(
      { error: "Unable to delete customer." },
      503
    );
  }
}
