import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

// --------------------------------------------------
// SYNTHETIC TEST CONFIGURATION
// --------------------------------------------------

const SITE = "https://posting-global.test";

const TOKEN =
  "synthetic_order_token_123456789";

const INTERNAL_ID =
  "11111111-1111-4111-8111-111111111111";

const ORDER_ID = "order_Synthetic123";

const PAYMENT_ID = "pay_Synthetic456";

const SECOND_PAYMENT_ID = "pay_Synthetic789";

const CHECKOUT_SECRET =
  "synthetic-checkout-secret";

const WEBHOOK_SECRET =
  "synthetic-webhook-secret";

const TEST_KEY = "rzp_test_synthetic";

const API_BASE =
  "https://api.razorpay.com/v1";

const RETRY_PATH =
  "/api/payments/razorpay/retry";

const RECONCILE_PATH =
  "/api/payments/razorpay/reconcile";

const VERIFY_PATH =
  "/api/payments/razorpay/verify";

const WEBHOOK_PATH =
  "/api/webhooks/razorpay";

const env = process.env as Record<
  string,
  string | undefined
>;

// --------------------------------------------------
// ENVIRONMENT ISOLATION
// --------------------------------------------------

const ENV_KEYS = [
  "NODE_ENV",
  "VERCEL_ENV",
  "SITE_URL",
  "DATABASE_URL",
  "PAYMENT_PROVIDER",
  "RAZORPAY_SANDBOX_ENABLED",
  "RAZORPAY_LIVE_ENABLED",
  "STRIPE_LIVE_ENABLED",
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "RESEND_API_KEY",
  "TURNSTILE_SECRET_KEY",
  "PRIVACY_DELETION_ENABLED",
  "PREPAID_ENABLED",
  "PREPAID_IN_ENABLED",
  "PREPAID_AE_ENABLED",
  "PAY_AFTER_ENABLED",
  "PAY_AFTER_IN_PREVIEW_READY",
  "PAY_AFTER_IN_ENABLED",
  "PAY_AFTER_AE_ENABLED",
] as const;

const originalEnvironment = new Map(
  ENV_KEYS.map((key) => [
    key,
    env[key],
  ])
);

const globals = globalThis as unknown as {
  __sql?: unknown;
};

const originalSql = globals.__sql;

const originalFetch = globalThis.fetch;

function resetEnvironment() {
  for (const key of ENV_KEYS) {
    delete env[key];
  }

  Object.assign(env, {
    NODE_ENV: "test",
    VERCEL_ENV: "development",

    SITE_URL: SITE,

    PAYMENT_PROVIDER: "razorpay",

    RAZORPAY_SANDBOX_ENABLED: "true",

    RAZORPAY_KEY_ID: TEST_KEY,

    RAZORPAY_KEY_SECRET:
      CHECKOUT_SECRET,

    RAZORPAY_WEBHOOK_SECRET:
      WEBHOOK_SECRET,

    PRIVACY_DELETION_ENABLED: "false",

    PREPAID_ENABLED: "false",
    PREPAID_IN_ENABLED: "false",
    PREPAID_AE_ENABLED: "false",

    PAY_AFTER_ENABLED: "false",
    PAY_AFTER_IN_PREVIEW_READY: "false",
    PAY_AFTER_IN_ENABLED: "false",
    PAY_AFTER_AE_ENABLED: "false",
  });

  // DATABASE_URL is deliberately absent.
  //
  // If the mock database is not used,
  // the application must not connect
  // to a real database.
}

function restoreEnvironment() {
  for (const key of ENV_KEYS) {
    const value =
      originalEnvironment.get(key);

    if (value === undefined) {
      delete env[key];
    } else {
      env[key] = value;
    }
  }
}

function enableIndiaPrepaid() {
  env.PREPAID_ENABLED = "true";
  env.PREPAID_IN_ENABLED = "true";
}

// --------------------------------------------------
// TEST FIXTURES
// --------------------------------------------------

function makeOrder() {
  return {
    id: INTERNAL_ID,
    token: TOKEN,

    name: "Synthetic Customer",
    email: "customer@example.invalid" as string | null,
    phone_number: "+12025550123",

    country: "IN",
    currency: "INR",
    amount: 60000,

    provider: "razorpay",
    payment_mode: "test" as string | null,
    provider_order_id: ORDER_ID,

    provider_ref:
      null as string | null,

    payment_option: "prepaid",
    source: "direct",

    status: "pending",

    paid_at:
      null as Date | null,
  };
}

function makePayment() {
  return {
    id: PAYMENT_ID,
    entity: "payment",

    order_id: ORDER_ID,

    amount: 60000,
    currency: "INR",

    status: "captured",
    captured: true,

    amount_refunded: 0,
  };
}

function makeRemoteOrder() {
  return {
    id: ORDER_ID,
    entity: "order",

    amount: 60000,
    amount_paid: 0,
    amount_due: 60000,

    currency: "INR",
    receipt: INTERNAL_ID,

    status: "created",
  };
}

type TestOrder =
  ReturnType<typeof makeOrder>;

type TestPayment =
  ReturnType<typeof makePayment>;

let order: TestOrder;

let payments: TestPayment[];

let remoteOrder:
  ReturnType<typeof makeRemoteOrder>;

let sqlCalls: string[];

let networkCalls: string[];

let unexpectedOperations: string[];

let paymentUpdates: number;

let rateStorageFailure: boolean;

let rateStorageFailures: number;

// --------------------------------------------------
// UNEXPECTED OPERATION PROTECTION
// --------------------------------------------------

function unexpected(
  message: string
): never {
  unexpectedOperations.push(message);

  throw new Error(message);
}

// --------------------------------------------------
// MOCK DATABASE
// --------------------------------------------------

