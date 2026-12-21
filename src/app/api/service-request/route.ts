import { detectVisitorCountry } from "@/lib/visitor-country";

import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { allow } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";

import {
  isPayAfterAvailable,
  isPayAfterGloballyEnabled,
} from "@/config/payment-availability";

import {
  getCurrency,
  minorAmount,
} from "@/lib/pricing";

import {
  createServiceWhatsAppLink,
} from "@/lib/whatsapp";

import {
  readPaymentRequestBody,
} from "@/lib/payments/request-body";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const MAX_BODY_BYTES = 4096;

const RATE_LIMIT = 5;

const RATE_WINDOW_SECONDS = 3600;

const REFERENCE_RE =
  /^PG-REQ-[A-F0-9]{32}$/;

const UNAVAILABLE_MESSAGE =
  "Pay-after service requests are currently unavailable.";

const FAILURE_MESSAGE =
  "Unable to prepare your service request. Please try again later or contact support.";

type ServiceRequestRow = {
  public_reference: string;
};

// --------------------------------------------------
// SECURE RESPONSE HELPERS
// --------------------------------------------------

function reply(
  body: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function fail(
  error: string,
  status: number
) {
  return reply(
    { error },
    status
  );
}

// --------------------------------------------------
// WEBSITE ORIGIN VALIDATION
// --------------------------------------------------

function getExpectedOrigin(): string {
  const value = process.env.SITE_URL;

  if (!value) {
    throw new Error(
      "Website configuration is unavailable."
    );
  }

  const url = new URL(value);

  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  ) {
    throw new Error(
      "Invalid website configuration."
    );
  }

  if (url.protocol === "https:") {
    return url.origin;
  }

  const localDevelopment =
    url.protocol === "http:" &&
    (
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1"
    ) &&
    process.env.VERCEL_ENV !== "production";

  if (!localDevelopment) {
    throw new Error(
      "Invalid website configuration."
    );
  }

  return url.origin;
}

// --------------------------------------------------
// CREATE PAY-AFTER SERVICE REQUEST
// --------------------------------------------------

