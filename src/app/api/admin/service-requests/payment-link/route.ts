import {
  resolveOrderPaymentMode,
  getPaymentMode,
  matchesStripeSessionMode,
} from "@/lib/payments/payment-mode";

import { randomUUID } from "node:crypto";

import { db } from "@/lib/db";

import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import { allow } from "@/lib/rate-limit";
import { randomToken } from "@/lib/tokens";

import {
  isCountryCode,
} from "@/lib/pricing";

import {
  isPaymentCheckoutAvailable,
} from "@/config/payment-availability";

import {
  assertStoredCheckoutAmount,
} from "@/lib/payments/checkout-policy";

import {
  createCheckout,
  resolvePaymentProvider,
} from "@/lib/payments";

import type {
  PaymentOrder,
} from "@/lib/payments";



// --------------------------------------------------
// CONSTANTS
// --------------------------------------------------

const MAX_BODY_BYTES = 1024;

const REFERENCE_RE =
  /^PG-REQ-[A-F0-9]{32}$/;

const TOKEN_RE =
  /^[A-Za-z0-9_-]{20,64}$/;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EMAIL_RE =
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const PHONE_RE =
  /^\+[1-9][0-9]{7,14}$/;

const RAZORPAY_ORDER_RE =
  /^order_[A-Za-z0-9]{1,256}$/;

// --------------------------------------------------
// DATABASE TYPES
// --------------------------------------------------

type ServiceRequestRow = {
  id: string;
  public_reference: string;
  order_id: string | null;

  lead_id: string | null;
  report_id: string | null;
  report_request_id: string | null;

  name: string | null;
  email: string | null;
  phone_number: string | null;

  country: string;
  currency: string;
  amount: number;

  payment_option: string;
  status: string;
  source: string;

  terms_accepted_at:
    Date | string | null;

  checkout_creation_status: string;
};

type ExistingOrderRow = {
  id: string;
  token: string;
  country: string;
  currency: string;
  amount: number;
  provider: string;
  payment_mode: string | null;
  provider_order_id: string | null;
  provider_ref: string | null;
  payment_option: string;
  status: string;
  paid_at: Date | string | null;
  email: string | null;
};

type ClaimResult =
  | {
      kind: "error";
      status: number;
      message: string;
    }
  | {
      kind: "existing";
      token: string;
      country: "IN" | "AE";
      currency: string;
      amount: number;
    }
  | {
      kind: "claimed";
      requestId: string;
      attemptId: string;
      order: PaymentOrder;
    };

// --------------------------------------------------
// RESPONSE HELPERS
// --------------------------------------------------

function reply(
  body: Record<string, unknown>,
  status: number
): Response {
  return Response.json(body, {
    status,
    headers: adminResponseHeaders(),
  });
}

function fail(
  message: string,
  status: number
): Response {
  return reply(
    { error: message },
    status
  );
}

function rejected(
  message: string,
  status: number
): ClaimResult {
  return {
    kind: "error",
    status,
    message,
  };
}

// --------------------------------------------------
// SITE CONFIGURATION
// --------------------------------------------------

function getSiteOrigin(): string {
  const value = process.env.SITE_URL;

  if (!value) {
    throw new Error(
      "SITE_URL is not configured."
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
      "Invalid site configuration."
    );
  }

  const local =
    url.hostname === "localhost" ||
    url.hostname === "127.0.0.1";

  if (
    url.protocol !== "https:" &&
    !(
      url.protocol === "http:" &&
      local &&
      process.env.VERCEL_ENV !== "production"
    )
  ) {
    throw new Error(
      "Invalid site protocol."
    );
  }

  return url.origin;
}

function privateOrderUrl(
  origin: string,
  token: string
): string {
  if (!TOKEN_RE.test(token)) {
    throw new Error(
      "Invalid private order token."
    );
  }

  return new URL(
    `/order/${token}`,
    origin
  ).toString();
}