async function mockSql(
  strings: TemplateStringsArray,
  ...values: unknown[]
): Promise<unknown[]> {
  const query = strings
    .join("?")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  sqlCalls.push(query);

  // Payment confirmation transaction protection.

  if (
    query === "set local lock_timeout = '5s'" ||
    query === "set local statement_timeout = '15s'"
  ) {
    assert.equal(values.length, 0);
    return [];
  }

  // Preserve the expected table locking order.

  if (
    query ===
    "lock table public.reports, public.report_requests, public.leads, public.orders, public.service_requests in row exclusive mode"
  ) {
    assert.equal(values.length, 0);
    return [];
  }

  // Direct orders have no associated ATS report.

  if (
    query ===
    "select r.id from public.reports r inner join public.orders o on o.report_id = r.id where o.id = ?::uuid for update of r"
  ) {
    assert.deepEqual(values, [INTERNAL_ID]);
    return [];
  }

  // Direct orders have no report request.

  if (
    query ===
    "select rr.id from public.report_requests rr inner join public.orders o on o.report_request_id = rr.id where o.id = ?::uuid for update of rr"
  ) {
    assert.deepEqual(values, [INTERNAL_ID]);
    return [];
  }

  // Report conversion checks the confirmed order.

  if (
    query ===
    "select id, source, report_id, report_request_id from public.orders where id = ?::uuid for update"
  ) {
    assert.deepEqual(values, [INTERNAL_ID]);

    if (!order || order.id !== values[0]) {
      return [];
    }

    assert.equal(order.source, "direct");
    assert.ok(order.paid_at instanceof Date);
    assert.equal(order.provider_ref, PAYMENT_ID);

    return [
      {
        id: order.id,
        source: order.source,
        report_id: null,
        report_request_id: null,
      },
    ];
  }

  // Rate-limit advisory lock.

  if (
    query.startsWith(
      "select pg_advisory_xact_lock"
    )
  ) {
    assert.ok(
      String(values[0]).startsWith(
        "rate-limit:"
      )
    );

    if (rateStorageFailure) {
      rateStorageFailures += 1;

      throw new Error(
        "Synthetic rate-limit storage failure"
      );
    }

    return [];
  }

  // Rate-limit count.

  if (
    query.startsWith("select count") &&
    query.includes(
      "from public.rate_events"
    )
  ) {
    return [{ n: 0 }];
  }

  // Rate-limit event insertion.

  if (
    query.startsWith(
      "insert into public.rate_events"
    )
  ) {
    return [];
  }

  // Private order lookup.

  if (
    query.startsWith("select") &&
    query.includes("from public.orders") &&
    query.includes("where token = ?")
  ) {
    assert.ok(
      query.includes("provider_ref"),
      "Order lookup must select provider_ref"
    );

    if (values[0] !== order.token) {
      return [];
    }

    if (
      query.includes("@deleted.invalid") &&
      order.email?.toLowerCase().endsWith(
        "@deleted.invalid"
      ) === true
    ) {
      return [];
    }


    if (query.includes("payment_mode = ?")) {
      const index =
        query.slice(
          0,
          query.indexOf("payment_mode = ?")
        ).split("?").length - 1;

      assert.equal(values[index], "test");

      if (!order || order.payment_mode !== values[index]) {
        return [];
      }
    }
    return [{ ...order }];
  }

  // Razorpay verification lookup.

  if (
    query.startsWith("select") &&
    query.includes("from public.orders") &&
    query.includes(
      "provider = 'razorpay'"
    ) &&
    query.includes(
      "provider_order_id = ?"
    )
  ) {
    if (
      order.provider !== "razorpay" ||
      values[0] !==
        order.provider_order_id
    ) {
      return [];
    }

    assert.ok(
      query.includes("provider_ref")
    );


    if (query.includes("payment_mode = ?")) {
      const index =
        query.slice(
          0,
          query.indexOf("payment_mode = ?")
        ).split("?").length - 1;

      assert.equal(values[index], "test");

      if (!order || order.payment_mode !== values[index]) {
        return [];
      }
    }
    return [{ ...order }];
  }

  // Actual markOrderPaid update.

  if (
    query.startsWith(
      "update public.orders"
    ) &&
    query.includes("paid_at = now()") &&
    query.includes("provider_ref = ?")
  ) {
    const [
      providerRef,
      orderId,
    ] = values;

    assert.ok(
      query.includes("payment_option = 'prepaid'")
    );


    assert.ok(query.includes("provider = 'razorpay'"));
    assert.ok(query.includes("payment_mode = ?"));
    assert.ok(query.includes("provider_order_id = ?"));
    assert.ok(query.includes("amount = ?"));
    assert.ok(query.includes("country = 'in'"));
    assert.ok(query.includes("currency = 'inr'"));

    function boundValue(predicate: string): unknown {
      const position = query.indexOf(predicate);

      assert.ok(position >= 0);

      const index =
        query.slice(0, position).split("?").length - 1;

      return values[index];
    }

    assert.equal(boundValue("payment_mode = ?"), "test");

    if (
      !order ||
      order.provider !== "razorpay" ||
      order.payment_mode !== boundValue("payment_mode = ?") ||
      order.provider_order_id !== boundValue("provider_order_id = ?") ||
      order.amount !== boundValue("amount = ?") ||
      order.country !== "IN" ||
      order.currency !== "INR"
    ) {
      return [];
    }

    assert.ok(
      query.includes("provider_ref is null")
    );

    assert.ok(
      query.includes("paid_at is null")
    );

    assert.ok(
      query.includes("status = 'pending'")
    );

    if (
      orderId !== order.id ||
      order.payment_option !== "prepaid" ||
      !["razorpay", "dev"].includes(order.provider) ||
      order.status !== "pending" ||
      order.paid_at !== null ||
      order.provider_ref !== null
    ) {
      return [];
    }

    assert.equal(
      providerRef,
      PAYMENT_ID
    );

    if (
      order.email?.toLowerCase().endsWith(
        "@deleted.invalid"
      ) !== true
    ) {
      order.status = "paid";
    }

    order.provider_ref =
      String(providerRef);

    order.paid_at = new Date();

    paymentUpdates += 1;

    return [{ ...order }];
  }

  // Idempotent payment state lookup.

  if (
    query.startsWith("select") &&
    query.includes("from public.orders") &&
    query.includes("where id = ?") &&
    query.includes("provider_ref")
  ) {
    if (values[0] !== order.id) {
      return [];
    }

    return [{ ...order }];
  }

  // All other operations are forbidden.

  return unexpected(
    "Unexpected SQL operation: " +
      query
  );
}