export async function POST(
  req: Request
) {
  try {
    // ----------------------------------------------
    // 1. Validate the website origin.
    // ----------------------------------------------

    const expectedOrigin =
      getExpectedOrigin();

    const requestOrigin =
      req.headers.get("origin");

    if (
      !requestOrigin ||
      requestOrigin !== expectedOrigin
    ) {
      return fail(
        "Invalid request origin.",
        403
      );
    }

    // ----------------------------------------------
    // 2. Enforce global service availability.
    // ----------------------------------------------

    if (!isPayAfterGloballyEnabled()) {
      return fail(
        UNAVAILABLE_MESSAGE,
        503
      );
    }

    // ----------------------------------------------
    // 3. Protect the endpoint against abuse.
    // ----------------------------------------------

    const allowed = await allow(
      req,
      "service-request",
      RATE_LIMIT,
      RATE_WINDOW_SECONDS,
      {
        failClosed: true,
      }
    );

    if (!allowed) {
      return fail(
        "Too many requests or temporary service unavailability. Please try again later.",
        429
      );
    }

    // ----------------------------------------------
    // 4. Read a strictly bounded JSON request.
    // ----------------------------------------------

    const result =
      await readPaymentRequestBody(
        req,
        MAX_BODY_BYTES
      );

    if (!result.ok) {
      return fail(
        result.error,
        result.status
      );
    }

    let parsed: unknown;

    try {
      parsed = JSON.parse(result.raw);
    } catch {
      return fail(
        "Invalid request.",
        400
      );
    }

    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      return fail(
        "Invalid request.",
        400
      );
    }

    const body = parsed as Record<
      string,
      unknown
    >;

    // Only accept the required request fields.
    //
    // Customers cannot supply prices, payment
    // statuses, customer IDs or order IDs.

    const keys = Object.keys(body);

    if (
      keys.length !== 2 ||
      !Object.hasOwn(body, "country") ||
      !Object.hasOwn(body, "turnstileToken")
    ) {
      return fail(
        "Invalid request fields.",
        400
      );
    }

    // ----------------------------------------------
    // 5. Validate the selected billing country.
    // ----------------------------------------------

    const country =
      detectVisitorCountry(req.headers);

    if (!country) {
      return fail(
        "Online service requests are not available in your current location. Please contact our team.",
        403
      );
    }

    if (body.country !== country) {
      return fail(
        "Your detected location has changed. Please refresh the page before continuing.",
        409
      );
    }

    // Implementation readiness, global flags
    // and country flags must all permit requests.

    if (!isPayAfterAvailable(country)) {
      return fail(
        UNAVAILABLE_MESSAGE,
        503
      );
    }

    // ----------------------------------------------
    // 6. Verify Cloudflare Turnstile.
    // ----------------------------------------------

    const turnstileToken =
      body.turnstileToken;

    if (
      typeof turnstileToken !== "string" ||
      !turnstileToken.trim() ||
      turnstileToken.length > 2048
    ) {
      return fail(
        "Security verification is required.",
        400
      );
    }

    // Do not permit the development bypass
    // for this customer-facing endpoint.

    if (
      !process.env.TURNSTILE_SECRET_KEY?.trim()
    ) {
      return fail(
        FAILURE_MESSAGE,
        503
      );
    }

    const verified =
      await verifyTurnstile(
        turnstileToken
      );

    if (!verified) {
      return fail(
        "Security verification failed. Please try again.",
        403
      );
    }

    // ----------------------------------------------
    // 7. Calculate authoritative service pricing.
    // ----------------------------------------------

    const currency =
      getCurrency(country);

    const amount = minorAmount(
      country,
      "pay_after"
    );

    if (
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      amount > 2147483647 ||
      (
        country === "IN" &&
        currency !== "INR"
      ) ||
      (
        country === "AE" &&
        currency !== "AED"
      )
    ) {
      throw new Error(
        "Invalid service pricing."
      );
    }

    // ----------------------------------------------
    // 8. Recheck service availability.
    // ----------------------------------------------

    if (!isPayAfterAvailable(country)) {
      return fail(
        UNAVAILABLE_MESSAGE,
        503
      );
    }

    const sql = db();

    // ----------------------------------------------
    // 9. Create the service request atomically.
    // ----------------------------------------------

    const response = await sql.begin(
      async (tx) => {
        if (!isPayAfterAvailable(country)) {
          throw new Error(
            "Service request unavailable."
          );
        }

        const rows = await tx<
          ServiceRequestRow[]
        >`
          INSERT INTO public.service_requests (
            country,
            currency,
            amount,
            payment_option,
            status,
            source,
            whatsapp_redirected_at,
            created_at,
            updated_at
          )
          VALUES (
            ${country},
            ${currency},
            ${amount},
            'pay_after',
            'requested',
            'direct',
            now(),
            now(),
            now()
          )
          RETURNING public_reference
        `;

        if (
          rows.length !== 1 ||
          typeof rows[0].public_reference !== "string" ||
          !REFERENCE_RE.test(
            rows[0].public_reference
          )
        ) {
          throw new Error(
            "Invalid service request result."
          );
        }

        const publicReference =
          rows[0].public_reference;

        // Validate WhatsApp configuration
        // before committing the transaction.
        //
        // If URL generation fails, the
        // database insert must roll back.

        const whatsappUrl =
          createServiceWhatsAppLink({
            publicReference,
            country,
          });

        const url = new URL(
          whatsappUrl
        );

        if (
          url.protocol !== "https:" ||
          url.hostname !== "wa.me" ||
          url.username ||
          url.password ||
          url.port ||
          url.hash ||
          !/^\/[1-9][0-9]{7,14}$/.test(
            url.pathname
          ) ||
          !url.searchParams.get("text")
        ) {
          throw new Error(
            "Invalid WhatsApp configuration."
          );
        }

        // Prevent returning a new request
        // when availability changes.

        if (!isPayAfterAvailable(country)) {
          throw new Error(
            "Service request unavailable."
          );
        }

        return {
          publicReference,
          whatsappUrl,
        };
      }
    );

    // ----------------------------------------------
    // 10. Final availability protection.
    // ----------------------------------------------

    if (!isPayAfterAvailable(country)) {
      return fail(
        UNAVAILABLE_MESSAGE,
        503
      );
    }

    // ----------------------------------------------
    // 11. Return public information only.
    // ----------------------------------------------

    return reply(
      {
        ok: true,
        publicReference:
          response.publicReference,
        whatsappUrl:
          response.whatsappUrl,
      },
      201
    );
  } catch {
    console.error(
      "Pay-after service request creation failed."
    );

    return fail(
      FAILURE_MESSAGE,
      503
    );
  }
}