// --------------------------------------------------
// REQUEST BODY VALIDATION
// --------------------------------------------------

async function readReference(
  req: Request
): Promise<string | Response> {
  const contentType =
    req.headers.get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();

  if (
    contentType !== "application/json"
  ) {
    return fail(
      "Unsupported request type.",
      415
    );
  }

  const length =
    req.headers.get("content-length");

  if (length !== null) {
    if (!/^\d+$/.test(length)) {
      return fail(
        "Invalid request length.",
        400
      );
    }

    const declared = Number(length);

    if (
      !Number.isSafeInteger(declared) ||
      declared > MAX_BODY_BYTES
    ) {
      return fail(
        "Request is too large.",
        413
      );
    }
  }

  if (!req.body) {
    return fail(
      "Invalid request.",
      400
    );
  }

  const reader = req.body.getReader();

  const chunks: Uint8Array[] = [];

  let total = 0;

  try {
    while (true) {
      const result =
        await reader.read();

      if (result.done) {
        break;
      }

      total += result.value.byteLength;

      if (total > MAX_BODY_BYTES) {
        await reader.cancel().catch(
          () => undefined
        );

        return fail(
          "Request is too large.",
          413
        );
      }

      chunks.push(result.value);
    }
  } catch {
    return fail(
      "Unable to read request.",
      400
    );
  } finally {
    reader.releaseLock();
  }

  if (
    length !== null &&
    Number(length) !== total
  ) {
    return fail(
      "Invalid request length.",
      400
    );
  }

  let body: unknown;

  try {
    const raw = new TextDecoder(
      "utf-8",
      { fatal: true }
    ).decode(
      Buffer.concat(chunks)
    );

    body = JSON.parse(raw);
  } catch {
    return fail(
      "Invalid JSON request.",
      400
    );
  }

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    return fail(
      "Invalid request.",
      400
    );
  }

  const data =
    body as Record<string, unknown>;

  if (
    Object.keys(data).length !== 1 ||
    !Object.prototype.hasOwnProperty.call(
      data,
      "publicReference"
    ) ||
    typeof data.publicReference !== "string" ||
    !REFERENCE_RE.test(
      data.publicReference
    )
  ) {
    return fail(
      "Invalid service request reference.",
      400
    );
  }

  return data.publicReference;
}

// --------------------------------------------------
// CUSTOMER DATA VALIDATION
// --------------------------------------------------

function validName(
  value: string | null
): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= 100 &&
    !/[\u0000-\u001F\u007F]/.test(value)
  );
}

function validEmail(
  value: string | null
): boolean {
  return (
    value === null ||
    (
      typeof value === "string" &&
      value.length <= 254 &&
      value === value.trim() &&
      EMAIL_RE.test(value) &&
      !value
        .toLowerCase()
        .endsWith("@deleted.invalid")
    )
  );
}

function validPhone(
  value: string | null
): value is string {
  return (
    typeof value === "string" &&
    PHONE_RE.test(value)
  );
}

function validProviderReference(
  provider: string,
  reference: string | null,
  mode: string | null
): boolean {
  if (mode !== "test" && mode !== "live") {
    return false;
  }

  if (
    provider !== "razorpay" &&
    provider !== "stripe"
  ) {
    return false;
  }

  if (getPaymentMode(provider) !== mode) {
    return false;
  }

  if (
    typeof reference !== "string"
  ) {
    return false;
  }

  if (provider === "razorpay") {
    return RAZORPAY_ORDER_RE.test(
      reference
    );
  }

  if (provider === "stripe") {
    return matchesStripeSessionMode(
      reference,
      mode
    );
  }

  return false;
}

// --------------------------------------------------
// ATOMIC CHECKOUT CLAIM
// --------------------------------------------------