const mockDatabase = Object.assign(
  mockSql,
  {
    begin: async (
      callback: (
        tx: typeof mockSql
      ) => unknown
    ) => {
      return await callback(mockSql);
    },
  }
);

// --------------------------------------------------
// MOCK EXTERNAL HTTP REQUESTS
// --------------------------------------------------

const mockFetch: typeof fetch = async (
  input,
  init
) => {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  const method = (
    init?.method ??
    (
      input instanceof Request
        ? input.method
        : "GET"
    )
  ).toUpperCase();

  networkCalls.push(
    method + " " + url
  );

  // Retrieve existing remote payments.

  if (
    method === "GET" &&
    url ===
      `${API_BASE}/orders/${ORDER_ID}/payments`
  ) {
    return Response.json({
      entity: "collection",
      count: payments.length,
      items: payments,
    });
  }

  // Retrieve existing remote order.

  if (
    method === "GET" &&
    url ===
      `${API_BASE}/orders/${ORDER_ID}`
  ) {
    return Response.json(remoteOrder);
  }

  // Retrieve the actual payment.

  if (
    method === "GET" &&
    url ===
      `${API_BASE}/payments/${PAYMENT_ID}`
  ) {
    const payment = payments.find(
      (item) =>
        item.id === PAYMENT_ID
    );

    if (!payment) {
      return unexpected(
        "Unexpected payment lookup"
      );
    }

    return Response.json(payment);
  }

  // Never forward real HTTP requests.

  return unexpected(
    "Unexpected external request: " +
      method +
      " " +
      url
  );
};

// --------------------------------------------------
// TEST RESET
// --------------------------------------------------

function resetTest() {
  resetEnvironment();

  order = makeOrder();

  payments = [];

  remoteOrder = makeRemoteOrder();

  sqlCalls = [];

  networkCalls = [];

  unexpectedOperations = [];

  paymentUpdates = 0;

  rateStorageFailure = false;

  rateStorageFailures = 0;

  globals.__sql = mockDatabase;

  globalThis.fetch = mockFetch;
}

// --------------------------------------------------
// REQUEST HELPERS
// --------------------------------------------------

type RequestOptions = {
  origin?: string | null;
  contentType?: string | null;
  contentLength?: string;
  signature?: string;
};

function rawRequest(
  path: string,
  body: BodyInit | null,
  options: RequestOptions = {}
): Request {
  const headers = new Headers();

  const origin =
    options.origin === undefined
      ? SITE
      : options.origin;

  const contentType =
    options.contentType === undefined
      ? "application/json"
      : options.contentType;

  if (origin !== null) {
    headers.set("Origin", origin);
  }

  if (contentType !== null) {
    headers.set(
      "Content-Type",
      contentType
    );
  }

  if (
    options.contentLength !== undefined
  ) {
    headers.set(
      "Content-Length",
      options.contentLength
    );
  }

  if (
    options.signature !== undefined
  ) {
    headers.set(
      "x-razorpay-signature",
      options.signature
    );
  }

  headers.set(
    "x-forwarded-for",
    "192.0.2.10"
  );

  const init: RequestInit & {
    duplex?: "half";
  } = {
    method: "POST",
    headers,
    body,
  };

  if (body instanceof ReadableStream) {
    init.duplex = "half";
  }

  return new Request(
    SITE + path,
    init
  );
}

function retryRequest(
  options: RequestOptions = {}
): Request {
  return rawRequest(
    RETRY_PATH,
    JSON.stringify({
      token: TOKEN,
    }),
    options
  );
}

function reconcileRequest(
  options: RequestOptions = {}
): Request {
  return rawRequest(
    RECONCILE_PATH,
    JSON.stringify({
      token: TOKEN,
    }),
    options
  );
}

function sign(
  raw: string,
  secret: string
): string {
  return createHmac(
    "sha256",
    secret
  )
    .update(raw)
    .digest("hex");
}

function checkoutSignature(): string {
  return sign(
    ORDER_ID + "|" + PAYMENT_ID,
    CHECKOUT_SECRET
  );
}

function verificationBody(
  overrides: Record<
    string,
    unknown
  > = {}
): string {
  return JSON.stringify({
    razorpay_order_id: ORDER_ID,

    razorpay_payment_id: PAYMENT_ID,

    razorpay_signature:
      checkoutSignature(),

    ...overrides,
  });
}

function verifyRequest(
  options: RequestOptions = {},
  overrides: Record<
    string,
    unknown
  > = {}
): Request {
  return rawRequest(
    VERIFY_PATH,
    verificationBody(overrides),
    options
  );
}

function webhookBody(
  event = "payment.captured"
): string {
  return JSON.stringify({
    event,

    payload: {
      payment: {
        entity: {
          id: PAYMENT_ID,
          order_id: ORDER_ID,
        },
      },
    },
  });
}

function webhookRequest(
  raw = webhookBody(),
  options: RequestOptions = {}
): Request {
  return rawRequest(
    WEBHOOK_PATH,
    raw,
    {
      origin: null,

      signature: sign(
        raw,
        WEBHOOK_SECRET
      ),

      ...options,
    }
  );
}

// --------------------------------------------------
// RESPONSE ASSERTIONS
// --------------------------------------------------

