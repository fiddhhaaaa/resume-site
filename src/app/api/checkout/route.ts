import { detectVisitorCountry } from "@/lib/visitor-country";
import { resolveOrderPaymentMode } from "@/lib/payments/payment-mode";
import { NextResponse } from "next/server";
import { parsePhoneNumberFromString } from "libphonenumber-js/max";

import { prices } from "@/config/prices";

import {
  isPrepaidGloballyEnabled,
  isPrepaidAvailable,
} from "@/config/payment-availability";

import { db } from "@/lib/db";

import {
  createCheckout,
  resolvePaymentProvider,
} from "@/lib/payments";

import {
  readPaymentRequestBody,
} from "@/lib/payments/request-body";

import { minorAmount } from "@/lib/pricing";
import { randomToken } from "@/lib/tokens";
import { allow } from "@/lib/rate-limit";
import { verifyTurnstile } from "@/lib/turnstile";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const EMAIL_RE =
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const MAX_BODY_BYTES = 8192;

const CHECKOUT_WINDOW_SECONDS = 3600;

const MAX_PENDING_ORDERS = 5;

// --------------------------------------------------
// SECURE RESPONSE HEADERS
// --------------------------------------------------

function responseHeaders() {
  return {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  };
}

function fail(
  message: string,
  status = 400
) {
  return NextResponse.json(
    {
      error: message,
    },
    {
      status,
      headers: responseHeaders(),
    }
  );
}

// --------------------------------------------------
// CUSTOMER NAME VALIDATION
// --------------------------------------------------

function normalizeName(
  value: unknown
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  // Reject control characters before
  // normalizing whitespace.

  if (
    /[\u0000-\u001F\u007F-\u009F]/.test(
      value
    )
  ) {
    return null;
  }

  const name = value
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ");

  if (
    !name ||
    name.length > 100
  ) {
    return null;
  }

  return name;
}

// --------------------------------------------------
// INTERNATIONAL PHONE VALIDATION
// --------------------------------------------------

function normalizePhone(
  value: unknown
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const input = value.trim();

  if (
    !input ||
    input.length > 40 ||
    !/^\+[0-9 ()-]+$/.test(input)
  ) {
    return null;
  }

  try {
    const phone =
      parsePhoneNumberFromString(
        input,
        {
          extract: false,
        }
      );

    if (
      !phone ||
      !phone.isValid() ||
      phone.ext
    ) {
      return null;
    }

    const normalized = phone.number;

    if (
      !/^\+[1-9][0-9]{7,14}$/.test(
        normalized
      )
    ) {
      return null;
    }

    return normalized;
  } catch {
    return null;
  }
}

// --------------------------------------------------
// CHECKOUT API
// --------------------------------------------------