async function claimCheckout(
  publicReference: string
): Promise<ClaimResult> {
  const sql = db();

  return sql.begin(
    async (tx): Promise<ClaimResult> => {

      // PAY_AFTER_TRANSACTION_LOCK_ORDER
      //
      // Match the relative table lock order
      // used by privacy deletion.

      await tx`
        SET LOCAL lock_timeout = '5s'
      `;

      await tx`
        SET LOCAL statement_timeout = '15s'
      `;

      await tx`
        LOCK TABLE
          public.reports,
          public.report_requests,
          public.leads,
          public.orders
        IN ROW EXCLUSIVE MODE
      `;

      await tx`
        LOCK TABLE public.service_requests
        IN ROW EXCLUSIVE MODE
      `;

      await tx`
        select r.id
        from public.reports r
        inner join public.service_requests sr
          on sr.report_id = r.id
        where sr.public_reference = ${publicReference}
        for update of r
      `;

      await tx`
        select rr.id
        from public.report_requests rr
        inner join public.service_requests sr
          on sr.report_request_id = rr.id
        where sr.public_reference = ${publicReference}
        for update of rr
      `;

      // Lock the service request.
      //
      // Concurrent requests must wait until
      // this transaction commits or rolls back.

      const rows = await tx<
        ServiceRequestRow[]
      >`
        select
          id,
          public_reference,
          order_id,
          lead_id,
          report_id,
          report_request_id,
          name,
          email,
          phone_number,
          country,
          currency,
          amount,
          payment_option,
          status,
          source,
          terms_accepted_at,
          checkout_creation_status

        from public.service_requests

        where public_reference =
          ${publicReference}

        for update
      `;

      if (rows.length === 0) {
        return rejected(
          "Service request not found.",
          404
        );
      }

      if (rows.length !== 1) {
        throw new Error(
          "Unexpected service request count."
        );
      }

      const request = rows[0];

      if (
        request.payment_option !==
          "pay_after" ||
        !isCountryCode(request.country)
      ) {
        return rejected(
          "Invalid service request configuration.",
          409
        );
      }

      const country = request.country;

      const associations = await tx<
        { id: string }[]
      >`
        select sr.id

        from public.service_requests sr

        inner join public.leads l
          on l.id = sr.lead_id

        where sr.id = ${request.id}::uuid

          and sr.name is not null

          and length(trim(sr.name))
            between 1 and 100

          and sr.phone_number ~
            '^[+][1-9][0-9]{7,14}$'

          and sr.phone_number = l.phone_number

          and lower(trim(sr.name)) =
            lower(trim(l.name))

          and sr.contacted_at is not null

          and sr.whatsapp_confirmed_at is not null

          and sr.terms_accepted_at is not null

          and l.whatsapp_confirmed_at is not null

          and l.lead_status <> 'do_not_contact'

          and lower(coalesce(l.email, ''))
            not like '%@deleted.invalid'

          and lower(coalesce(sr.email, ''))
            not like '%@deleted.invalid'

          and (
            (
              sr.source in ('direct', 'manual')

              and sr.report_id is null

              and sr.report_request_id is null
            )

            or (
              sr.source = 'free_ats'

              and sr.email is not distinct from
                lower(trim(l.email))


              and exists (
                select 1

                from public.report_requests rr

                inner join public.reports r
                  on r.id = rr.report_id

                where rr.id = sr.report_request_id

                  and rr.report_id = sr.report_id

                  and rr.lead_id = sr.lead_id

                  and rr.billing_country = sr.country

                  and rr.status = 'report_sent'

                  and rr.contacted_at is not null

                  and rr.report_sent_at is not null

                  and rr.converted_at is null
              )

              and not exists (
                select 1

                from public.orders o

                where (
                  o.report_request_id =
                    sr.report_request_id

                  or o.report_id = sr.report_id
                )

                and o.id is distinct from sr.order_id
              )
            )
          )

        for update of l
      `;

      if (
        associations.length !== 1 ||
        !validName(request.name) ||
        !validPhone(request.phone_number) ||
        !validEmail(request.email)
      ) {
        return rejected(
          "Customer or report association requires administrative review.",
          409
        );
      }

      assertStoredCheckoutAmount({
        country,
        currency: request.currency,
        amount: request.amount,
        paymentOption: "pay_after",
      });

      if (
        !isPaymentCheckoutAvailable(
          country,
          "pay_after"
        )
      ) {
        return rejected(
          "Pay-after checkout is currently unavailable.",
          503
        );
      }

      if (
        request.status !== "resume_ready" &&
        request.status !== "awaiting_payment"
      ) {
        return rejected(
          "The service request is not ready for payment.",
          409
        );
      }

      if (
        request.checkout_creation_status ===
          "creating" ||
        request.checkout_creation_status ===
          "review_required"
      ) {
        return rejected(
          "An existing checkout attempt requires review. Do not create another payment order.",
          409
        );
      }

      // --------------------------------------------
      // REUSE AN EXISTING PRIVATE PAYMENT LINK
      // --------------------------------------------

      if (
        request.checkout_creation_status ===
          "created"
      ) {
        if (
          !request.order_id ||
          request.status !== "awaiting_payment"
        ) {
          return rejected(
            "Existing checkout requires review.",
            409
          );
        }

        const orders = await tx<
          ExistingOrderRow[]
        >`
          select
            id,
            token,
            country,
            currency,
            amount,
            provider,
            payment_mode,
            provider_order_id,
            provider_ref,
            payment_option,
            status,
            paid_at,
            email

          from public.orders

          where id =
            ${request.order_id}::uuid

            and lead_id is not distinct from
              ${request.lead_id}::uuid

            and report_id is not distinct from
              ${request.report_id}::uuid

            and report_request_id is not distinct from
              ${request.report_request_id}::uuid

            and source = ${request.source}

            and name = trim(${request.name}::text)

            and phone_number =
              ${request.phone_number}

            and email is not distinct from
              ${request.email}::text

            and terms_accepted_at is not null

            and exists (
              select 1

              from public.service_requests sr

              where sr.id = ${request.id}::uuid

                and sr.order_id = orders.id

                and sr.terms_accepted_at =
                  orders.terms_accepted_at

                and sr.checkout_creation_status =
                  'created'

                and sr.checkout_attempt_id
                  is not null

                and sr.checkout_started_at
                  is not null

                and sr.checkout_completed_at
                  is not null

                and sr.checkout_completed_at >=
                  sr.checkout_started_at
            )

          limit 2
        `;

        const existing = orders[0];

        if (
          orders.length !== 1 ||
          !existing ||
          !TOKEN_RE.test(existing.token) ||
          existing.country !== country ||
          existing.currency !== request.currency ||
          existing.amount !== request.amount ||
          existing.payment_option !== "pay_after" ||
          existing.status !== "pending" ||
          existing.paid_at !== null ||
          existing.provider_ref !== null ||
          !validEmail(existing.email) ||
          (
            country === "IN" &&
            existing.provider !== "razorpay"
          ) ||
          (
            country === "AE" &&
            existing.provider !== "stripe"
          ) ||
          !validProviderReference(
            existing.provider,
            existing.provider_order_id,
            existing.payment_mode
          )
        ) {
          return rejected(
            "Existing payment order requires review.",
            409
          );
        }

        return {
          kind: "existing",
          token: existing.token,
          country,
          currency: existing.currency,
          amount: existing.amount,
        };
      }

      // --------------------------------------------
      // NEW CHECKOUT ELIGIBILITY
      // --------------------------------------------

      if (
        request.checkout_creation_status !==
          "not_started" ||
        request.order_id !== null ||
        request.status !== "resume_ready"
      ) {
        return rejected(
          "Service request checkout requires review.",
          409
        );
      }

      const name = request.name;
      const phoneNumber =
        request.phone_number;

      if (
        !validName(name) ||
        !validPhone(phoneNumber) ||
        !validEmail(request.email)
      ) {
        return rejected(
          "Complete the customer contact information before generating a payment link.",
          409
        );
      }

      // Do not fabricate customer consent.
      //
      // The executive workflow must record
      // actual acceptance before checkout.

      if (
        request.terms_accepted_at === null
      ) {
        return rejected(
          "Customer terms acceptance must be recorded before generating a payment link.",
          409
        );
      }

      if (
        request.source !== "direct" &&
        request.source !== "free_ats" &&
        request.source !== "manual"
      ) {
        return rejected(
          "Invalid service request source.",
          409
        );
      }

      const provider =
        resolvePaymentProvider(
          country,
          "pay_after"
        );

      if (provider === "dev") {
        throw new Error(
          "Invalid pay-after provider."
        );
      }

      const token = randomToken();

      const attemptId = randomUUID();

      // --------------------------------------------
      // CREATE THE LOCAL PAYMENT ORDER
      // --------------------------------------------

      const created = await tx<
        { id: string }[]
      >`
        insert into public.orders (
          token,
          name,
          email,
          phone_number,
          lead_id,
          report_id,
          report_request_id,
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
          ${name.trim()},
          ${request.email},
          ${phoneNumber},
          ${request.lead_id}::uuid,
          ${request.report_id}::uuid,
          ${request.report_request_id}::uuid,
          ${country},
          ${request.currency},
          ${request.amount},
          ${provider},
          ${resolveOrderPaymentMode(provider)},
          'pending',
          'pay_after',
          ${request.source},
          ${request.terms_accepted_at}
        )

        returning id
      `;

      if (
        created.length !== 1 ||
        !UUID_RE.test(created[0].id)
      ) {
        throw new Error(
          "Unable to create local payment order."
        );
      }

      const orderId = created[0].id;

      // --------------------------------------------
      // PERSIST THE EXCLUSIVE CHECKOUT CLAIM
      // --------------------------------------------

      const claimed = await tx<
        { id: string }[]
      >`
        update public.service_requests

        set
          order_id = ${orderId}::uuid,

          status = 'awaiting_payment',

          checkout_creation_status =
            'creating',

          checkout_attempt_id =
            ${attemptId}::uuid,

          checkout_started_at = now(),

          checkout_completed_at = null,

          updated_at = now()

        where id = ${request.id}::uuid

          and order_id is null

          and status = 'resume_ready'

          and checkout_creation_status =
            'not_started'

        returning id
      `;

      if (claimed.length !== 1) {
        throw new Error(
          "Unable to claim checkout creation."
        );
      }

      if (
        !isPaymentCheckoutAvailable(
          country,
          "pay_after"
        )
      ) {
        throw new Error(
          "Checkout availability changed."
        );
      }

      return {
        kind: "claimed",

        requestId: request.id,

        attemptId,

        order: {
          id: orderId,
          token,
          name: name.trim(),
          email: request.email,
          phoneNumber,
          country,
          currency: request.currency,
          amount: request.amount,
          provider,
          paymentOption: "pay_after",
        },
      };
    }
  );
}

