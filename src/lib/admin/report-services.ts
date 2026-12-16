import {
  resolveOrderPaymentMode,
  getPaymentMode,
  matchesStripeSessionMode,
} from "@/lib/payments/payment-mode";
import "server-only";

import { db } from "@/lib/db";
import { randomToken } from "@/lib/tokens";

import type {
  PaymentOption,
} from "@/config/prices";

import {
  normalizeCustomerPhone,
} from "@/lib/admin/customers";

import {
  isCountryCode,
  getCurrency,
  minorAmount,
} from "@/lib/pricing";

import {
  isPaymentOptionAvailable,
  isPaymentCheckoutAvailable,
} from "@/config/payment-availability";

import {
  createCheckout,
  resolvePaymentProvider,
  type PaymentOrder,
} from "@/lib/payments";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SERVICE_REFERENCE_RE =
  /^PG-REQ-[A-F0-9]{32}$/;

const ORDER_REFERENCE_RE =
  /^PG-ORD-[A-F0-9]{32}$/;

const TOKEN_RE =
  /^[A-Za-z0-9_-]{20,64}$/;

const PHONE_RE =
  /^\+[1-9][0-9]{7,14}$/;

export class ReportServiceError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
    public readonly code = "REPORT_SERVICE_ERROR"
  ) {
    super(message);
    this.name = "ReportServiceError";
  }
}

type CreateReportServiceInput = {
  requestId: string;
  confirmCustomerAcceptance: unknown;
  confirmTerms: unknown;
  confirmedAmount: unknown;
};

type ReportRequestRow = {
  id: string;
  report_id: string;
  lead_id: string | null;
  billing_country: string | null;
  status: string;
  contacted_at: Date | null;
  report_sent_at: Date | null;
  converted_at: Date | null;
};

type CustomerRow = {
  id: string;
  name: string | null;
  email: string | null;
  phone_number: string | null;
  billing_country: string | null;
  whatsapp_confirmed_at: Date | null;
  lead_status: string;
};

type CreatedRow = {
  id: string;
  public_reference: string;
};

type ExistingOrderRow = {
  id: string;
  public_reference: string;
  token: string;
  lead_id: string | null;
  report_id: string | null;
  report_request_id: string | null;
  name: string;
  email: string | null;
  phone_number: string | null;
  country: string;
  currency: string;
  amount: number;
  provider: string;
  payment_mode: string | null;
  provider_order_id: string | null;
  provider_ref: string | null;
  payment_option: string;
  source: string;
  status: string;
  paid_at: Date | null;
  terms_accepted_at: Date | null;
};

// --------------------------------------------------
// ERROR HELPERS
// --------------------------------------------------

function unavailable(): never {
  throw new ReportServiceError(
    "The selected service is currently unavailable.",
    503,
    "SERVICE_UNAVAILABLE"
  );
}

function conflict(): never {
  throw new ReportServiceError(
    "A payment or service workflow already exists for this report.",
    409,
    "EXISTING_SERVICE_WORKFLOW"
  );
}

function checkoutReviewRequired(): never {
  throw new ReportServiceError(
    "The existing checkout requires administrative review. Do not create another payment order.",
    409,
    "CHECKOUT_REVIEW_REQUIRED"
  );
}

// --------------------------------------------------
// INPUT VALIDATION
// --------------------------------------------------

function validateInput(
  input: CreateReportServiceInput
): number {
  if (
    typeof input.requestId !== "string" ||
    !UUID_RE.test(input.requestId)
  ) {
    throw new ReportServiceError(
      "Invalid report request."
    );
  }

  if (
    input.confirmCustomerAcceptance !== true ||
    input.confirmTerms !== true
  ) {
    throw new ReportServiceError(
      "Customer acceptance and terms confirmation are required."
    );
  }

  const amount = input.confirmedAmount;

  if (
    typeof amount !== "number" ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    amount > 2147483647
  ) {
    throw new ReportServiceError(
      "Invalid confirmed service amount."
    );
  }

  return amount;
}

function validateEmail(
  email: string | null
): string | null {
  if (email === null) {
    return null;
  }

  const value = email.trim().toLowerCase();

  if (
    !value ||
    value.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ||
    /[\u0000-\u001f\u007f]/.test(value) ||
    value.endsWith("@deleted.invalid")
  ) {
    throw new ReportServiceError(
      "The linked customer email requires review.",
      409,
      "CUSTOMER_REVIEW_REQUIRED"
    );
  }

  return value;
}