async function expectResponse(
  response: Response,
  status: number,
  expectedError?: string
): Promise<Record<string, unknown>> {
  const body =
    (await response.json()) as Record<
      string,
      unknown
    >;

  assert.equal(
    response.status,
    status,
    JSON.stringify(body)
  );

  assert.equal(
    response.headers.get(
      "cache-control"
    ),
    "no-store"
  );

  assert.equal(
    response.headers.get(
      "referrer-policy"
    ),
    "no-referrer"
  );

  assert.equal(
    response.headers.get(
      "x-content-type-options"
    ),
    "nosniff"
  );

  if (expectedError !== undefined) {
    assert.equal(
      body.error,
      expectedError
    );
  }

  for (const key of [
    "keyId",
    "keySecret",
    "orderId",
    "provider",
    "name",
    "email",
    "phoneNumber",
  ]) {
    assert.equal(
      Object.prototype.hasOwnProperty.call(
        body,
        key
      ),
      false,
      "Unexpected checkout field: " +
        key
    );
  }

  return body;
}

function expectNoNetwork() {
  assert.deepEqual(
    networkCalls,
    []
  );
}

function expectNoPaymentUpdate() {
  assert.equal(
    paymentUpdates,
    0
  );
}

function expectNoOrderAccess() {
  assert.equal(
    sqlCalls.some(
      (query) =>
        query.includes("public.orders")
    ),
    false
  );
}

function expectNoOperations() {
  assert.deepEqual(
    sqlCalls,
    []
  );

  expectNoNetwork();

  expectNoPaymentUpdate();
}

function expectPaymentRecorded() {
  assert.equal(
    paymentUpdates,
    1
  );

  assert.equal(
    order.status,
    "paid"
  );

  assert.equal(
    order.provider_ref,
    PAYMENT_ID
  );

  assert.ok(
    order.paid_at instanceof Date
  );
}

function expectOnlyPaymentLookup() {
  assert.deepEqual(
    networkCalls,
    [
      `GET ${API_BASE}/payments/${PAYMENT_ID}`,
    ]
  );
}

function expectOnlyCollectionLookup() {
  assert.deepEqual(
    networkCalls,
    [
      `GET ${API_BASE}/orders/${ORDER_ID}/payments`,
    ]
  );
}

// --------------------------------------------------
// TEST RUNNER
// --------------------------------------------------

let passed = 0;

let failed = 0;

let total = 0;

async function test(
  name: string,
  callback: () => Promise<void>
) {
  total += 1;

  resetTest();

  try {
    await callback();

    assert.deepEqual(
      unexpectedOperations,
      [],
      "Unexpected dependency operation"
    );

    passed += 1;

    console.log(
      "PASS: " + name
    );
  } catch (error: unknown) {
    failed += 1;

    console.error(
      "FAIL: " + name
    );

    console.error(
      error instanceof Error
        ? error.message
        : String(error)
    );

    if (
      unexpectedOperations.length > 0
    ) {
      console.error(
        unexpectedOperations.join("\n")
      );
    }
  }
}

// --------------------------------------------------
// MAIN SECURITY TEST SUITE
// --------------------------------------------------

