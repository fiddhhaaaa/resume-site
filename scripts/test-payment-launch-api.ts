import assert from "node:assert/strict";
import nock from "nock";

// --------------------------------------------------
// SYNTHETIC TEST CONFIGURATION
// --------------------------------------------------

const SITE = "https://posting-global.test";
const TOKEN = "synthetic_order_token_123456789";
const INTERNAL_ID = "11111111-1111-4111-8111-111111111111";
const REMOTE_ORDER_ID = "order_Synthetic123";
const PAYMENT_ID = "pay_Synthetic456";
const TEST_KEY = "rzp_test_synthetic";

const PRIVATE_ORDER_URL = `${SITE}/order/${TOKEN}`;

const EXPECT_UAE_READY = true;

const env = process.env as Record<string, string | undefined>;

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
  "STRIPE_SANDBOX_ENABLED",
  "STRIPE_SECRET_KEY",
  "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "TURNSTILE_SECRET_KEY",
  "RESEND_API_KEY",
  "PREPAID_ENABLED",
  "PREPAID_IN_ENABLED",
  "PREPAID_AE_ENABLED",
  "PAY_AFTER_ENABLED",
  "PAY_AFTER_IN_PREVIEW_READY",
  "PAY_AFTER_IN_ENABLED",
  "PAY_AFTER_AE_ENABLED",
  "PRIVACY_DELETE_ENABLED",
  "NOCK_OFF",
] as const;

const originalEnvironment = new Map(
  ENV_KEYS.map((key) => [key, env[key]])
);

const globals = globalThis as unknown as {
  __sql?: unknown;
};

const originalSql = globals.__sql;
const originalFetch = globalThis.fetch;

// --------------------------------------------------
// TEST FIXTURES
// --------------------------------------------------

function makeOrder() {
  return {
    id: INTERNAL_ID,
    token: TOKEN,
    name: "Synthetic Customer",
    email: "customer@example.invalid",
    phone_number: "+12025550123",
    country: "IN",
    currency: "INR",
    amount: 60000,
    provider: "razorpay",
    payment_mode: "test" as string | null,
    provider_order_id: REMOTE_ORDER_ID,
    provider_ref: null as string | null,
    payment_option: "prepaid",
    source: "direct",
    status: "pending",
    paid_at: null as Date | null,
  };
}

function makeRemoteOrder() {
  return {
    id: REMOTE_ORDER_ID,
    entity: "order",
    amount: 60000,
    amount_paid: 0,
    amount_due: 60000,
    currency: "INR",
    receipt: INTERNAL_ID,
    status: "created",
  };
}

function makePayment() {
  return {
    id: PAYMENT_ID,
    entity: "payment",
    order_id: REMOTE_ORDER_ID,
    amount: 60000,
    currency: "INR",
    status: "captured",
    captured: true,
    amount_refunded: 0,
  };
}

type TestOrder = ReturnType<typeof makeOrder>;
type TestPayment = ReturnType<typeof makePayment>;

let order: TestOrder | null;
let remoteOrder: ReturnType<typeof makeRemoteOrder>;
let payments: TestPayment[];

let rateCount: number;
let sqlCalls: string[];
let networkCalls: string[];
let unexpectedOperations: string[];
let paymentUpdates: number;
let orderCreations: number;

// --------------------------------------------------
// ENVIRONMENT ISOLATION
// --------------------------------------------------

function resetEnvironment(): void {
  for (const key of ENV_KEYS) {
    delete env[key];
  }

  Object.assign(env, {
    NODE_ENV: "test",
    VERCEL_ENV: "development",

    SITE_URL: SITE,

    DATABASE_URL:
      "postgres://invalid:invalid@127.0.0.1:1/isolated_test",

    PAYMENT_PROVIDER: "razorpay",

    RAZORPAY_SANDBOX_ENABLED: "true",
    RAZORPAY_KEY_ID: TEST_KEY,
    RAZORPAY_KEY_SECRET: "synthetic-test-secret",

    STRIPE_SANDBOX_ENABLED: "false",
    STRIPE_SECRET_KEY: "sk_test_fakea",
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:
      "pk_test_synthetic_launch_api",

    TURNSTILE_SECRET_KEY: "synthetic-turnstile-secret",
    RESEND_API_KEY: "re_synthetic_test_key",

    PREPAID_ENABLED: "false",
    PREPAID_IN_ENABLED: "false",
    PREPAID_AE_ENABLED: "false",

    PAY_AFTER_ENABLED: "false",
    PAY_AFTER_IN_PREVIEW_READY: "false",
    PAY_AFTER_IN_ENABLED: "false",
    PAY_AFTER_AE_ENABLED: "false",

    PRIVACY_DELETE_ENABLED: "false",
  });
}