export async function POST(
  req: Request
) {
  try {
    // --------------------------------------------------
    // 1. Validate the website origin.
    // --------------------------------------------------

    const siteUrl = process.env.SITE_URL;

    if (!siteUrl) {
      return fail(
        "Checkout is temporarily unavailable.",
        503
      );
    }

    const expectedOrigin =
      new URL(siteUrl).origin;

    const requestOrigin =
      req.headers.get("origin");

    if (
      !requestOrigin ||
      requestOrigin !== expectedOrigin
    ) {
      return fail(
        "Invalid checkout request.",
        403
      );
    }

    // --------------------------------------------------
    // 2. Enforce global prepaid launch protection.
    //
    // Reject disabled checkout before database
    // access or payment provider operations.
    // --------------------------------------------------

    if (!isPrepaidGloballyEnabled()) {
      return fail(
        "Online checkout is currently unavailable.",
        503
      );
    }

    // --------------------------------------------------
    // 3. Enforce strict rate limiting.
    //
    // Database failure must not bypass
    // the checkout rate limit.
    // --------------------------------------------------

    const allowed = await allow(
      req,
      "checkout",
      10,
      CHECKOUT_WINDOW_SECONDS,
      {
        failClosed: true,
      }
    );

    if (!allowed) {
      return fail(
        "Too many requests. Please try again later.",
        429
      );
    }

    // --------------------------------------------------
    // 4. Read the request using the shared
    // secure payment request-body reader.
    //
    // Validates:
    // - JSON content type
    // - Declared content length
    // - Actual streamed body size
    // - Content length consistency
    // - Strict UTF-8 encoding
    // - Nonempty request body
    // --------------------------------------------------

    const requestBody =
      await readPaymentRequestBody(
        req,
        MAX_BODY_BYTES
      );

    if (!requestBody.ok) {
      return fail(
        requestBody.error,
        requestBody.status
      );
    }

    // --------------------------------------------------
    // 5. Parse and validate JSON.
    // --------------------------------------------------

    let parsed: unknown;

    try {
      parsed = JSON.parse(
        requestBody.raw
      );
    } catch {
      return fail(
        "Invalid checkout request."
      );
    }

    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      return fail(
        "Invalid checkout request."
      );
    }

    const body =
      parsed as Record<string, unknown>;

    // --------------------------------------------------
    // 6. Validate billing country.
    // --------------------------------------------------

    const country =
      detectVisitorCountry(req.headers);

    if (!country) {
      return fail(
        "Online checkout is not available in your current location. Please contact our team.",
        403
      );
    }

    if (body.country !== country) {
      return fail(
        "Your detected location has changed. Please refresh the page before continuing.",
        409
      );
    }

    // --------------------------------------------------
    // 7. Validate payment option.
    //
    // Pay-after requests use a separate
    // service request workflow.
    // --------------------------------------------------

    if (
      body.paymentOption !== "prepaid"
    ) {
      return fail(
        "Invalid payment option."
      );
    }

    const paymentOption = "prepaid";

    // --------------------------------------------------
    // 8. Enforce country-specific availability.
    //
    // UAE remains disabled until Stripe
    // verification and recovery are ready.
    // --------------------------------------------------

    if (!isPrepaidAvailable(country)) {
      return fail(
        country === "AE"
          ? "Online checkout for UAE customers is currently unavailable. Please contact our support team."
          : "Online checkout for India is currently unavailable. Please contact our support team.",
        503
      );
    }

    // --------------------------------------------------
    // 9. Validate customer name.
    // --------------------------------------------------

    const name = normalizeName(
      body.name
    );

    if (!name) {
      return fail(
        "Please enter a valid full name."
      );
    }

    // --------------------------------------------------
    // 10. Validate WhatsApp number.
    //
    // Billing country and international
    // phone country code are independent.
    // --------------------------------------------------

    const phoneNumber = normalizePhone(
      body.phoneNumber
    );

    if (!phoneNumber) {
      return fail(
        "Please enter a valid WhatsApp number with its international country code."
      );
    }

    // --------------------------------------------------
    // 11. Validate optional email.
    // --------------------------------------------------

    let email: string | null = null;

    if (
      body.email !== undefined &&
      body.email !== null
    ) {
      if (
        typeof body.email !== "string"
      ) {
        return fail(
          "Please enter a valid email address."
        );
      }

      const inputEmail = body.email
        .trim()
        .toLowerCase();

      if (inputEmail) {
        if (
          inputEmail.length > 254 ||
          !EMAIL_RE.test(inputEmail) ||
          /[\u0000-\u001F\u007F-\u009F]/.test(
            inputEmail
          ) ||
          inputEmail.endsWith(
            "@deleted.invalid"
          )
        ) {
          return fail(
            "Please enter a valid email address."
          );
        }

        email = inputEmail;
      }
    }

    // --------------------------------------------------
    // 12. Validate terms acceptance.
    // --------------------------------------------------

    if (body.agreed !== true) {
      return fail(
        "Please accept the terms and applicable refund conditions."
      );
    }

    // --------------------------------------------------
    // 13. Verify Cloudflare Turnstile.
    // --------------------------------------------------

    const turnstileToken =
      typeof body.turnstileToken ===
      "string"
        ? body.turnstileToken
        : "";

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

    // --------------------------------------------------
    // 14. Resolve the payment provider.
    //
    // India: Razorpay or local development.
    // UAE: Stripe.
    //
    // Never trust a provider supplied
    // by the customer.
    // --------------------------------------------------

    const provider =
      resolvePaymentProvider(country);

    // Independently validate the permitted
    // country/provider combination.

    if (
      (country === "IN" &&
        provider !== "razorpay" &&
        provider !== "dev") ||
      (country === "AE" &&
        provider !== "stripe")
    ) {
      return fail(
        "Checkout is temporarily unavailable.",
        503
      );
    }

    // --------------------------------------------------
    // 15. Calculate authoritative pricing.
    //
    // Ignore customer-supplied amounts,
    // currencies and discounts.
    // --------------------------------------------------

    const currency =
      prices[country].currency;

    const amount = minorAmount(
      country,
      paymentOption
    );

    if (
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      (country === "IN" &&
        currency !== "INR") ||
      (country === "AE" &&
        currency !== "AED")
    ) {
      return fail(
        "Checkout is temporarily unavailable.",
        503
      );
    }

    // --------------------------------------------------
    // 16. Recheck availability before
    // creating the local order.
    // --------------------------------------------------

    if (!isPrepaidAvailable(country)) {
      return fail(
        "Online checkout is currently unavailable.",
        503
      );
    }

    const sql = db();

    const token = randomToken();

    // --------------------------------------------------
    // 17. Create the local order.
    //
    // Serialize checkout creation for
    // the same normalized phone number.
    //
    // This protects the pending-order
    // limit against concurrent requests.
    // --------------------------------------------------

    const created = await sql.begin(
      async (transaction) => {
        await transaction`
          select pg_advisory_xact_lock(
            hashtext(
              ${`checkout-phone:${phoneNumber}`}
            )::bigint
          )
        `;

        const counts = await transaction<
          { total: number }[]
        >`
          select count(*)::int as total

          from public.orders

          where phone_number = ${phoneNumber}

            and status = 'pending'

            and paid_at is null

            and created_at >
              now() - interval '1 hour'
        `;

        const pending =
          counts[0]?.total;

        // Fail closed if the count
        // response is invalid.

        if (
          typeof pending !== "number" ||
          !Number.isSafeInteger(pending) ||
          pending < 0
        ) {
          throw new Error(
            "Unable to validate pending orders."
          );
        }

        if (
          pending >= MAX_PENDING_ORDERS
        ) {
          return null;
        }

        // Recheck after acquiring
        // the transaction lock.

        if (
          !isPrepaidAvailable(country)
        ) {
          throw new Error(
            "Checkout availability changed."
          );
        }

        const rows = await transaction<
          { id: string }[]
        >`
          insert into public.orders (
            token,
            name,
            email,
            phone_number,
            country,
            currency,
            amount,
            provider,
            payment_mode,
            status,
            payment_option,
            source,
            terms_accepted_at
          )

          values (
            ${token},
            ${name},
            ${email},
            ${phoneNumber},
            ${country},
            ${currency},
            ${amount},
            ${provider},
            ${resolveOrderPaymentMode(provider)},
            'pending',
            ${paymentOption},
            'direct',
            now()
          )

          returning id
        `;

        if (
          rows.length !== 1 ||
          typeof rows[0].id !== "string" ||
          !rows[0].id
        ) {
          throw new Error(
            "Unable to create local order."
          );
        }

        return rows[0];
      }
    );

    if (!created) {
      return fail(
        "Too many pending orders for this WhatsApp number. Please contact our support team before creating another order.",
        429
      );
    }

    // --------------------------------------------------
    // 18. Create the payment checkout.
    //
    // The dispatcher independently validates
    // country, provider, launch availability
    // and sandbox protection.
    //
    // Phone ownership is not considered
    // verified at this stage.
    // --------------------------------------------------

    const checkout = await createCheckout({
      id: created.id,
      token,
      name,
      email,
      phoneNumber,
      country,
      currency,
      amount,
      provider,
    });

    // --------------------------------------------------
    // 19. Validate provider consistency.
    // --------------------------------------------------

    if (checkout.provider !== provider) {
      throw new Error(
        "Unexpected checkout provider."
      );
    }

    // --------------------------------------------------
    // 20. Final availability check before
    // returning payment credentials or URLs.
    // --------------------------------------------------

    if (!isPrepaidAvailable(country)) {
      return fail(
        "Online checkout is currently unavailable.",
        503
      );
    }

    // --------------------------------------------------
    // 21. Return provider-specific checkout data.
    //
    // Razorpay: checkout credentials and
    // private order URL.
    //
    // Stripe: hosted checkout URL and
    // private order URL.
    //
    // Creating a checkout does not confirm
    // that a payment has been completed.
    // --------------------------------------------------

    return NextResponse.json(
      checkout,
      {
        headers: responseHeaders(),
      }
    );
  } catch {
    // Never expose payment secrets,
    // customer information, private
    // tokens or internal database errors.

    console.error(
      "Checkout creation failed."
    );

    return fail(
      "Unable to start checkout. Please try again later or contact support.",
      503
    );
  }
}