async function main() {
  // Install all mocks before importing
  // application modules.

  resetTest();

  const {
    POST: retry,
  } = await import(
    "../src/app/api/payments/razorpay/retry/route"
  );

  const {
    POST: reconcile,
  } = await import(
    "../src/app/api/payments/razorpay/reconcile/route"
  );

  const {
    POST: verify,
  } = await import(
    "../src/app/api/payments/razorpay/verify/route"
  );

  const {
    POST: webhook,
  } = await import(
    "../src/app/api/webhooks/razorpay/route"
  );

  const {
    readPaymentRequestBody,
  } = await import(
    "../src/lib/payments/request-body"
  );

  console.log(
    "Additional payment security tests"
  );

  console.log(
    "----------------------------------------"
  );

  // ==================================================
  // A. RETRY API SECURITY
  // ==================================================

  await test(
    "SH01 - Paid order without payment reference rejected",
    async () => {
      enableIndiaPrepaid();

      order.status = "paid";
      order.paid_at = new Date();

      order.provider_ref = null;

      await expectResponse(
        await retry(retryRequest()),
        409,
        "This order requires review. Please contact support before making another payment."
      );

      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH02 - Paid order with invalid payment reference rejected",
    async () => {
      enableIndiaPrepaid();

      order.status = "paid";
      order.paid_at = new Date();

      order.provider_ref =
        "invalid-payment-reference";

      await expectResponse(
        await retry(retryRequest()),
        409,
        "This order requires review. Please contact support before making another payment."
      );

      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH03 - Pending order with existing payment reference rejected",
    async () => {
      enableIndiaPrepaid();

      order.provider_ref =
        PAYMENT_ID;

      await expectResponse(
        await retry(retryRequest()),
        409,
        "This order requires review. Please contact support before making another payment."
      );

      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH04 - Entire payment collection validated before recovery",
    async () => {
      payments = [
        makePayment(),
        {
          ...makePayment(),

          id: SECOND_PAYMENT_ID,

          order_id:
            "order_Unrelated123",
        },
      ];

      await expectResponse(
        await retry(retryRequest()),
        503,
        "Unable to retry payment right now. Please try again later."
      );

      expectOnlyCollectionLookup();
      expectNoPaymentUpdate();

      assert.equal(
        order.status,
        "pending"
      );

      assert.equal(
        order.provider_ref,
        null
      );
    }
  );

  await test(
    "SH05 - Duplicate remote payment IDs rejected",
    async () => {
      payments = [
        makePayment(),
        makePayment(),
      ];

      await expectResponse(
        await retry(retryRequest()),
        503,
        "Unable to retry payment right now. Please try again later."
      );

      expectOnlyCollectionLookup();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH06 - Multiple captured payments require review",
    async () => {
      payments = [
        makePayment(),
        {
          ...makePayment(),
          id: SECOND_PAYMENT_ID,
        },
      ];

      await expectResponse(
        await retry(retryRequest()),
        409,
        "Multiple captured payments require review. Please do not pay again."
      );

      expectOnlyCollectionLookup();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH07 - Invalid retry content length rejected",
    async () => {
      await expectResponse(
        await retry(
          retryRequest({
            contentLength: "-1",
          })
        ),
        400,
        "Invalid request length."
      );

      expectNoOrderAccess();
      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH08 - Retry content length mismatch rejected",
    async () => {
      await expectResponse(
        await retry(
          retryRequest({
            contentLength: "1",
          })
        ),
        400,
        "Invalid request length."
      );

      expectNoOrderAccess();
      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH09 - Oversized retry body rejected",
    async () => {
      await expectResponse(
        await retry(
          rawRequest(
            RETRY_PATH,
            "x".repeat(4097)
          )
        ),
        413,
        "Request is too large."
      );

      expectNoOrderAccess();
      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  // ==================================================
  // B. SANDBOX PROTECTION
  // ==================================================

  async function expectSandboxBlocked() {
    await expectResponse(
      await retry(retryRequest()),
      503,
      "Payment retry is unavailable."
    );

    await expectResponse(
      await reconcile(
        rawRequest(
          "/api/payments/razorpay/reconcile",
          JSON.stringify({
            token: TOKEN,
          })
        )
      ),
      503
    );

    await expectResponse(
      await verify(verifyRequest()),
      503,
      "Payment verification unavailable."
    );

    await expectResponse(
      await webhook(webhookRequest()),
      503,
      "Webhook unavailable."
    );

    expectNoOperations();
  }

  await test(
    "SH10 - Explicitly disabled sandbox blocks payment endpoints",
    async () => {
      enableIndiaPrepaid();

      env.RAZORPAY_SANDBOX_ENABLED =
        "false";

      await expectSandboxBlocked();
    }
  );

  await test(
    "SH11 - Missing sandbox flag blocks payment endpoints",
    async () => {
      enableIndiaPrepaid();

      delete env.RAZORPAY_SANDBOX_ENABLED;

      await expectSandboxBlocked();
    }
  );

  await test(
    "SH12 - Invalid sandbox flag blocks payment endpoints",
    async () => {
      enableIndiaPrepaid();

      env.RAZORPAY_SANDBOX_ENABLED =
        "TRUE";

      await expectSandboxBlocked();
    }
  );

  await test(
    "SH13 - Vercel production blocks sandbox payment endpoints",
    async () => {
      enableIndiaPrepaid();

      env.NODE_ENV = "production";

      env.VERCEL_ENV = "production";

      await expectSandboxBlocked();
    }
  );

  // ==================================================
  // C. VERIFICATION API SECURITY
  // ==================================================

  await test(
    "SH14 - Invalid verification origin rejected",
    async () => {
      await expectResponse(
        await verify(
          verifyRequest({
            origin:
              "https://invalid.example",
          })
        ),
        403,
        "Invalid payment verification request."
      );

      expectNoOperations();
    }
  );

  await test(
    "SH15 - Missing verification origin rejected",
    async () => {
      await expectResponse(
        await verify(
          verifyRequest({
            origin: null,
          })
        ),
        403,
        "Invalid payment verification request."
      );

      expectNoOperations();
    }
  );

  await test(
    "SH16 - Rate-limit storage failure rejects verification",
    async () => {
      rateStorageFailure = true;

      await expectResponse(
        await verify(verifyRequest()),
        429,
        "Too many verification attempts."
      );

      assert.equal(
        rateStorageFailures,
        1
      );

      expectNoOrderAccess();
      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH17 - Invalid verification content type rejected",
    async () => {
      await expectResponse(
        await verify(
          verifyRequest({
            contentType: "text/plain",
          })
        ),
        415,
        "Invalid request format."
      );

      expectNoOrderAccess();
      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH18 - Oversized verification body rejected",
    async () => {
      await expectResponse(
        await verify(
          rawRequest(
            VERIFY_PATH,
            "x".repeat(4097)
          )
        ),
        413,
        "Request is too large."
      );

      expectNoOrderAccess();
      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH19 - Invalid verification UTF-8 rejected",
    async () => {
      await expectResponse(
        await verify(
          rawRequest(
            VERIFY_PATH,
            new Uint8Array([
              0xc3,
              0x28,
            ])
          )
        ),
        400,
        "Invalid request encoding."
      );

      expectNoOrderAccess();
      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH20 - Invalid verification JSON rejected",
    async () => {
      await expectResponse(
        await verify(
          rawRequest(
            VERIFY_PATH,
            "{invalid"
          )
        ),
        400,
        "Invalid request."
      );

      expectNoOrderAccess();
      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH21 - Invalid verification payment identifiers rejected",
    async () => {
      await expectResponse(
        await verify(
          verifyRequest(
            {},
            {
              razorpay_payment_id:
                "../invalid",
            }
          )
        ),
        400,
        "Invalid payment details."
      );

      expectNoOrderAccess();
      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH22 - Incorrect checkout signature rejected",
    async () => {
      await expectResponse(
        await verify(
          verifyRequest(
            {},
            {
              razorpay_signature:
                "0".repeat(64),
            }
          )
        ),
        400,
        "Invalid payment signature."
      );

      expectNoOrderAccess();
      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH23 - Captured payment verified with launch flags disabled",
    async () => {
      payments = [
        makePayment(),
      ];

      assert.equal(
        env.PREPAID_ENABLED,
        "false"
      );

      assert.equal(
        env.PREPAID_IN_ENABLED,
        "false"
      );

      const body =
        await expectResponse(
          await verify(
            verifyRequest()
          ),
          200
        );

      assert.equal(
        body.verified,
        true
      );

      assert.equal(
        body.status,
        "paid"
      );

      expectPaymentRecorded();

      expectOnlyPaymentLookup();
    }
  );

  await test(
    "SH24 - Repeated verification is idempotent",
    async () => {
      payments = [
        makePayment(),
      ];

      const first =
        await expectResponse(
          await verify(
            verifyRequest()
          ),
          200
        );

      assert.equal(
        first.verified,
        true
      );

      expectPaymentRecorded();

      const originalPaidAt =
        order.paid_at!.getTime();

      const second =
        await expectResponse(
          await verify(
            verifyRequest()
          ),
          200
        );

      assert.equal(
        second.verified,
        true
      );

      assert.equal(
        second.status,
        "paid"
      );

      expectPaymentRecorded();

      assert.equal(
        order.paid_at!.getTime(),
        originalPaidAt
      );

      expectOnlyPaymentLookup();
    }
  );

  // ==================================================
  // D. WEBHOOK API SECURITY
  // ==================================================

  await test(
    "SH25 - Missing webhook signature rejected",
    async () => {
      await expectResponse(
        await webhook(
          rawRequest(
            WEBHOOK_PATH,
            webhookBody(),
            {
              origin: null,
            }
          )
        ),
        400,
        "Missing webhook signature."
      );

      expectNoOperations();
    }
  );

  await test(
    "SH26 - Malformed webhook signature rejected",
    async () => {
      await expectResponse(
        await webhook(
          webhookRequest(
            webhookBody(),
            {
              signature: "invalid",
            }
          )
        ),
        400,
        "Invalid webhook signature."
      );

      expectNoOperations();
    }
  );

  await test(
    "SH27 - Incorrect webhook signature rejected",
    async () => {
      await expectResponse(
        await webhook(
          webhookRequest(
            webhookBody(),
            {
              signature:
                "0".repeat(64),
            }
          )
        ),
        400,
        "Invalid webhook signature."
      );

      expectNoOperations();
    }
  );

  await test(
    "SH28 - Invalid webhook content type rejected",
    async () => {
      await expectResponse(
        await webhook(
          webhookRequest(
            webhookBody(),
            {
              contentType:
                "text/plain",
            }
          )
        ),
        415,
        "Invalid request format."
      );

      expectNoOperations();
    }
  );

  await test(
    "SH29 - Oversized webhook payload rejected",
    async () => {
      const raw =
        "x".repeat(
          256 * 1024 + 1
        );

      await expectResponse(
        await webhook(
          webhookRequest(raw)
        ),
        413,
        "Request is too large."
      );

      expectNoOperations();
    }
  );

  await test(
    "SH30 - Invalid webhook UTF-8 rejected",
    async () => {
      const bytes =
        new Uint8Array([
          0xc3,
          0x28,
        ]);

      const signature =
        createHmac(
          "sha256",
          WEBHOOK_SECRET
        )
          .update(bytes)
          .digest("hex");

      await expectResponse(
        await webhook(
          rawRequest(
            WEBHOOK_PATH,
            bytes,
            {
              origin: null,
              signature,
            }
          )
        ),
        400,
        "Invalid request encoding."
      );

      expectNoOperations();
    }
  );

  await test(
    "SH31 - Authenticated invalid JSON rejected",
    async () => {
      await expectResponse(
        await webhook(
          webhookRequest(
            "{invalid"
          )
        ),
        400,
        "Invalid webhook payload."
      );

      expectNoOperations();
    }
  );

  await test(
    "SH32 - Authenticated unrelated event ignored",
    async () => {
      const body =
        await expectResponse(
          await webhook(
            webhookRequest(
              webhookBody(
                "payment.authorized"
              )
            )
          ),
          200
        );

      assert.equal(
        body.received,
        true
      );

      assert.equal(
        body.ignored,
        true
      );

      expectNoOperations();
    }
  );

  await test(
    "SH33 - Valid captured webhook accepted without browser origin",
    async () => {
      payments = [
        makePayment(),
      ];

      const req =
        webhookRequest();

      assert.equal(
        req.headers.get("origin"),
        null
      );

      assert.equal(
        env.PREPAID_ENABLED,
        "false"
      );

      const body =
        await expectResponse(
          await webhook(req),
          200
        );

      assert.equal(
        body.received,
        true
      );

      assert.equal(
        body.status,
        "paid"
      );

      expectPaymentRecorded();

      expectOnlyPaymentLookup();
    }
  );

  await test(
    "SH34 - Duplicate webhook is idempotent",
    async () => {
      payments = [
        makePayment(),
      ];

      const first =
        await expectResponse(
          await webhook(
            webhookRequest()
          ),
          200
        );

      assert.equal(
        first.status,
        "paid"
      );

      expectPaymentRecorded();

      const originalPaidAt =
        order.paid_at!.getTime();

      const second =
        await expectResponse(
          await webhook(
            webhookRequest()
          ),
          200
        );

      assert.equal(
        second.status,
        "paid"
      );

      assert.equal(
        second.received,
        true
      );

      expectPaymentRecorded();

      assert.equal(
        order.paid_at!.getTime(),
        originalPaidAt
      );

      expectOnlyPaymentLookup();
    }
  );

  await test(
    "SH35 - Webhook payment amount mismatch rejected",
    async () => {
      payments = [
        {
          ...makePayment(),
          amount: 100,
        },
      ];

      await expectResponse(
        await webhook(
          webhookRequest()
        ),
        400,
        "Payment verification failed."
      );

      expectOnlyPaymentLookup();

      expectNoPaymentUpdate();

      assert.equal(
        order.status,
        "pending"
      );
    }
  );

  await test(
    "SH36 - Authorized payment awaits capture confirmation",
    async () => {
      payments = [
        {
          ...makePayment(),

          status: "authorized",

          captured: false,
        },
      ];

      await expectResponse(
        await webhook(
          webhookRequest()
        ),
        503,
        "Capture confirmation pending."
      );

      expectOnlyPaymentLookup();

      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH37 - Modified webhook body with original signature rejected",
    async () => {
      const original =
        webhookBody();

      const signature =
        sign(
          original,
          WEBHOOK_SECRET
        );

      const modified =
        original + " ";

      await expectResponse(
        await webhook(
          webhookRequest(
            modified,
            {
              signature,
            }
          )
        ),
        400,
        "Invalid webhook signature."
      );

      expectNoOperations();
    }
  );

  // ==================================================
  // E. SHARED REQUEST UTILITY
  // ==================================================

  await test(
    "SH38 - Empty request body rejected",
    async () => {
      const result =
        await readPaymentRequestBody(
          rawRequest(
            VERIFY_PATH,
            ""
          ),
          4096
        );

      assert.deepEqual(
        result,
        {
          ok: false,
          status: 400,
          error: "Invalid request.",
        }
      );

      expectNoOperations();
    }
  );

  await test(
    "SH39 - Invalid declared content lengths rejected",
    async () => {
      for (const length of [
        "-1",
        "1.5",
        "1e3",
        "invalid",
        "9007199254740992",
      ]) {
        const result =
          await readPaymentRequestBody(
            rawRequest(
              VERIFY_PATH,
              "{}",
              {
                contentLength:
                  length,
              }
            ),
            4096
          );

        assert.deepEqual(
          result,
          {
            ok: false,
            status: 400,
            error:
              "Invalid request length.",
          }
        );
      }

      expectNoOperations();
    }
  );

  await test(
    "SH40 - Oversized streamed body rejected",
    async () => {
      const stream =
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              new Uint8Array(2048)
            );

            controller.enqueue(
              new Uint8Array(2048)
            );

            controller.enqueue(
              new Uint8Array(1)
            );

            controller.close();
          },
        });

      const result =
        await readPaymentRequestBody(
          rawRequest(
            VERIFY_PATH,
            stream
          ),
          4096
        );

      assert.deepEqual(
        result,
        {
          ok: false,
          status: 413,
          error:
            "Request is too large.",
        }
      );

      expectNoOperations();
    }
  );

  await test(
    "SH41 - Multibyte UTF-8 payload preserved",
    async () => {
      const raw = JSON.stringify({
        name: "ഫാത്തിമ",
        currency: "₹",
        message: "مرحباً",
        symbol: "🌍",
      });

      const bytes =
        new TextEncoder().encode(raw);

      assert.ok(
        bytes.byteLength >
          raw.length
      );

      const result =
        await readPaymentRequestBody(
          rawRequest(
            VERIFY_PATH,
            bytes,
            {
              contentLength:
                String(
                  bytes.byteLength
                ),
            }
          ),
          bytes.byteLength
        );

      assert.deepEqual(
        result,
        {
          ok: true,
          raw,
        }
      );

      expectNoOperations();
    }
  );

  await test(
    "SH42 - Original JSON whitespace and BOM preserved",
    async () => {
      const raw =
        ' \n{\n  "event": "payment.captured"\n}\n ';

      for (const payload of [
        raw,
        "\uFEFF" + raw,
      ]) {
        const result =
          await readPaymentRequestBody(
            rawRequest(
              WEBHOOK_PATH,
              payload
            ),
            4096
          );

        assert.deepEqual(
          result,
          {
            ok: true,
            raw: payload,
          }
        );

        if (!result.ok) {
          throw new Error(
            "Request body was rejected"
          );
        }

        assert.equal(
          sign(
            result.raw,
            WEBHOOK_SECRET
          ),
          sign(
            payload,
            WEBHOOK_SECRET
          )
        );
      }

      expectNoOperations();
    }
  );


  // ==================================================
  // RECONCILIATION API SECURITY
  // ==================================================

  const reconciliationUnavailable =
    "Payment confirmation is temporarily unavailable.";

  const manualReview =
    "This order requires manual payment review. Please contact support before paying again.";

  function expectUnchangedOrder(
    before: TestOrder
  ) {
    assert.deepEqual(order, before);
    expectNoPaymentUpdate();
  }

  function expectRecoveryNetwork() {
    assert.deepEqual(
      networkCalls,
      [
        "GET " + API_BASE +
          "/orders/" + ORDER_ID + "/payments",

        "GET " + API_BASE +
          "/payments/" + PAYMENT_ID,
      ]
    );
  }

  async function expectCollectionRejected(
    status: number,
    error: string
  ) {
    const before = { ...order };

    await expectResponse(
      await reconcile(reconcileRequest()),
      status,
      error
    );

    expectOnlyCollectionLookup();
    expectUnchangedOrder(before);
  }

  async function expectLocalOrderRejected(
    error: string
  ) {
    const before = { ...order };

    await expectResponse(
      await reconcile(reconcileRequest()),
      409,
      error
    );

    expectNoNetwork();
    expectUnchangedOrder(before);
  }

  async function expectBodyRejected(
    request: Request,
    status: number,
    error: string
  ) {
    const before = { ...order };

    await expectResponse(
      await reconcile(request),
      status,
      error
    );

    expectNoOrderAccess();
    expectNoNetwork();
    expectUnchangedOrder(before);
  }

  await test(
    "SH43 - Duplicate reconciliation payment IDs rejected",
    async () => {
      payments = [
        makePayment(),
        makePayment(),
      ];

      await expectCollectionRejected(
        503,
        reconciliationUnavailable
      );
    }
  );

  await test(
    "SH44 - Multiple captured reconciliation payments require review",
    async () => {
      payments = [
        makePayment(),
        {
          ...makePayment(),
          id: SECOND_PAYMENT_ID,
        },
      ];

      await expectCollectionRejected(
        409,
        "Multiple captured payments require review. Please do not pay again."
      );
    }
  );

  await test(
    "SH45 - Entire reconciliation collection validated before recovery",
    async () => {
      payments = [
        makePayment(),
        {
          ...makePayment(),
          id: SECOND_PAYMENT_ID,
          order_id: "order_Unrelated123",
        },
      ];

      await expectCollectionRejected(
        503,
        reconciliationUnavailable
      );
    }
  );

  await test(
    "SH46 - Invalid reconciliation payment status type rejected",
    async () => {
      payments = [
        makePayment(),
        {
          ...makePayment(),
          id: SECOND_PAYMENT_ID,
          status: 123 as unknown as string,
        },
      ];

      await expectCollectionRejected(
        503,
        reconciliationUnavailable
      );
    }
  );

  await test(
    "SH47 - Invalid reconciliation captured field rejected",
    async () => {
      payments = [
        makePayment(),
        {
          ...makePayment(),
          id: SECOND_PAYMENT_ID,
          captured:
            "true" as unknown as boolean,
        },
      ];

      await expectCollectionRejected(
        503,
        reconciliationUnavailable
      );
    }
  );

  await test(
    "SH48 - Paid order with invalid remote order ID rejected",
    async () => {
      order.status = "paid";
      order.paid_at = new Date();
      order.provider_ref = PAYMENT_ID;

      order.provider_order_id =
        "invalid-order-reference";

      await expectLocalOrderRejected(
        manualReview
      );
    }
  );

  await test(
    "SH49 - Zero reconciliation order amount rejected",
    async () => {
      order.amount = 0;

      await expectLocalOrderRejected(
        "Invalid order amount."
      );
    }
  );

  await test(
    "SH50 - Negative reconciliation order amount rejected",
    async () => {
      order.amount = -60000;

      await expectLocalOrderRejected(
        "Invalid order amount."
      );
    }
  );

  await test(
    "SH51 - Invalid reconciliation content length rejected",
    async () => {
      await expectBodyRejected(
        reconcileRequest({
          contentLength: "-1",
        }),
        400,
        "Invalid request length."
      );
    }
  );

  await test(
    "SH52 - Reconciliation content length mismatch rejected",
    async () => {
      await expectBodyRejected(
        reconcileRequest({
          contentLength: "1",
        }),
        400,
        "Invalid request length."
      );
    }
  );

  await test(
    "SH53 - Oversized reconciliation request rejected",
    async () => {
      await expectBodyRejected(
        rawRequest(
          RECONCILE_PATH,
          "x".repeat(4097)
        ),
        413,
        "Request is too large."
      );
    }
  );

  await test(
    "SH54 - Invalid reconciliation UTF-8 rejected",
    async () => {
      await expectBodyRejected(
        rawRequest(
          RECONCILE_PATH,
          new Uint8Array([
            0xc3,
            0x28,
          ])
        ),
        400,
        "Invalid request encoding."
      );
    }
  );

  await test(
    "SH55 - Captured payment recovered with launch flags disabled",
    async () => {
      assert.equal(
        env.PREPAID_ENABLED,
        "false"
      );

      assert.equal(
        env.PREPAID_IN_ENABLED,
        "false"
      );

      payments = [
        makePayment(),
      ];

      const result =
        await expectResponse(
          await reconcile(
            reconcileRequest()
          ),
          200
        );

      assert.equal(
        result.verified,
        true
      );

      assert.equal(
        result.status,
        "paid"
      );

      expectPaymentRecorded();
      expectRecoveryNetwork();
    }
  );

  await test(
    "SH56 - Repeated reconciliation is idempotent",
    async () => {
      payments = [
        makePayment(),
      ];

      const first =
        await expectResponse(
          await reconcile(
            reconcileRequest()
          ),
          200
        );

      assert.equal(
        first.verified,
        true
      );

      expectPaymentRecorded();
      expectRecoveryNetwork();

      const confirmedOrder = {
        ...order,
      };

      const previousNetworkCalls = [
        ...networkCalls,
      ];

      const second =
        await expectResponse(
          await reconcile(
            reconcileRequest()
          ),
          200
        );

      assert.equal(
        second.verified,
        true
      );

      assert.equal(
        second.status,
        "paid"
      );

      assert.deepEqual(
        order,
        confirmedOrder
      );

      assert.deepEqual(
        networkCalls,
        previousNetworkCalls
      );

      expectPaymentRecorded();
    }
  );

  await test(
    "SH57 - Paid reconciliation order without payment reference rejected",
    async () => {
      order.status = "paid";
      order.paid_at = new Date();
      order.provider_ref = null;

      await expectLocalOrderRejected(
        manualReview
      );
    }
  );

  await test(
    "SH58 - Pending reconciliation order with existing payment reference rejected",
    async () => {
      order.provider_ref =
        PAYMENT_ID;

      await expectLocalOrderRejected(
        manualReview
      );
    }
  );

  await test(
    "SH59 - Captured payment recovered for order without email",
    async () => {
      order.email = null;

      payments = [
        makePayment(),
      ];

      const result =
        await expectResponse(
          await reconcile(
            reconcileRequest()
          ),
          200
        );

      assert.equal(
        result.verified,
        true
      );

      assert.equal(
        result.status,
        "paid"
      );

      assert.equal(
        order.email,
        null
      );

      expectPaymentRecorded();
      expectRecoveryNetwork();
    }
  );

  await test(
    "SH60 - Privacy-deleted reconciliation order rejected",
    async () => {
      order.email =
        "deleted-synthetic@deleted.invalid";

      payments = [
        makePayment(),
      ];

      const before = {
        ...order,
      };

      await expectResponse(
        await reconcile(
          reconcileRequest()
        ),
        404,
        "Order not found."
      );

      expectNoNetwork();
      expectUnchangedOrder(before);
    }
  );


  await test(
    "SH61 - Live order cannot be retried in sandbox",
    async () => {
      enableIndiaPrepaid();
      order!.payment_mode = "live";

      const response = await retry(retryRequest());

      assert.equal(response.status, 404);
      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "SH62 - Unknown mode cannot be reconciled",
    async () => {
      order!.payment_mode = null;

      const response = await reconcile(reconcileRequest());

      assert.equal(response.status, 404);
      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

}

// --------------------------------------------------
// EXECUTION AND CLEANUP
// --------------------------------------------------

async function run() {
  try {
    await main();
  } finally {
    globalThis.fetch =
      originalFetch;

    if (originalSql === undefined) {
      delete globals.__sql;
    } else {
      globals.__sql =
        originalSql;
    }

    restoreEnvironment();
  }

  console.log(
    "----------------------------------------"
  );

  console.log(
    `RESULT: ${passed}/${total} checks passed`
  );

  console.log(
    `FAILED: ${failed}`
  );

  console.log(
    "Original environment restored."
  );

  console.log(
    "Mock database and HTTP handlers restored."
  );

  console.log(
    "No real payment requests were permitted."
  );

  if (
    failed > 0 ||
    total !== 62
  ) {
    process.exitCode = 1;
  }
}

run().catch(
  (error: unknown) => {
    console.error(
      "Payment security test suite failed:",
      error instanceof Error
        ? error.message
        : String(error)
    );

    process.exitCode = 1;
  }
);