// --------------------------------------------------
// COMPLETE CHECKOUT CREATION
// --------------------------------------------------

async function completeCheckout(
  requestId: string,
  attemptId: string,
  order: PaymentOrder
): Promise<void> {
  const sql = db();

  const updated = await sql<
    { id: string }[]
  >`
    update public.service_requests sr

    set
      checkout_creation_status =
        'created',

      checkout_completed_at = now(),

      updated_at = now()

    where sr.id = ${requestId}::uuid

      and sr.order_id = ${order.id}::uuid

      and sr.checkout_attempt_id =
        ${attemptId}::uuid

      and sr.checkout_creation_status =
        'creating'

      and sr.status = 'awaiting_payment'

      and sr.payment_option = 'pay_after'

      and sr.country = ${order.country}

      and sr.currency = ${order.currency}

      and sr.amount = ${order.amount}

      and exists (
        select 1

        from public.orders o

        where o.id = sr.order_id

          and o.token = ${order.token}

          and o.provider = ${order.provider}
          and o.payment_mode = ${resolveOrderPaymentMode(order.provider)}

          and o.country = sr.country

          and o.currency = sr.currency

          and o.amount = sr.amount

          and o.payment_option = 'pay_after'

          and o.lead_id is not distinct from
            sr.lead_id

          and o.report_id is not distinct from
            sr.report_id

          and o.report_request_id is not distinct from
            sr.report_request_id

          and o.source = sr.source

          and o.name = trim(sr.name)

          and o.phone_number = sr.phone_number

          and o.email is not distinct from sr.email

          and sr.terms_accepted_at is not null

          and o.terms_accepted_at =
            sr.terms_accepted_at

          and sr.contacted_at is not null

          and sr.whatsapp_confirmed_at is not null

          and exists (
            select 1
            from public.leads l
            where l.id = sr.lead_id

              and l.phone_number = sr.phone_number

              and l.whatsapp_confirmed_at
                is not null

              and l.lead_status <> 'do_not_contact'

              and lower(coalesce(l.email, ''))
                not like '%@deleted.invalid'
          )

          and (
            (
              sr.source in ('direct', 'manual')

              and sr.report_id is null

              and sr.report_request_id is null
            )

            or (
              sr.source = 'free_ats'

              and exists (
                select 1

                from public.report_requests rr

                where rr.id = sr.report_request_id

                  and rr.report_id = sr.report_id

                  and rr.lead_id = sr.lead_id

                  and rr.billing_country = sr.country

                  and rr.status = 'report_sent'

                  and rr.report_sent_at is not null

                  and rr.converted_at is null
              )
            )
          )

          and o.status = 'pending'

          and o.paid_at is null

          and o.provider_ref is null

          and (
            (
              o.provider = 'razorpay'
              and o.payment_mode in ('test', 'live')
              and o.provider_order_id ~
                '^order_[A-Za-z0-9]{1,64}$'
            )
            or (
              o.provider = 'stripe'
              and (
                (
                  o.payment_mode = 'test'
                  and o.provider_order_id ~
                    '^cs_test_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
                )
                or (
                  o.payment_mode = 'live'
                  and o.provider_order_id ~
                    '^cs_live_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
                )
              )
            )
          )

          and lower(coalesce(o.email, ''))
            not like '%@deleted.invalid'
      )

    returning sr.id
  `;

  if (updated.length !== 1) {
    throw new Error(
      "Unable to finalize checkout creation."
    );
  }
}