function enableIndiaPrepaid(): void {
  env.PREPAID_ENABLED = "true";
  env.PREPAID_IN_ENABLED = "true";
}

function enableUaePrepaid(): void {
  env.PREPAID_ENABLED = "true";
  env.PREPAID_AE_ENABLED = "true";
  env.STRIPE_SANDBOX_ENABLED = "true";
}

function restoreEnvironment(): void {
  for (const key of ENV_KEYS) {
    const value = originalEnvironment.get(key);

    if (value === undefined) {
      delete env[key];
    } else {
      env[key] = value;
    }
  }
}

// --------------------------------------------------
// UNEXPECTED OPERATION PROTECTION
// --------------------------------------------------

function unexpected(message: string): never {
  unexpectedOperations.push(message);
  throw new Error(message);
}

function recordUnexpectedNetwork(): void {
  unexpectedOperations.push(
    "Unexpected native HTTP request."
  );
}

// --------------------------------------------------
// MOCK DATABASE
// --------------------------------------------------

function isDeleted(value: TestOrder): boolean {
  return (
    value.email
      ?.toLowerCase()
      .endsWith("@deleted.invalid") ?? false
  );
}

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
    query.startsWith("select pg_advisory_xact_lock")
  ) {
    return [];
  }

  // Rate-limit count.

  if (
    query.startsWith("select count") &&
    query.includes("from public.rate_events")
  ) {
    return [{ n: rateCount }];
  }

  // Record rate-limit event.

  if (
    query.startsWith("insert into public.rate_events")
  ) {
    return [];
  }

  // Private order lookup.

  if (
    query.startsWith("select") &&
    query.includes("from public.orders") &&
    query.includes("where token = ?")
  ) {
    if (!order || values[0] !== order.token) {
      return [];
    }

    if (
      query.includes("@deleted.invalid") &&
      isDeleted(order)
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

  // Razorpay payment verification lookup.

  if (
    query.startsWith("select") &&
    query.includes("from public.orders") &&
    query.includes("provider = 'razorpay'") &&
    query.includes("provider_order_id = ?")
  ) {
    if (
      !order ||
      order.provider !== "razorpay" ||
      values[0] !== order.provider_order_id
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

  // Actual markOrderPaid update.

  if (
    query.startsWith("update public.orders") &&
    query.includes("paid_at = now()") &&
    query.includes("provider_ref = ?")
  ) {
    const [providerRef, orderId] = values;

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
      !order ||
      order.id !== orderId ||
      order.payment_option !== "prepaid" ||
      !["razorpay", "dev"].includes(order.provider) ||
      order.status !== "pending" ||
      order.paid_at !== null ||
      order.provider_ref !== null
    ) {
      return [];
    }

    assert.equal(providerRef, PAYMENT_ID);

    if (!isDeleted(order)) {
      order.status = "paid";
    }

    order.paid_at = new Date();
    order.provider_ref = String(providerRef);

    paymentUpdates += 1;

    return [{ ...order }];
  }

  // Payment confirmation state lookup.

  if (
    query.startsWith("select") &&
    query.includes("from public.orders") &&
    query.includes("where id = ?") &&
    query.includes("provider_ref")
  ) {
    if (!order || order.id !== values[0]) {
      return [];
    }

    return [{ ...order }];
  }

  // New order creation is forbidden in this suite.

  if (
    query.startsWith("insert into public.orders")
  ) {
    orderCreations += 1;

    return unexpected(
      "Unexpected local order creation."
    );
  }

  return unexpected(
    "Unexpected SQL operation: " + query
  );
}

const mockDatabase = Object.assign(mockSql, {
  begin: async (
    callback: (tx: typeof mockSql) => unknown
  ) => {
    return await callback(mockSql);
  },
});

// --------------------------------------------------
// MOCK EXTERNAL HTTP REQUESTS
// --------------------------------------------------

const mockFetch: typeof fetch = async (input, init) => {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  const method = (
    init?.method ??
    (input instanceof Request
      ? input.method
      : "GET")
  ).toUpperCase();

  networkCalls.push(method + " " + url);

  const base = "https://api.razorpay.com/v1";

  if (
    method === "GET" &&
    url === `${base}/orders/${REMOTE_ORDER_ID}/payments`
  ) {
    return Response.json({
      entity: "collection",
      count: payments.length,
      items: payments,
    });
  }

  if (
    method === "GET" &&
    url === `${base}/orders/${REMOTE_ORDER_ID}`
  ) {
    return Response.json(remoteOrder);
  }

  if (
    method === "GET" &&
    url === `${base}/payments/${PAYMENT_ID}`
  ) {
    const payment = payments.find(
      (item) => item.id === PAYMENT_ID
    );

    if (!payment) {
      return unexpected(
        "Unexpected payment lookup."
      );
    }

    return Response.json(payment);
  }

  // Block all other fetch operations.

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

function resetTest(): void {
  resetEnvironment();

  order = makeOrder();
  remoteOrder = makeRemoteOrder();
  payments = [];

  rateCount = 0;
  sqlCalls = [];
  networkCalls = [];
  unexpectedOperations = [];
  paymentUpdates = 0;
  orderCreations = 0;

  globals.__sql = mockDatabase;
  globalThis.fetch = mockFetch;
}

// --------------------------------------------------
// HTTP REQUEST HELPERS
// --------------------------------------------------

function request(
  path: string,
  body: Record<string, unknown>,
  origin = SITE
): Request {
  return new Request(SITE + path, {
    method: "POST",

    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      "x-forwarded-for": "192.0.2.10",
    },

    body: JSON.stringify(body),
  });
}

function checkoutRequest(
  country = "IN",
  origin = SITE
): Request {
  return request(
    "/api/checkout",
    {
      country,
      paymentOption: "prepaid",
      name: "Synthetic Customer",
      phoneNumber: "+12025550123",
      email: null,
      agreed: true,
      turnstileToken: "synthetic-token",
    },
    origin
  );
}

function retryRequest(origin = SITE): Request {
  return request(
    "/api/payments/razorpay/retry",
    { token: TOKEN },
    origin
  );
}

function reconcileRequest(origin = SITE): Request {
  return request(
    "/api/payments/razorpay/reconcile",
    { token: TOKEN },
    origin
  );
}

// --------------------------------------------------
// RESPONSE ASSERTIONS
// --------------------------------------------------

type ResponseOptions = {
  allowCredentials?: boolean;
  allowPrivateOrderUrl?: boolean;
};

async function expectResponse(
  response: Response,
  status: number,
  options: ResponseOptions = {}
): Promise<Record<string, unknown>> {
  const body = (await response.json()) as Record<
    string,
    unknown
  >;

  const {
    allowCredentials = false,
    allowPrivateOrderUrl = false,
  } = options;

  assert.equal(
    response.status,
    status,
    JSON.stringify(body)
  );

  assert.equal(
    response.headers.get("cache-control"),
    "no-store"
  );

  assert.equal(
    response.headers.get("referrer-policy"),
    "no-referrer"
  );

  assert.equal(
    response.headers.get("x-content-type-options"),
    "nosniff"
  );

  assert.equal(
    response.headers.get("location"),
    null
  );

  // These fields must never appear in this suite,
  // including successful Razorpay retry responses.

  for (const key of [
    "keySecret",
    "checkoutUrl",
    "sessionId",
    "paymentIntentId",
    "clientSecret",
    "publishableKey",
    "token",
  ]) {
    assert.equal(
      Object.prototype.hasOwnProperty.call(
        body,
        key
      ),
      false,
      "Unexpected sensitive field: " + key
    );
  }

  // Payment credentials are permitted only for
  // the explicitly authorized Razorpay retry test.

  if (allowCredentials) {
    assert.equal(response.status, 200);
    assert.equal(body.provider, "razorpay");
    assert.equal(body.status, "retry");
    assert.equal(body.keyId, TEST_KEY);
    assert.equal(body.orderId, REMOTE_ORDER_ID);
  } else {
    for (const key of [
      "keyId",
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
        "Unexpected checkout field: " + key
      );
    }
  }

  // A private order page URL is not a payment
  // provider checkout URL.
  //
  // Permit it only when explicitly authorized
  // by the individual test.

  const hasUrl =
    Object.prototype.hasOwnProperty.call(
      body,
      "url"
    );

  if (hasUrl) {
    assert.equal(
      allowPrivateOrderUrl || allowCredentials,
      true,
      "Unexpected private order URL."
    );

    assert.ok(
      response.status === 200 ||
        response.status === 202,
      "Private order URL returned with invalid status."
    );

    assert.equal(
      body.url,
      PRIVATE_ORDER_URL,
      "Unexpected or unsafe private order URL."
    );
  }

  // Successful checkout retry must return
  // the expected private order page URL.

  if (allowCredentials) {
    assert.equal(
      body.url,
      PRIVATE_ORDER_URL
    );
  }

  // Check that configuration secrets are never
  // exposed in any response.

  const serialized = JSON.stringify(body);

  for (const secret of [
    env.RAZORPAY_KEY_SECRET,
    env.STRIPE_SECRET_KEY,
    env.STRIPE_WEBHOOK_SECRET,
    env.TURNSTILE_SECRET_KEY,
    env.RESEND_API_KEY,
  ]) {
    if (secret) {
      assert.equal(
        serialized.includes(secret),
        false,
        "Sensitive configuration exposed."
      );
    }
  }

  return body;
}

function expectNoNetwork(): void {
  assert.equal(networkCalls.length, 0);
}

function expectNoPaymentUpdate(): void {
  assert.equal(paymentUpdates, 0);
}

function expectNoOrderAccess(): void {
  assert.equal(
    sqlCalls.some((query) =>
      query.includes("public.orders")
    ),
    false,
    "Unexpected order database access."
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
): Promise<void> {
  total += 1;

  resetTest();

  try {
    await callback();

    assert.deepEqual(
      unexpectedOperations,
      [],
      "Unexpected dependency operation"
    );

    assert.equal(
      orderCreations,
      0,
      "A new local order was created"
    );

    passed += 1;

    console.log("PASS: " + name);
  } catch (error: unknown) {
    failed += 1;

    console.error("FAIL: " + name);

    console.error(
      error instanceof Error
        ? error.message
        : String(error)
    );

    if (unexpectedOperations.length > 0) {
      console.error(
        unexpectedOperations.join("\n")
      );
    }
  }
}

// --------------------------------------------------
// MAIN API TEST SUITE
// --------------------------------------------------

async function main(): Promise<void> {
  resetTest();

  // Block native HTTP/HTTPS operations before
  // importing payment provider modules.

  nock.disableNetConnect();

  nock.emitter.on(
    "no match",
    recordUnexpectedNetwork
  );

  const { POST: checkout } = await import(
    "../src/app/api/checkout/route"
  );

  const { POST: retry } = await import(
    "../src/app/api/payments/razorpay/retry/route"
  );

  const { POST: reconcile } = await import(
    "../src/app/api/payments/razorpay/reconcile/route"
  );

  console.log(
    "Payment launch API protection tests"
  );

  console.log(
    "Expected UAE implementation readiness:",
    EXPECT_UAE_READY
  );

  console.log(
    "----------------------------------------"
  );

  // ------------------------------------------------
  // EXISTING LAUNCH PROTECTION TESTS
  // ------------------------------------------------

  await test(
    "LP17 - Disabled checkout rejects before database access",
    async () => {
      await expectResponse(
        await checkout(checkoutRequest()),
        503
      );

      assert.equal(sqlCalls.length, 0);

      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "LP18 - Disabled prepaid retry returns no credentials",
    async () => {
      await expectResponse(
        await retry(retryRequest()),
        503
      );

      assert.equal(networkCalls.length, 2);

      expectNoPaymentUpdate();
    }
  );

  await test(
    "LP19 - Unsupported payment option cannot retry",
    async () => {
      enableIndiaPrepaid();

      order!.payment_option = "unsupported";

      await expectResponse(
        await retry(retryRequest()),
        409
      );

      expectNoPaymentUpdate();
    }
  );


  await test(
    "LP43 - Disabled pay-after checkout cannot retry",
    async () => {
      enableIndiaPrepaid();

      order!.payment_option = "pay_after";

      assert.equal(
        env.PAY_AFTER_ENABLED,
        "false"
      );

      assert.equal(
        env.PAY_AFTER_IN_ENABLED,
        "false"
      );

      const body = await expectResponse(
        await retry(retryRequest()),
        503
      );

      assert.equal(
        body.error,
        "New payment attempts are currently unavailable. You can still check your existing payment status."
      );

      assert.equal(
        order!.status,
        "pending"
      );

      assert.equal(
        order!.provider_ref,
        null
      );

      assert.equal(
        order!.paid_at,
        null
      );

      assert.equal(networkCalls.length, 2);

      assert.ok(
        networkCalls.every((call) =>
          call.startsWith("GET ")
        )
      );

      expectNoPaymentUpdate();
    }
  );

  await test(
    "LP20 - Captured payment recovered with launch flags disabled",
    async () => {
      payments = [makePayment()];

      const body = await expectResponse(
        await retry(retryRequest()),
        200,
        {
          allowPrivateOrderUrl: true,
        }
      );

      assert.equal(body.status, "paid");

      assert.equal(
        body.url,
        PRIVATE_ORDER_URL
      );

      assert.equal(paymentUpdates, 1);
      assert.equal(order!.status, "paid");
      assert.equal(order!.provider_ref, PAYMENT_ID);
      assert.ok(order!.paid_at);

      const confirmed = await expectResponse(
        await reconcile(reconcileRequest()),
        200,
        {
          allowPrivateOrderUrl: true,
        }
      );

      assert.equal(confirmed.verified, true);
      assert.equal(paymentUpdates, 1);
    }
  );

  await test(
    "LP29 - India checkout blocked by country flag",
    async () => {
      env.PREPAID_ENABLED = "true";

      await expectResponse(
        await checkout(checkoutRequest("IN")),
        503
      );

      expectNoNetwork();
      expectNoPaymentUpdate();
      expectNoOrderAccess();
    }
  );

  await test(
    "LP30 - UAE checkout cannot bypass disabled Stripe sandbox",
    async () => {
      env.PREPAID_ENABLED = "true";
      env.PREPAID_AE_ENABLED = "true";
      env.STRIPE_SANDBOX_ENABLED = "false";

      await expectResponse(
        await checkout(checkoutRequest("AE")),
        503
      );

      expectNoNetwork();
      expectNoPaymentUpdate();
      expectNoOrderAccess();
    }
  );

  await test(
    "LP31 - Invalid checkout origin rejected",
    async () => {
      enableIndiaPrepaid();

      await expectResponse(
        await checkout(
          checkoutRequest(
            "IN",
            "https://invalid.example"
          )
        ),
        403
      );

      assert.equal(sqlCalls.length, 0);

      expectNoNetwork();
    }
  );

  await test(
    "LP32 - Invalid retry origin rejected",
    async () => {
      await expectResponse(
        await retry(
          retryRequest(
            "https://invalid.example"
          )
        ),
        403
      );

      assert.equal(sqlCalls.length, 0);

      expectNoNetwork();
    }
  );

  await test(
    "LP33 - Invalid reconciliation origin rejected",
    async () => {
      await expectResponse(
        await reconcile(
          reconcileRequest(
            "https://invalid.example"
          )
        ),
        403
      );

      assert.equal(sqlCalls.length, 0);

      expectNoNetwork();
    }
  );

  await test(
    "LP34 - Privacy-deleted order retry rejected",
    async () => {
      order!.email = "synthetic@deleted.invalid";

      await expectResponse(
        await retry(retryRequest()),
        404
      );

      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "LP35 - Privacy-deleted order reconciliation rejected",
    async () => {
      order!.email = "synthetic@deleted.invalid";

      await expectResponse(
        await reconcile(reconcileRequest()),
        404
      );

      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "LP36 - Authorized payment prevents another retry",
    async () => {
      enableIndiaPrepaid();

      payments = [
        {
          ...makePayment(),
          status: "authorized",
          captured: false,
        },
      ];

      const body = await expectResponse(
        await retry(retryRequest()),
        202,
        {
          allowPrivateOrderUrl: true,
        }
      );

      assert.equal(body.status, "pending");

      assert.equal(
        body.url,
        PRIVATE_ORDER_URL
      );

      expectNoPaymentUpdate();

      assert.equal(networkCalls.length, 1);
    }
  );

  await test(
    "LP37 - Previously confirmed payment remains accessible",
    async () => {
      order!.status = "paid";
      order!.paid_at = new Date();
      order!.provider_ref = PAYMENT_ID;

      const retryBody = await expectResponse(
        await retry(retryRequest()),
        200,
        {
          allowPrivateOrderUrl: true,
        }
      );

      assert.equal(retryBody.status, "paid");

      assert.equal(
        retryBody.url,
        PRIVATE_ORDER_URL
      );

      const reconcileBody = await expectResponse(
        await reconcile(reconcileRequest()),
        200,
        {
          allowPrivateOrderUrl: true,
        }
      );

      assert.equal(reconcileBody.verified, true);

      expectNoNetwork();
      expectNoPaymentUpdate();
    }
  );

  await test(
    "LP38 - Remote order amount mismatch rejected",
    async () => {
      enableIndiaPrepaid();

      remoteOrder.amount = 100;

      await expectResponse(
        await retry(retryRequest()),
        409
      );

      expectNoPaymentUpdate();
    }
  );

  await test(
    "LP39 - Enabled sandbox retry reuses existing order",
    async () => {
      enableIndiaPrepaid();

      const body = await expectResponse(
        await retry(retryRequest()),
        200,
        {
          allowCredentials: true,
          allowPrivateOrderUrl: true,
        }
      );

      assert.equal(body.status, "retry");
      assert.equal(body.provider, "razorpay");
      assert.equal(body.keyId, TEST_KEY);
      assert.equal(body.orderId, REMOTE_ORDER_ID);
      assert.equal(body.amount, 60000);
      assert.equal(body.currency, "INR");

      assert.equal(
        body.url,
        PRIVATE_ORDER_URL
      );

      assert.equal(body.keySecret, undefined);
      assert.equal(networkCalls.length, 2);

      assert.ok(
        networkCalls.every((call) =>
          call.startsWith("GET ")
        )
      );

      expectNoPaymentUpdate();
    }
  );

  await test(
    "LP40 - Vercel production retry blocked",
    async () => {
      enableIndiaPrepaid();

      env.NODE_ENV = "production";
      env.VERCEL_ENV = "production";

      await expectResponse(
        await retry(retryRequest()),
        503
      );

      assert.equal(sqlCalls.length, 0);

      expectNoNetwork();
    }
  );

  await test(
    "LP41 - Vercel production sandbox reconciliation blocked",
    async () => {
      enableIndiaPrepaid();

      env.NODE_ENV = "production";
      env.VERCEL_ENV = "production";

      await expectResponse(
        await reconcile(reconcileRequest()),
        503
      );

      assert.equal(sqlCalls.length, 0);

      expectNoNetwork();
    }
  );

  await test(
    "LP42 - Rate-limited requests cannot access payment operations",
    async () => {
      enableIndiaPrepaid();

      rateCount = 100;

      await expectResponse(
        await checkout(checkoutRequest()),
        429
      );

      await expectResponse(
        await retry(retryRequest()),
        429
      );

      await expectResponse(
        await reconcile(reconcileRequest()),
        429
      );

      expectNoNetwork();
      expectNoPaymentUpdate();
      expectNoOrderAccess();
    }
  );

  // ------------------------------------------------
  // ADDITIONAL UAE LAUNCH PROTECTION TESTS
  // ------------------------------------------------

  await test(
    "LA01 - Disabled global prepaid flag blocks UAE checkout",
    async () => {
      enableUaePrepaid();

      env.PREPAID_ENABLED = "false";

      await expectResponse(
        await checkout(checkoutRequest("AE")),
        503
      );

      assert.equal(sqlCalls.length, 0);

      expectNoNetwork();
      expectNoPaymentUpdate();
      expectNoOrderAccess();
    }
  );

  await test(
    "LA02 - Disabled UAE country flag blocks checkout",
    async () => {
      enableUaePrepaid();

      env.PREPAID_AE_ENABLED = "false";

      await expectResponse(
        await checkout(checkoutRequest("AE")),
        503
      );

      expectNoNetwork();
      expectNoPaymentUpdate();
      expectNoOrderAccess();
    }
  );

  await test(
    "LA03 - Disabled Stripe sandbox blocks UAE checkout",
    async () => {
      enableUaePrepaid();

      env.STRIPE_SANDBOX_ENABLED = "false";

      await expectResponse(
        await checkout(checkoutRequest("AE")),
        503
      );

      expectNoNetwork();
      expectNoPaymentUpdate();
      expectNoOrderAccess();
    }
  );

  await test(
    "LA04 - Missing Stripe sandbox flag fails closed",
    async () => {
      enableUaePrepaid();

      delete env.STRIPE_SANDBOX_ENABLED;

      await expectResponse(
        await checkout(checkoutRequest("AE")),
        503
      );

      expectNoNetwork();
      expectNoPaymentUpdate();
      expectNoOrderAccess();
    }
  );

  await test(
    "LA05 - Invalid Stripe sandbox flags fail closed",
    async () => {
      enableUaePrepaid();

      for (const value of [
        "",
        "TRUE",
        "True",
        "1",
        "yes",
        "on",
        " true",
        "true ",
      ]) {
        env.STRIPE_SANDBOX_ENABLED = value;

        await expectResponse(
          await checkout(checkoutRequest("AE")),
          503
        );
      }

      expectNoNetwork();
      expectNoPaymentUpdate();
      expectNoOrderAccess();
    }
  );

  await test(
    "LA06 - Vercel production blocks UAE sandbox checkout",
    async () => {
      enableUaePrepaid();

      env.NODE_ENV = "production";
      env.VERCEL_ENV = "production";

      await expectResponse(
        await checkout(checkoutRequest("AE")),
        503
      );

      env.NODE_ENV = "development";

      await expectResponse(
        await checkout(checkoutRequest("AE")),
        503
      );

      expectNoNetwork();
      expectNoPaymentUpdate();
      expectNoOrderAccess();
    }
  );

  await test(
    "LA07 - India-only availability cannot enable UAE checkout",
    async () => {
      enableIndiaPrepaid();

      env.STRIPE_SANDBOX_ENABLED = "true";

      await expectResponse(
        await checkout(checkoutRequest("AE")),
        503
      );

      expectNoNetwork();
      expectNoPaymentUpdate();
      expectNoOrderAccess();
    }
  );

  await test(
    "LA08 - UAE-only availability cannot enable India checkout",
    async () => {
      enableUaePrepaid();

      env.PREPAID_IN_ENABLED = "false";

      await expectResponse(
        await checkout(checkoutRequest("IN")),
        503
      );

      expectNoNetwork();
      expectNoPaymentUpdate();
      expectNoOrderAccess();
    }
  );

  await test(
    "LA09 - Invalid UAE checkout origin rejected",
    async () => {
      enableUaePrepaid();

      await expectResponse(
        await checkout(
          checkoutRequest(
            "AE",
            "https://invalid.example"
          )
        ),
        403
      );

      assert.equal(sqlCalls.length, 0);

      expectNoNetwork();
      expectNoPaymentUpdate();
      expectNoOrderAccess();
    }
  );

  await test(
    "LA10 - UAE checkout rate-limit protection",
    async () => {
      enableUaePrepaid();

      rateCount = 100;

      await expectResponse(
        await checkout(checkoutRequest("AE")),
        429
      );

      assert.ok(
        sqlCalls.some((query) =>
          query.includes("from public.rate_events")
        ),
        "Rate-limit storage was not checked."
      );

      expectNoNetwork();
      expectNoPaymentUpdate();
      expectNoOrderAccess();
    }
  );

  await test(
    "LA11 - Live order cannot be retried in sandbox",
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
    "LA12 - Unknown mode cannot be reconciled",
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

async function run(): Promise<void> {
  try {
    await main();
  } finally {
    nock.emitter.removeListener(
      "no match",
      recordUnexpectedNetwork
    );

    nock.cleanAll();
    nock.enableNetConnect();

    globalThis.fetch = originalFetch;

    if (originalSql === undefined) {
      delete globals.__sql;
    } else {
      globals.__sql = originalSql;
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
    "Native HTTP network protection restored."
  );

  console.log(
    "No real payment requests were permitted."
  );

  if (failed > 0 || total !== 31) {
    process.exitCode = 1;
  }
}

run().catch((error: unknown) => {
  console.error(
    "API test suite failed:",
    error instanceof Error
      ? error.message
      : String(error)
  );

  process.exitCode = 1;
});