// --------------------------------------------------
// PRIVATE PAYMENT URL
// --------------------------------------------------

function getSiteOrigin(): string {
  const configured = process.env.SITE_URL;

  if (!configured) {
    throw new ReportServiceError(
      "Payment configuration is unavailable.",
      503
    );
  }

  let url: URL;

  try {
    url = new URL(configured);
  } catch {
    throw new ReportServiceError(
      "Invalid payment configuration.",
      503
    );
  }

  const localDevelopment =
    process.env.NODE_ENV !== "production" &&
    process.env.VERCEL_ENV !== "production" &&
    url.protocol === "http:" &&
    (
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1"
    );

  if (
    (
      url.protocol !== "https:" &&
      !localDevelopment
    ) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new ReportServiceError(
      "Invalid payment configuration.",
      503
    );
  }

  return url.origin;
}

function buildPaymentUrl(
  token: string,
  origin: string
): string {
  if (!TOKEN_RE.test(token)) {
    checkoutReviewRequired();
  }

  return new URL(
    `/order/${token}`,
    origin
  ).toString();
}

function validProviderOrderId(
  provider: string,
  providerOrderId: string | null,
  mode: string | null
): boolean {
  if (
    !providerOrderId ||
    (mode !== "test" && mode !== "live")
  ) {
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

  if (provider === "razorpay") {
    return /^order_[A-Za-z0-9]{1,64}$/.test(
      providerOrderId
    );
  }

  return matchesStripeSessionMode(
    providerOrderId,
    mode
  );
}

// --------------------------------------------------
// SHARED REPORT SERVICE TRANSACTION
// --------------------------------------------------

async function prepareReportService(
  input: CreateReportServiceInput,
  paymentOption: PaymentOption
) {
  const confirmedAmount = validateInput(input);

  const origin =
    paymentOption === "prepaid"
      ? getSiteOrigin()
      : null;

  const sql = db();

  return sql.begin(async (tx) => {
    await tx`
      SET LOCAL lock_timeout = '5s'
    `;

    await tx`
      SET LOCAL statement_timeout = '15s'
    `;

    // Preserve the privacy deletion lock order.

    await tx`
      LOCK TABLE
        public.reports,
        public.report_requests,
        public.leads,
        public.orders,
        public.service_requests
      IN ROW EXCLUSIVE MODE
    `;

    // Lock the original report.

    const reports = await tx<
      { id: string }[]
    >`
      select r.id

      from public.reports r

      inner join public.report_requests rr
        on rr.report_id = r.id

      where rr.id = ${input.requestId}::uuid

        and r.expires_at > now()

      for update of r
    `;

    if (reports.length !== 1) {
      throw new ReportServiceError(
        "Report is unavailable or expired.",
        404,
        "REPORT_UNAVAILABLE"
      );
    }

    // Serialize prepaid and pay-after creation
    // using the same report request row.

    const requests = await tx<
      ReportRequestRow[]
    >`
      select
        id,
        report_id,
        lead_id,
        billing_country,
        status,
        contacted_at,
        report_sent_at,
        converted_at

      from public.report_requests

      where id = ${input.requestId}::uuid

        and report_id = ${reports[0].id}::uuid

      for update
    `;

    const request = requests[0];

    if (requests.length !== 1 || !request) {
      throw new ReportServiceError(
        "Report request is unavailable.",
        404
      );
    }

    if (
      request.status !== "report_sent" ||
      !request.report_sent_at ||
      !request.contacted_at ||
      !request.lead_id ||
      request.converted_at !== null
    ) {
      throw new ReportServiceError(
        "Complete the free report delivery before creating a paid service.",
        409,
        "REPORT_NOT_ELIGIBLE"
      );
    }

    const country = request.billing_country;

    if (!isCountryCode(country)) {
      throw new ReportServiceError(
        "Confirm the customer's billing country first.",
        409
      );
    }

    if (
      !isPaymentOptionAvailable(
        country,
        paymentOption
      )
    ) {
      unavailable();
    }

    const currency = getCurrency(country);

    // --------------------------------------------------
    // REUSE EXISTING CUSTOMER
    // --------------------------------------------------

    const customers = await tx<
      CustomerRow[]
    >`
      select
        id,
        name,
        email,
        phone_number,
        billing_country,
        whatsapp_confirmed_at,
        lead_status

      from public.leads

      where id = ${request.lead_id}::uuid

      for update
    `;

    const customer = customers[0];

    if (
      customers.length !== 1 ||
      !customer ||
      !customer.whatsapp_confirmed_at ||
      customer.lead_status === "do_not_contact"
    ) {
      throw new ReportServiceError(
        "The linked customer is not eligible.",
        409,
        "CUSTOMER_NOT_ELIGIBLE"
      );
    }

    const name = customer.name?.trim();

    if (
      !name ||
      name.length > 100 ||
      /[\u0000-\u001f\u007f]/.test(name)
    ) {
      throw new ReportServiceError(
        "Confirm the customer's name first.",
        409
      );
    }

    // The report request determines the billing
    // country for this purchase. A customer's
    // historical billing country must not prevent
    // purchases in another supported market.

    const phoneNumber = normalizeCustomerPhone(
      customer.phone_number
    );

    if (
      !phoneNumber ||
      phoneNumber !== customer.phone_number ||
      !PHONE_RE.test(phoneNumber)
    ) {
      throw new ReportServiceError(
        "Confirm the customer's WhatsApp number.",
        409
      );
    }

    const email = validateEmail(customer.email);

    // --------------------------------------------------
    // CROSS-TABLE DUPLICATE PREVENTION
    // --------------------------------------------------

    const existingServices = await tx<
      { id: string }[]
    >`
      select id

      from public.service_requests

      where (
        report_request_id =
          ${request.id}::uuid

        or report_id =
          ${request.report_id}::uuid
      )

      and (
        status <> 'cancelled'

        or order_id is not null

        or checkout_creation_status <>
          'not_started'
      )

      limit 2
    `;

    if (existingServices.length !== 0) {
      conflict();
    }

    const existingOrders = await tx<
      ExistingOrderRow[]
    >`
      select
        id,
        public_reference,
        token,
        lead_id,
        report_id,
        report_request_id,
        name,
        email,
        phone_number,
        country,
        currency,
        amount,
        provider,
        payment_mode,
        provider_order_id,
        provider_ref,
        payment_option,
        source,
        status,
        paid_at,
        terms_accepted_at

      from public.orders

      where report_request_id =
        ${request.id}::uuid

        or report_id =
          ${request.report_id}::uuid

      limit 2

      for update
    `;

    if (existingOrders.length > 1) {
      checkoutReviewRequired();
    }

    // --------------------------------------------------
    // REUSE EXISTING PREPAID PAYMENT LINK
    // --------------------------------------------------

    const existing = existingOrders[0];

    if (existing) {
      if (
        paymentOption !== "prepaid" ||
        existing.payment_option !== "prepaid"
      ) {
        conflict();
      }

      if (
        existing.status !== "pending" ||
        existing.paid_at !== null ||
        existing.provider_ref !== null
      ) {
        conflict();
      }

      if (
        existing.source !== "free_ats" ||
        existing.lead_id !== customer.id ||
        existing.report_id !== request.report_id ||
        existing.report_request_id !== request.id ||
        existing.country !== country ||
        existing.currency !== currency ||
        existing.name !== name ||
        existing.email !== email ||
        existing.phone_number !== phoneNumber ||
        !existing.terms_accepted_at ||
        !UUID_RE.test(existing.id) ||
        !ORDER_REFERENCE_RE.test(
          existing.public_reference
        ) ||
        !Number.isSafeInteger(existing.amount) ||
        existing.amount <= 0
      ) {
        checkoutReviewRequired();
      }

      if (existing.amount !== confirmedAmount) {
        throw new ReportServiceError(
          "Confirm the original stored payment amount.",
          409,
          "PRICE_CONFIRMATION_REQUIRED"
        );
      }

      if (
        !validProviderOrderId(
          existing.provider,
          existing.provider_order_id,
          existing.payment_mode
        )
      ) {
        checkoutReviewRequired();
      }

      if (
        !isPaymentCheckoutAvailable(
          country,
          "prepaid"
        )
      ) {
        unavailable();
      }

      const provider = resolvePaymentProvider(
        country,
        "prepaid"
      );

      if (
        provider === "dev" ||
        provider !== existing.provider ||
        !origin
      ) {
        checkoutReviewRequired();
      }

      return {
        kind: "prepaid_reused" as const,

        result: {
          ok: true as const,

          requestId: request.id,

          orderId: existing.id,

          publicReference:
            existing.public_reference,

          paymentOption: "prepaid" as const,

          status: "pending" as const,

          reused: true as const,

          country,

          currency,

          amount: existing.amount,

          paymentUrl: buildPaymentUrl(
            existing.token,
            origin
          ),
        },
      };
    }

    // --------------------------------------------------
    // VALIDATE CURRENT PRICE FOR NEW WORKFLOWS
    // --------------------------------------------------

    const amount = minorAmount(
      country,
      paymentOption
    );

    if (
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      amount > 2147483647 ||
      amount !== confirmedAmount
    ) {
      throw new ReportServiceError(
        "The service price has changed. Confirm the current amount.",
        409,
        "PRICE_CONFIRMATION_REQUIRED"
      );
    }

    if (
      !isPaymentOptionAvailable(
        country,
        paymentOption
      )
    ) {
      unavailable();
    }

    // --------------------------------------------------
    // CREATE PAY-AFTER SERVICE REQUEST
    // --------------------------------------------------

    if (paymentOption === "pay_after") {
      const created = await tx<
        CreatedRow[]
      >`
        insert into public.service_requests (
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
          contacted_at,
          whatsapp_confirmed_at,
          created_at,
          updated_at
        )

        values (
          ${customer.id}::uuid,
          ${request.report_id}::uuid,
          ${request.id}::uuid,
          ${name},
          ${email},
          ${phoneNumber},
          ${country},
          ${currency},
          ${amount},
          'pay_after',
          'contacted',
          'free_ats',
          now(),
          now(),
          now(),
          now(),
          now()
        )

        returning
          id,
          public_reference
      `;

      const service = created[0];

      if (
        created.length !== 1 ||
        !service ||
        !UUID_RE.test(service.id) ||
        !SERVICE_REFERENCE_RE.test(
          service.public_reference
        )
      ) {
        throw new Error(
          "Unexpected service creation result."
        );
      }

      if (
        !isPaymentOptionAvailable(
          country,
          "pay_after"
        )
      ) {
        unavailable();
      }

      return {
        kind: "pay_after_created" as const,

        result: {
          ok: true as const,

          requestId: request.id,

          serviceId: service.id,

          publicReference:
            service.public_reference,

          paymentOption: "pay_after" as const,

          status: "contacted" as const,

          country,

          currency,

          amount,
        },
      };
    }

    // --------------------------------------------------
    // CREATE PREPAID LOCAL ORDER
    // --------------------------------------------------

    if (
      !origin ||
      !isPaymentCheckoutAvailable(
        country,
        "prepaid"
      )
    ) {
      unavailable();
    }

    const provider = resolvePaymentProvider(
      country,
      "prepaid"
    );

    // Report-linked orders must never use
    // simulated development payments.

    if (provider === "dev") {
      unavailable();
    }

    const token = randomToken();

    if (!TOKEN_RE.test(token)) {
      throw new Error(
        "Invalid generated order token."
      );
    }

    const created = await tx<
      CreatedRow[]
    >`
      insert into public.orders (
        token,
        lead_id,
        report_id,
        report_request_id,
        name,
        email,
        phone_number,
        country,
        currency,
        amount,
        provider,
        payment_mode,
        payment_option,
        source,
        status,
        terms_accepted_at,
        whatsapp_contacted_at,
        created_at
      )

      values (
        ${token},
        ${customer.id}::uuid,
        ${request.report_id}::uuid,
        ${request.id}::uuid,
        ${name},
        ${email},
        ${phoneNumber},
        ${country},
        ${currency},
        ${amount},
        ${provider},
        ${resolveOrderPaymentMode(provider)},
        'prepaid',
        'free_ats',
        'pending',
        now(),
        now(),
        now()
      )

      returning
        id,
        public_reference
    `;

    const order = created[0];

    if (
      created.length !== 1 ||
      !order ||
      !UUID_RE.test(order.id) ||
      !ORDER_REFERENCE_RE.test(
        order.public_reference
      )
    ) {
      throw new Error(
        "Unexpected order creation result."
      );
    }

    if (
      !isPaymentCheckoutAvailable(
        country,
        "prepaid"
      )
    ) {
      unavailable();
    }

    const paymentOrder: PaymentOrder = {
      id: order.id,

      token,

      name,

      email,

      phoneNumber,

      country,

      currency,

      amount,

      provider,

      paymentOption: "prepaid",
    };

    // Commit the local order before contacting
    // the external payment gateway.

    return {
      kind: "prepaid_created" as const,

      requestId: request.id,

      reportId: request.report_id,

      customerId: customer.id,

      publicReference:
        order.public_reference,

      origin,

      paymentOrder,
    };
  });
}

// --------------------------------------------------
// PAY-AFTER PUBLIC FUNCTION
// --------------------------------------------------

export async function createReportPayAfterService(
  input: CreateReportServiceInput
) {
  const prepared = await prepareReportService(
    input,
    "pay_after"
  );

  if (
    prepared.kind !== "pay_after_created"
  ) {
    throw new Error(
      "Unexpected pay-after preparation result."
    );
  }

  return prepared.result;
}

// --------------------------------------------------
// PREPAID PUBLIC FUNCTION
// --------------------------------------------------

export async function createReportPrepaidService(
  input: CreateReportServiceInput
) {
  const prepared = await prepareReportService(
    input,
    "prepaid"
  );

  if (prepared.kind === "prepaid_reused") {
    return prepared.result;
  }

  if (prepared.kind !== "prepaid_created") {
    throw new Error(
      "Unexpected prepaid preparation result."
    );
  }

  const order = prepared.paymentOrder;

  const expectedUrl = buildPaymentUrl(
    order.token,
    prepared.origin
  );

  // Only the transaction that inserted the order
  // may initiate external checkout creation.
  //
  // Existing orders without a provider identifier
  // must never automatically retry remote creation.

  try {
    if (
      !isPaymentCheckoutAvailable(
        order.country,
        "prepaid"
      )
    ) {
      unavailable();
    }

    const checkout = await createCheckout(order);

    if (
      checkout.provider !== order.provider ||
      checkout.provider === "dev" ||
      checkout.url !== expectedUrl
    ) {
      throw new Error(
        "Unexpected checkout result."
      );
    }

    // Confirm the persisted gateway association
    // before releasing the private payment URL.

    const sql = db();

    const rows = await sql<
      {
        id: string;
        payment_mode: string | null;
        provider_order_id: string | null;
      }[]
    >`
      select
        o.id,
        o.payment_mode,
        o.provider_order_id

      from public.orders o

      inner join public.report_requests rr
        on rr.id = o.report_request_id

      inner join public.reports r
        on r.id = o.report_id

      inner join public.leads l
        on l.id = o.lead_id

      where o.id = ${order.id}::uuid

        and o.token = ${order.token}

        and o.lead_id =
          ${prepared.customerId}::uuid

        and o.report_id =
          ${prepared.reportId}::uuid

        and o.report_request_id =
          ${prepared.requestId}::uuid

        and rr.report_id = o.report_id

        and rr.lead_id = o.lead_id

        and rr.billing_country = o.country

        and rr.status = 'report_sent'

        and rr.report_sent_at is not null

        and rr.converted_at is null

        and r.expires_at > now()

        and l.phone_number = o.phone_number

        and l.whatsapp_confirmed_at is not null

        and l.lead_status <> 'do_not_contact'

        and o.name = ${order.name}

        and o.phone_number =
          ${order.phoneNumber ?? null}

        and o.email is not distinct from
          ${order.email}::text

        and o.provider = ${order.provider}

        and o.country = ${order.country}

        and o.currency = ${order.currency}

        and o.amount = ${order.amount}

        and o.payment_option = 'prepaid'

        and o.source = 'free_ats'

        and o.status = 'pending'

        and o.paid_at is null

        and o.provider_ref is null

        and o.provider_order_id is not null

        and o.terms_accepted_at is not null

        and lower(coalesce(o.email, ''))
          not like '%@deleted.invalid'

      limit 2
    `;

    if (
      rows.length !== 1 ||
      !validProviderOrderId(
        order.provider,
        rows[0].provider_order_id,
        rows[0].payment_mode
      )
    ) {
      throw new Error(
        "Checkout association requires review."
      );
    }

    if (
      !isPaymentCheckoutAvailable(
        order.country,
        "prepaid"
      )
    ) {
      unavailable();
    }

    return {
      ok: true as const,

      requestId: prepared.requestId,

      orderId: order.id,

      publicReference:
        prepared.publicReference,

      paymentOption: "prepaid" as const,

      status: "pending" as const,

      reused: false as const,

      country: order.country,

      currency: order.currency,

      amount: order.amount,

      paymentUrl: expectedUrl,
    };
  } catch {
    // Preserve the local order even when remote
    // checkout creation fails ambiguously.
    //
    // Never delete it or automatically create
    // another gateway order.

    console.error(
      "Report-linked prepaid checkout requires administrative review."
    );

    throw new ReportServiceError(
      "Payment checkout could not be safely completed. Refresh the report and review the existing order before continuing.",
      503,
      "CHECKOUT_REVIEW_REQUIRED"
    );
  }
}