// --------------------------------------------------
// AMBIGUOUS FAILURE PROTECTION
// --------------------------------------------------

async function markReviewRequired(
  requestId: string,
  attemptId: string
): Promise<void> {
  const sql = db();

  await sql`
    update public.service_requests

    set
      checkout_creation_status =
        'review_required',

      updated_at = now()

    where id = ${requestId}::uuid

      and checkout_attempt_id =
        ${attemptId}::uuid

      and checkout_creation_status =
        'creating'
  `;
}

// --------------------------------------------------
// ADMIN PAYMENT-LINK ENDPOINT
// --------------------------------------------------

export async function POST(
  req: Request
): Promise<Response> {
  const denied = guardAdminApi(req);

  if (denied) {
    return denied;
  }

  let activeClaim: {
    requestId: string;
    attemptId: string;
  } | null = null;

  try {
    // --------------------------------------------
    // 1. Global launch protection.
    // --------------------------------------------

    if (
      process.env.PAY_AFTER_ENABLED !==
        "true"
    ) {
      return fail(
        "Pay-after checkout is currently unavailable.",
        503
      );
    }

    const siteOrigin = getSiteOrigin();

    if (req.headers.get("origin") !== siteOrigin) {
      return fail(
        "Invalid request origin.",
        403
      );
    }

    // --------------------------------------------
    // 2. Administrator rate limiting.
    // --------------------------------------------

    if (
      !(await allow(
        req,
        "admin-pay-after-payment-link",
        30,
        3600,
        { failClosed: true }
      ))
    ) {
      return fail(
        "Too many payment-link requests.",
        429
      );
    }

    // --------------------------------------------
    // 3. Read the service request reference.
    // --------------------------------------------

    const reference =
      await readReference(req);

    if (typeof reference !== "string") {
      return reference;
    }

    // --------------------------------------------
    // 4. Atomically claim checkout creation.
    //
    // This transaction commits before the
    // external payment gateway is contacted.
    // --------------------------------------------

    const claim =
      await claimCheckout(reference);

    if (claim.kind === "error") {
      return fail(
        claim.message,
        claim.status
      );
    }

    // --------------------------------------------
    // 5. Reuse an existing private payment link.
    // --------------------------------------------

    if (claim.kind === "existing") {
      if (
        !isPaymentCheckoutAvailable(
          claim.country,
          "pay_after"
        )
      ) {
        return fail(
          "Pay-after checkout is currently unavailable.",
          503
        );
      }

      return reply(
        {
          ok: true,
          reused: true,
          publicReference: reference,
          country: claim.country,
          currency: claim.currency,
          amount: claim.amount,
          paymentUrl: privateOrderUrl(
            siteOrigin,
            claim.token
          ),
        },
        200
      );
    }

    activeClaim = {
      requestId: claim.requestId,
      attemptId: claim.attemptId,
    };

    // --------------------------------------------
    // 6. Recheck availability.
    // --------------------------------------------

    if (
      !isPaymentCheckoutAvailable(
        claim.order.country,
        "pay_after"
      )
    ) {
      throw new Error(
        "Checkout availability changed."
      );
    }

    // --------------------------------------------
    // 7. Create the gateway checkout.
    //
    // Never retry automatically.
    // --------------------------------------------

    const checkout =
      await createCheckout(
        claim.order
      );

    if (
      checkout.provider !==
        claim.order.provider ||
      checkout.provider === "dev"
    ) {
      throw new Error(
        "Unexpected checkout provider."
      );
    }

    const expectedUrl =
      privateOrderUrl(
        siteOrigin,
        claim.order.token
      );

    if (
      checkout.url !== expectedUrl
    ) {
      throw new Error(
        "Unexpected private payment URL."
      );
    }

    // --------------------------------------------
    // 8. Persist successful gateway association.
    // --------------------------------------------

    await completeCheckout(
      claim.requestId,
      claim.attemptId,
      claim.order
    );

    activeClaim = null;

    // --------------------------------------------
    // 9. Final availability protection.
    // --------------------------------------------

    if (
      !isPaymentCheckoutAvailable(
        claim.order.country,
        "pay_after"
      )
    ) {
      return fail(
        "Pay-after checkout is currently unavailable.",
        503
      );
    }

    // --------------------------------------------
    // 10. Return only the private website link.
    //
    // No gateway secrets or hosted checkout
    // credentials are returned to the executive.
    //
    // Checkout creation does not confirm payment.
    // --------------------------------------------

    return reply(
      {
        ok: true,

        reused: false,

        publicReference: reference,

        country: claim.order.country,

        currency: claim.order.currency,

        amount: claim.order.amount,

        paymentUrl: expectedUrl,
      },
      201
    );

  } catch {
    if (activeClaim) {
      try {
        await markReviewRequired(
          activeClaim.requestId,
          activeClaim.attemptId
        );
      } catch {
        // The persistent 'creating' state
        // continues to block another attempt.

        console.error(
          "Unable to update checkout review state."
        );
      }
    }

    console.error(
      "Admin pay-after checkout creation failed."
    );

    return fail(
      "Unable to generate the payment link. Review the existing checkout state before retrying.",
      503
    );
  }
}
