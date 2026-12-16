import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import nock from "nock";

// --------------------------------------------------
// SYNTHETIC CONFIGURATION
// --------------------------------------------------

const SITE_URL = "https://posting-global.test";

const ORDER_ID =
  "11111111-1111-4111-8111-111111111111";

const REMOTE_ORDER_ID =
  "order_Synthetic123456";

const CUSTOMER_NAME = "Synthetic Customer";

const CUSTOMER_PHONE = "+12025550123";

const CUSTOMER_EMAIL =
  "customer@example.invalid";

const RAZORPAY_KEY =
  "rzp_test_synthetic_checkout";

const RAZORPAY_SECRET =
  "synthetic_razorpay_secret";

const TURNSTILE_SECRET =
  "synthetic_turnstile_secret";

const TURNSTILE_TOKEN =
  "synthetic_turnstile_token";

const RATE_SALT =
  "synthetic_rate_salt";

const VISITOR_IP =
  "192.0.2.10";

const EXPECTED_AMOUNT = 60000;
const AE_AMOUNT = 2500;
const SESSION = "cs_test_SyntheticCheckout123";
const HOSTED = `https://checkout.stripe.com/c/pay/${SESSION}`;
let expectAE = false;
let stripeCalls = 0;
let eligibleRows: unknown[] = [];
let disableAfterEligibility = false;

const GENERIC_ERROR =
  "Unable to start checkout. Please try again later or contact support.";

const GLOBAL_DISABLED_ERROR =
  "Online checkout is currently unavailable.";

const INDIA_DISABLED_ERROR =
  "Online checkout for India is currently unavailable. Please contact our support team.";

const UAE_DISABLED_ERROR =
  "Online checkout for UAE customers is currently unavailable. Please contact our support team.";

const RATE_LIMIT_ERROR =
  "Too many requests. Please try again later.";

const NAME_ERROR =
  "Please enter a valid full name.";

const PHONE_ERROR =
  "Please enter a valid WhatsApp number with its international country code.";

const EMAIL_ERROR =
  "Please enter a valid email address.";

const TERMS_ERROR =
  "Please accept the terms and applicable refund conditions.";

const TURNSTILE_ERROR =
  "Security verification failed. Please try again.";

const PENDING_LIMIT_ERROR =
  "Too many pending orders for this WhatsApp number. Please contact our support team before creating another order.";

// --------------------------------------------------
// ENVIRONMENT SNAPSHOT
// --------------------------------------------------

const env = process.env as Record<
  string,
  string | undefined
>;

const ENV_KEYS = [
  "NODE_ENV",
  "VERCEL_ENV",
  "SITE_URL",
  "DATABASE_URL",
  "PAYMENT_PROVIDER",
  "RAZORPAY_SANDBOX_ENABLED",
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "STRIPE_SANDBOX_ENABLED",
  "STRIPE_SECRET_KEY",
  "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "TURNSTILE_SECRET_KEY",
  "RESEND_API_KEY",
  "RATE_SALT",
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

const originalEnvironment =
  new Map<string, string | undefined>(
    ENV_KEYS.map((key) => [
      key,
      env[key],
    ])
  );

const globals = globalThis as unknown as {
  __sql?: unknown;
};

const originalSql = globals.__sql;

// --------------------------------------------------
// TYPES
// --------------------------------------------------

type TestCase = {
  id: string;
  description: string;
  run: () => void | Promise<void>;
};

type SqlOperation = {
  kind: string;
  query: string;
  values: unknown[];
};

type LocalOrder = {
  id: string;
  token: string;
  name: string;
  email: string | null;
  phoneNumber: string;
  country: string;
  currency: string;
  amount: number;
  provider: string;
  paymentOption: string;
  status: "pending";
  providerOrderId: string | null;
  providerRef: null;
  paidAt: null;
};

type RequestOptions = {
  origin?: string | null;
  contentType?: string | null;
  contentLength?: string;
};

// --------------------------------------------------
// TEST STATE
// --------------------------------------------------

const tests: TestCase[] = [];

let operations: SqlOperation[] = [];

let unexpectedOperations: string[] = [];

let localOrder: LocalOrder | null = null;

let rateCount: unknown = 0;

let pendingCount: unknown = 0;

let rateFailure = false;

let pendingFailure = false;

let insertFailure = false;

let insertRows: unknown[] = [
  { id: ORDER_ID },
];

let associationRows: unknown[] = [
  { id: ORDER_ID },
];

let turnstileSuccess: unknown = true;

let turnstileFailure = false;

let razorpayStatus = 200;

let razorpayOverrides:
  Record<string, unknown> = {};

let disableAfterPendingCount = false;

let disableAfterAssociation = false;

let turnstileCalls = 0;

let razorpayCalls = 0;

let transactionDepth = 0;

let passed = 0;

let failed = 0;

// --------------------------------------------------
// ENVIRONMENT MANAGEMENT
// --------------------------------------------------

function resetEnvironment() {
  for (const key of ENV_KEYS) {
    delete env[key];
  }

  env.NODE_ENV = "test";

  env.VERCEL_ENV = "development";

  env.SITE_URL = SITE_URL;

  env.PAYMENT_PROVIDER = "razorpay";

  env.RAZORPAY_SANDBOX_ENABLED = "true";

  env.RAZORPAY_KEY_ID = RAZORPAY_KEY;

  env.RAZORPAY_KEY_SECRET =
    RAZORPAY_SECRET;

  env.STRIPE_SANDBOX_ENABLED = "true";

  env.STRIPE_SECRET_KEY =
    "sk_test_fake8";

  env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY =
    "pk_test_synthetic_checkout";

  env.TURNSTILE_SECRET_KEY =
    TURNSTILE_SECRET;

  env.RATE_SALT = RATE_SALT;

  // Enable India only inside this test process.

  env.PREPAID_ENABLED = "true";

  env.PREPAID_IN_ENABLED = "true";

  env.PREPAID_AE_ENABLED = "false";

  env.PAY_AFTER_ENABLED = "false";
  env.PAY_AFTER_IN_PREVIEW_READY = "false";

  env.PAY_AFTER_IN_ENABLED = "false";

  env.PAY_AFTER_AE_ENABLED = "false";

  env.PRIVACY_DELETE_ENABLED = "false";

  // DATABASE_URL and real service credentials
  // are deliberately absent.
}

function restoreEnvironment() {
  for (
    const [key, value]
    of originalEnvironment
  ) {
    if (value === undefined) {
      delete env[key];
    } else {
      env[key] = value;
    }
  }
}

// --------------------------------------------------
// RESET TEST STATE
// --------------------------------------------------

function resetMocks() {
  expectAE = false;
  stripeCalls = 0;
  eligibleRows = [{ id: ORDER_ID }];
  disableAfterEligibility = false;
  operations = [];

  unexpectedOperations = [];

  localOrder = null;

  rateCount = 0;

  pendingCount = 0;

  rateFailure = false;

  pendingFailure = false;

  insertFailure = false;

  insertRows = [
    { id: ORDER_ID },
  ];

  associationRows = [
    { id: ORDER_ID },
  ];

  turnstileSuccess = true;

  turnstileFailure = false;

  razorpayStatus = 200;

  razorpayOverrides = {};

  disableAfterPendingCount = false;

  disableAfterAssociation = false;

  turnstileCalls = 0;

  razorpayCalls = 0;

  transactionDepth = 0;

  nock.cleanAll();
}

// --------------------------------------------------
// STRICT MOCK ASSERTIONS
//
// Record assertion failures separately because
// application error handlers may catch them.
// --------------------------------------------------

function unexpected(message: string): never {
  unexpectedOperations.push(message);

  throw new Error(message);
}

function mockAssert(
  callback: () => void
) {
  try {
    callback();
  } catch (error) {
    unexpected(
      error instanceof Error
        ? error.message
        : "Mock assertion failed."
    );
  }
}

function recordOperation(
  kind: string,
  query: string,
  values: unknown[]
) {
  operations.push({
    kind,
    query,
    values,
  });
}

function operationKinds(): string[] {
  return operations.map(
    (operation) => operation.kind
  );
}

// --------------------------------------------------
// EXPECTED RATE LIMIT VISITOR KEY
// --------------------------------------------------

function expectedVisitorKey(): string {
  return createHash("sha256")
    .update(`${RATE_SALT}|${VISITOR_IP}`)
    .digest("hex")
    .slice(0, 32);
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

  // ------------------------------------------------
  // RATE LIMIT ADVISORY LOCK
  // ------------------------------------------------

  if (
    query.includes(
      "pg_advisory_xact_lock"
    ) &&
    query.includes(
      "hashtextextended"
    )
  ) {
    recordOperation(
      "rate-lock",
      query,
      values
    );

    mockAssert(() => {
      assert.equal(transactionDepth, 1);

      assert.deepEqual(
        values,
        [
          `rate-limit:checkout:${expectedVisitorKey()}`,
        ]
      );
    });

    if (rateFailure) {
      throw new Error(
        "Synthetic database rate-limit failure."
      );
    }

    return [];
  }

  // ------------------------------------------------
  // RATE LIMIT COUNT
  // ------------------------------------------------

  if (
    query.includes(
      "from public.rate_events"
    ) &&
    query.includes("count(*)")
  ) {
    recordOperation(
      "rate-count",
      query,
      values
    );

    mockAssert(() => {
      assert.equal(transactionDepth, 1);

      assert.deepEqual(
        values,
        [
          "checkout",
          expectedVisitorKey(),
          3600,
        ]
      );

      assert.ok(
        query.includes("interval '1 second'")
      );
    });

    return [
      { n: rateCount },
    ];
  }

  // ------------------------------------------------
  // RATE EVENT INSERT
  // ------------------------------------------------

  if (
    query.startsWith(
      "insert into public.rate_events"
    )
  ) {
    recordOperation(
      "rate-insert",
      query,
      values
    );

    mockAssert(() => {
      assert.equal(transactionDepth, 1);

      assert.deepEqual(
        values,
        [
          "checkout",
          expectedVisitorKey(),
        ]
      );
    });

    return [];
  }

  // ------------------------------------------------
  // CHECKOUT PHONE ADVISORY LOCK
  // ------------------------------------------------

  if (
    query.includes(
      "pg_advisory_xact_lock"
    ) &&
    query.includes("hashtext(")
  ) {
    recordOperation(
      "phone-lock",
      query,
      values
    );

    mockAssert(() => {
      assert.equal(transactionDepth, 1);

      assert.equal(values.length, 1);

      assert.match(
        String(values[0]),
        /^checkout-phone:\+[1-9][0-9]{7,14}$/
      );
    });

    return [];
  }

  // ------------------------------------------------
  // PENDING ORDER COUNT
  // ------------------------------------------------

  if (
    query.includes("count(*)") &&
    query.includes("from public.orders")
  ) {
    recordOperation(
      "pending-count",
      query,
      values
    );

    mockAssert(() => {
      assert.equal(transactionDepth, 1);

      assert.equal(values.length, 1);

      assert.ok(
        query.includes("phone_number = ?")
      );

      assert.ok(
        query.includes("status = 'pending'")
      );

      assert.ok(
        query.includes("paid_at is null")
      );

      assert.ok(
        query.includes("interval '1 hour'")
      );

      const lock = operations.find(
        (item) =>
          item.kind === "phone-lock"
      );

      assert.equal(
        lock?.values[0],
        `checkout-phone:${values[0]}`
      );
    });

    if (pendingFailure) {
      throw new Error(
        "Synthetic pending-order query failure."
      );
    }

    if (disableAfterPendingCount) {
      env.PREPAID_IN_ENABLED = "false";
    }

    return [
      { total: pendingCount },
    ];
  }

  // ------------------------------------------------
  // LOCAL ORDER INSERT
  // ------------------------------------------------

  if (
    query.startsWith(
      "insert into public.orders"
    )
  ) {
    recordOperation(
      "order-insert",
      query,
      values
    );

    mockAssert(() => {
      assert.equal(transactionDepth, 1);

      assert.equal(values.length, 9);

      assert.equal(localOrder, null);

      assert.ok(
        query.includes("'pending'")
      );

      assert.ok(
        query.includes("'direct'")
      );

      assert.ok(
        query.includes("terms_accepted_at")
      );

      assert.ok(
        query.includes("now()")
      );

      assert.ok(
        query.includes("returning id")
      );

      assert.match(
        String(values[0]),
        /^[A-Za-z0-9_-]{20,64}$/
      );

      assert.equal(values[4], expectAE ? "AE" : "IN");

      assert.equal(values[5], expectAE ? "AED" : "INR");

      assert.equal(
        values[6],
        expectAE ? AE_AMOUNT : EXPECTED_AMOUNT
      );

      assert.equal(values[7], expectAE ? "stripe" : "razorpay");

      assert.equal(values[8], "prepaid");
    });

    if (insertFailure) {
      throw new Error(
        "Synthetic database insert failure."
      );
    }

    if (
      insertRows.length === 1 &&
      insertRows[0] &&
      typeof insertRows[0] === "object" &&
      "id" in insertRows[0] &&
      insertRows[0].id === ORDER_ID
    ) {
      localOrder = {
        id: ORDER_ID,
        token: String(values[0]),
        name: String(values[1]),
        email: values[2] as string | null,
        phoneNumber: String(values[3]),
        country: String(values[4]),
        currency: String(values[5]),
        amount: Number(values[6]),
        provider: String(values[7]),
        paymentOption: String(values[8]),
        status: "pending",
        providerOrderId: null,
        providerRef: null,
        paidAt: null,
      };
    }

    return insertRows;
  }

  // ------------------------------------------------
  // STRIPE ELIGIBILITY AND ASSOCIATION
  // ------------------------------------------------
  if (query.includes("provider = 'stripe'") && query.includes("public.orders")) {
    const select = query.startsWith("select id");
    recordOperation(select ? "stripe-eligible" : "stripe-association", query, values);
    mockAssert(() => {
      assert.equal(expectAE, true);
      assert.equal(transactionDepth, 0);
      assert.ok(localOrder);
      assert.equal(stripeCalls, select ? 0 : 1);
      assert.deepEqual(values, [...(select ? [] : [SESSION]), ORDER_ID, localOrder.token, AE_AMOUNT, localOrder.email]);
      for (const predicate of ["id = ?::uuid", "token = ?", "country = 'ae'", "currency = 'aed'", "amount = ?", "payment_option = 'prepaid'", "status = 'pending'", "paid_at is null", "provider_ref is null", "provider_order_id is null", "email is not distinct from ?::text", "not like '%@deleted.invalid'", select ? "limit 1" : "returning id"]) {
        assert.ok(query.includes(predicate), `Missing Stripe predicate: ${predicate}`);
      }
      assert.equal(localOrder.providerOrderId, null);
      if (!select) assert.ok(query.startsWith("update public.orders set provider_order_id = ?"));
    });
    if (select) {
      if (disableAfterEligibility) env.PREPAID_AE_ENABLED = "false";
      return eligibleRows;
    }
    if (associationRows.length === 1 && localOrder) localOrder.providerOrderId = SESSION;
    if (disableAfterAssociation) env.PREPAID_AE_ENABLED = "false";
    return associationRows;
  }

  // RAZORPAY ORDER ASSOCIATION
  // ------------------------------------------------

  if (
    query.startsWith(
      "update public.orders"
    ) &&
    query.includes(
      "provider_order_id = ?"
    )
  ) {
    recordOperation(
      "provider-association",
      query,
      values
    );

    mockAssert(() => {
      assert.equal(transactionDepth, 0);

      assert.ok(localOrder);

      assert.equal(razorpayCalls, 1);

      assert.deepEqual(
        values,
        [
          REMOTE_ORDER_ID,
          ORDER_ID,
          localOrder.token,
          EXPECTED_AMOUNT,
          "INR",
        ]
      );

      const predicates = [
        "id = ?::uuid",
        "token = ?",
        "provider = 'razorpay'",
        "country = 'in'",
        "payment_option = 'prepaid'",
        "status = 'pending'",
        "paid_at is null",
        "provider_ref is null",
        "provider_order_id is null",
        "amount = ?",
        "currency = ?",
        "not like '%@deleted.invalid'",
        "returning id",
      ];

      for (const predicate of predicates) {
        assert.ok(
          query.includes(predicate),
          `Missing association predicate: ${predicate}`
        );
      }

      assert.equal(
        localOrder.providerOrderId,
        null
      );
    });

    if (
      associationRows.length === 1 &&
      localOrder
    ) {
      localOrder.providerOrderId =
        REMOTE_ORDER_ID;
    }

    if (disableAfterAssociation) {
      env.PREPAID_IN_ENABLED = "false";
    }

    return associationRows;
  }

  return unexpected(
    `Unexpected SQL operation: ${query}`
  );
}

// --------------------------------------------------
// MOCK TRANSACTION HANDLING
// --------------------------------------------------

const sqlMock = Object.assign(
  mockSql,
  {
    async begin<T>(
      callback: (
        transaction: typeof mockSql
      ) => Promise<T>
    ): Promise<T> {
      mockAssert(() => {
        assert.equal(transactionDepth, 0);
      });

      transactionDepth++;

      const previousOrder =
        localOrder
          ? { ...localOrder }
          : null;

      try {
        return await callback(mockSql);
      } catch (error) {
        // Simulate rollback of local order state.

        localOrder = previousOrder;

        throw error;
      } finally {
        transactionDepth--;
      }
    },
  }
);

// --------------------------------------------------
// MOCK HTTP REQUESTS
// --------------------------------------------------

const mockFetch: typeof fetch =
  async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    const method =
      init?.method ?? "GET";

    // ----------------------------------------------
    // CLOUDFLARE TURNSTILE
    // ----------------------------------------------

    if (
      url ===
      "https://challenges.cloudflare.com/turnstile/v0/siteverify"
    ) {
      turnstileCalls++;

      mockAssert(() => {
        assert.equal(method, "POST");

        assert.ok(
          init?.body instanceof URLSearchParams
        );

        assert.equal(
          init.body.get("secret"),
          TURNSTILE_SECRET
        );

        assert.equal(
          init.body.get("response"),
          TURNSTILE_TOKEN
        );

        assert.equal(localOrder, null);
      });

      if (turnstileFailure) {
        throw new Error(
          "Synthetic Turnstile connection failure."
        );
      }

      return Response.json({
        success: turnstileSuccess,
      });
    }

    // ----------------------------------------------
    // RAZORPAY ORDER CREATION
    // ----------------------------------------------

    if (
      url ===
      "https://api.razorpay.com/v1/orders"
    ) {
      razorpayCalls++;

      mockAssert(() => {
        assert.equal(method, "POST");

        assert.equal(transactionDepth, 0);

        assert.ok(localOrder);

        assert.equal(
          localOrder.status,
          "pending"
        );

        assert.equal(
          localOrder.paidAt,
          null
        );

        const headers = new Headers(
          init?.headers
        );

        const expectedAuthorization =
          "Basic " +
          Buffer.from(
            `${RAZORPAY_KEY}:${RAZORPAY_SECRET}`
          ).toString("base64");

        assert.equal(
          headers.get("authorization"),
          expectedAuthorization
        );

        assert.equal(
          headers.get("content-type"),
          "application/json"
        );

        assert.equal(
          init?.cache,
          "no-store"
        );

        assert.equal(
          typeof init?.body,
          "string"
        );

        assert.deepEqual(
          JSON.parse(
            init?.body as string
          ),
          {
            amount: EXPECTED_AMOUNT,
            currency: "INR",
            receipt: ORDER_ID,
          }
        );
      });

      if (razorpayStatus !== 200) {
        return Response.json(
          {
            error: {
              description:
                "Synthetic provider failure.",
            },
          },
          {
            status: razorpayStatus,
          }
        );
      }

      return Response.json({
        id: REMOTE_ORDER_ID,
        entity: "order",
        amount: EXPECTED_AMOUNT,
        currency: "INR",
        receipt: ORDER_ID,
        status: "created",
        ...razorpayOverrides,
      });
    }

    return unexpected(
      `Unexpected HTTP request: ${method} ${url}`
    );
  };

// --------------------------------------------------
// REQUEST BUILDERS
// --------------------------------------------------

function makeBody(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    name: CUSTOMER_NAME,
    phoneNumber: CUSTOMER_PHONE,
    email: CUSTOMER_EMAIL,
    country: "IN",
    paymentOption: "prepaid",
    agreed: true,
    turnstileToken: TURNSTILE_TOKEN,
    ...overrides,
  };
}

function rawRequest(
  body: BodyInit | null,
  options: RequestOptions = {}
): Request {
  const headers = new Headers();

  const origin =
    options.origin === undefined
      ? SITE_URL
      : options.origin;

  const contentType =
    options.contentType === undefined
      ? "application/json"
      : options.contentType;

  if (origin !== null) {
    headers.set("origin", origin);
  }

  if (contentType !== null) {
    headers.set(
      "content-type",
      contentType
    );
  }

  if (
    options.contentLength !== undefined
  ) {
    headers.set(
      "content-length",
      options.contentLength
    );
  }

  headers.set(
    "x-forwarded-for",
    VISITOR_IP
  );

  const init: RequestInit & {
    duplex: "half";
  } = {
    method: "POST",
    headers,
    body,
    duplex: "half",
  };

  return new Request(
    `${SITE_URL}/api/checkout`,
    init
  );
}

function checkoutRequest(
  overrides: Record<string, unknown> = {},
  options: RequestOptions = {}
): Request {
  return rawRequest(
    JSON.stringify(
      makeBody(overrides)
    ),
    options
  );
}

// --------------------------------------------------
// TEST REGISTRATION
// --------------------------------------------------

function test(
  id: string,
  description: string,
  run: TestCase["run"]
) {
  tests.push({
    id,
    description,
    run,
  });
}

// --------------------------------------------------
// ASSERTION HELPERS
// --------------------------------------------------

function assertNoOrder() {
  assert.equal(stripeCalls, 0);
  assert.equal(localOrder, null);

  assert.equal(razorpayCalls, 0);

  assert.equal(
    operations.some(
      (item) =>
        item.kind === "order-insert"
    ),
    false
  );
}

function assertNoSideEffects() {
  assertNoOrder();

  assert.equal(operations.length, 0);

  assert.equal(turnstileCalls, 0);
}

function assertRateOnly() {
  assertNoOrder();

  assert.equal(turnstileCalls, 0);

  assert.deepEqual(
    operationKinds(),
    [
      "rate-lock",
      "rate-count",
      "rate-insert",
    ]
  );
}

function assertSecureHeaders(
  response: Response
) {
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
}

async function expectResponse(
  response: Response,
  expectedStatus: number,
  expectedError?: string
): Promise<Record<string, unknown>> {
  assert.equal(
    response.status,
    expectedStatus
  );

  assertSecureHeaders(response);

  const body =
    await response.json() as
      Record<string, unknown>;

  if (expectedError !== undefined) {
    assert.deepEqual(
      body,
      {
        error: expectedError,
      }
    );
  }

  const serialized =
    JSON.stringify(body);

  for (const secret of [
    RAZORPAY_SECRET,
    TURNSTILE_SECRET,
    "Synthetic database",
  ]) {
    assert.equal(
      serialized.includes(secret),
      false
    );
  }

  return body;
}

// --------------------------------------------------
// MAIN RUNNER
// --------------------------------------------------

async function main() {
  const originalFetch =
    globalThis.fetch;

  const onUnexpectedHttp = () => {
    unexpectedOperations.push(
      "Unexpected Node HTTP request."
    );
  };

  try {
    resetEnvironment();

    resetMocks();

    if (!nock.isActive()) {
      nock.activate();
    }

    nock.disableNetConnect();

    nock.emitter.on(
      "no match",
      onUnexpectedHttp
    );

    globalThis.fetch = mockFetch;

    globals.__sql = sqlMock;

    const { POST } = await import(
      "../src/app/api/checkout/route"
    );

    const { db } = await import(
      "../src/lib/db"
    );

    const { minorAmount } = await import(
      "../src/lib/pricing"
    );

    // ----------------------------------------------
    // PREFLIGHT
    // ----------------------------------------------

    assert.equal(
      nock.isActive(),
      true
    );

    assert.equal(
      globalThis.fetch,
      mockFetch
    );

    assert.equal(
      db() as unknown,
      sqlMock
    );

    assert.equal(
      env.DATABASE_URL,
      undefined
    );

    assert.equal(
      minorAmount("IN", "prepaid"),
      EXPECTED_AMOUNT
    );

    async function reject(
      request: Request,
      status: number,
      error: string
    ) {
      await expectResponse(
        await POST(request),
        status,
        error
      );
    }

    async function successfulCheckout(
      overrides: Record<string, unknown> = {},
      options: RequestOptions = {}
    ): Promise<LocalOrder> {
      const result = await expectResponse(
        await POST(
          checkoutRequest(
            overrides,
            options
          )
        ),
        200
      );

      assert.ok(localOrder);

      const order = localOrder;

      assert.deepEqual(
        result,
        {
          provider: "razorpay",
          keyId: RAZORPAY_KEY,
          orderId: REMOTE_ORDER_ID,
          amount: EXPECTED_AMOUNT,
          currency: "INR",
          name: order.name,
          email: order.email,
          phoneNumber: order.phoneNumber,
          url:
            `${SITE_URL}/order/${order.token}`,
        }
      );

      assert.equal(turnstileCalls, 1);

      assert.equal(razorpayCalls, 1);

      assert.equal(
        order.providerOrderId,
        REMOTE_ORDER_ID
      );

      assert.equal(order.status, "pending");

      assert.equal(order.paidAt, null);

      assert.equal(order.providerRef, null);

      assert.deepEqual(
        operationKinds(),
        [
          "rate-lock",
          "rate-count",
          "rate-insert",
          "phone-lock",
          "pending-count",
          "order-insert",
          "provider-association",
        ]
      );

      return order;
    }

    await successfulCheckout();

    assert.deepEqual(
      unexpectedOperations,
      []
    );

    console.log(
      "PASS: Checkout API mock preflight"
    );

    console.log(
      "PASS: Database and HTTP isolation verified"
    );

    resetEnvironment();

    resetMocks();

    // ----------------------------------------------
    // ORIGIN PROTECTION
    // ----------------------------------------------

    test(
      "CA01",
      "Missing SITE_URL rejected",
      async () => {
        delete env.SITE_URL;

        await reject(
          checkoutRequest(),
          503,
          "Checkout is temporarily unavailable."
        );

        assertNoSideEffects();
      }
    );

    test(
      "CA02",
      "Malformed SITE_URL rejected",
      async () => {
        env.SITE_URL = "invalid-url";

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assertNoSideEffects();
      }
    );

    test(
      "CA03",
      "Missing Origin rejected",
      async () => {
        await reject(
          checkoutRequest(
            {},
            { origin: null }
          ),
          403,
          "Invalid checkout request."
        );

        assertNoSideEffects();
      }
    );

    test(
      "CA04",
      "Cross-origin checkout rejected",
      async () => {
        await reject(
          checkoutRequest(
            {},
            {
              origin:
                "https://untrusted.invalid",
            }
          ),
          403,
          "Invalid checkout request."
        );

        assertNoSideEffects();
      }
    );

    test(
      "CA05",
      "Origin lookalike rejected",
      async () => {
        await reject(
          checkoutRequest(
            {},
            {
              origin:
                `${SITE_URL}.invalid`,
            }
          ),
          403,
          "Invalid checkout request."
        );

        assertNoSideEffects();
      }
    );

    // ----------------------------------------------
    // LAUNCH PROTECTION
    // ----------------------------------------------

    test(
      "CA06",
      "Disabled global prepaid flag rejected",
      async () => {
        env.PREPAID_ENABLED = "false";

        await reject(
          checkoutRequest(),
          503,
          GLOBAL_DISABLED_ERROR
        );

        assertNoSideEffects();
      }
    );

    test(
      "CA07",
      "Missing global prepaid flag rejected",
      async () => {
        delete env.PREPAID_ENABLED;

        await reject(
          checkoutRequest(),
          503,
          GLOBAL_DISABLED_ERROR
        );

        assertNoSideEffects();
      }
    );

    test(
      "CA08",
      "Invalid global prepaid flag rejected",
      async () => {
        env.PREPAID_ENABLED = "TRUE";

        await reject(
          checkoutRequest(),
          503,
          GLOBAL_DISABLED_ERROR
        );

        assertNoSideEffects();
      }
    );

    test(
      "CA09",
      "Disabled India prepaid flag rejected",
      async () => {
        env.PREPAID_IN_ENABLED = "false";

        await reject(
          checkoutRequest(),
          503,
          INDIA_DISABLED_ERROR
        );

        assertRateOnly();
      }
    );

    test(
      "CA10",
      "UAE checkout rejected when Stripe sandbox is disabled",
      async () => {
        env.PREPAID_AE_ENABLED = "true";
        env.STRIPE_SANDBOX_ENABLED = "false";

        await reject(
          checkoutRequest({
            country: "AE",
          }),
          503,
          UAE_DISABLED_ERROR
        );

        assertRateOnly();
      }
    );

    test(
      "CA11",
      "Vercel production sandbox rejected",
      async () => {
        env.VERCEL_ENV = "production";

        await reject(
          checkoutRequest(),
          503,
          INDIA_DISABLED_ERROR
        );

        assertRateOnly();
      }
    );

    test(
      "CA12",
      "Disabled Razorpay sandbox rejected",
      async () => {
        env.RAZORPAY_SANDBOX_ENABLED =
          "false";

        await reject(
          checkoutRequest(),
          503,
          INDIA_DISABLED_ERROR
        );

        assertRateOnly();
      }
    );

    test(
      "CA13",
      "Unknown payment provider rejected",
      async () => {
        env.PAYMENT_PROVIDER =
          "unknown";

        await reject(
          checkoutRequest(),
          503,
          INDIA_DISABLED_ERROR
        );

        assertRateOnly();
      }
    );

    // ----------------------------------------------
    // RATE LIMIT PROTECTION
    // ----------------------------------------------

    test(
      "CA14",
      "Checkout rate limit enforced",
      async () => {
        rateCount = 10;

        await reject(
          checkoutRequest(),
          429,
          RATE_LIMIT_ERROR
        );

        assertNoOrder();

        assert.equal(turnstileCalls, 0);

        assert.deepEqual(
          operationKinds(),
          [
            "rate-lock",
            "rate-count",
          ]
        );
      }
    );

    test(
      "CA15",
      "Rate limit database failure fails closed",
      async () => {
        rateFailure = true;

        await reject(
          checkoutRequest(),
          429,
          RATE_LIMIT_ERROR
        );

        assertNoOrder();

        assert.equal(turnstileCalls, 0);

        assert.deepEqual(
          operationKinds(),
          ["rate-lock"]
        );
      }
    );

    test(
      "CA16",
      "Invalid rate count type rejected",
      async () => {
        rateCount = "0";

        await reject(
          checkoutRequest(),
          429,
          RATE_LIMIT_ERROR
        );

        assertNoOrder();

        assert.equal(turnstileCalls, 0);

        assert.deepEqual(
          operationKinds(),
          [
            "rate-lock",
            "rate-count",
          ]
        );
      }
    );

    // ----------------------------------------------
    // REQUEST BODY PROTECTION
    // ----------------------------------------------

    test(
      "CA17",
      "Unsupported content type rejected",
      async () => {
        await reject(
          checkoutRequest(
            {},
            {
              contentType: "text/plain",
            }
          ),
          415,
          "Invalid request format."
        );

        assertRateOnly();
      }
    );

    test(
      "CA18",
      "Missing content type rejected",
      async () => {
        await reject(
          rawRequest(
            new TextEncoder().encode("{}"),
            { contentType: null }
          ),
          415,
          "Invalid request format."
        );

        assertRateOnly();
      }
    );

    test(
      "CA19",
      "Invalid declared content length rejected",
      async () => {
        await reject(
          checkoutRequest(
            {},
            {
              contentLength: "-1",
            }
          ),
          400,
          "Invalid request length."
        );

        assertRateOnly();
      }
    );

    test(
      "CA20",
      "Unsafe integer content length rejected",
      async () => {
        await reject(
          checkoutRequest(
            {},
            {
              contentLength:
                "9007199254740992",
            }
          ),
          400,
          "Invalid request length."
        );

        assertRateOnly();
      }
    );

    test(
      "CA21",
      "Oversized declared body rejected",
      async () => {
        await reject(
          checkoutRequest(
            {},
            {
              contentLength: "8193",
            }
          ),
          413,
          "Request is too large."
        );

        assertRateOnly();
      }
    );

    test(
      "CA22",
      "Oversized actual body rejected",
      async () => {
        await reject(
          rawRequest(
            "a".repeat(8193)
          ),
          413,
          "Request is too large."
        );

        assertRateOnly();
      }
    );

    test(
      "CA23",
      "Content length mismatch rejected",
      async () => {
        await reject(
          checkoutRequest(
            {},
            {
              contentLength: "1",
            }
          ),
          400,
          "Invalid request length."
        );

        assertRateOnly();
      }
    );

    test(
      "CA24",
      "Empty request body rejected",
      async () => {
        await reject(
          rawRequest(""),
          400,
          "Invalid request."
        );

        assertRateOnly();
      }
    );

    test(
      "CA25",
      "Missing request body rejected",
      async () => {
        await reject(
          rawRequest(null),
          400,
          "Invalid request."
        );

        assertRateOnly();
      }
    );

    test(
      "CA26",
      "Malformed UTF-8 rejected",
      async () => {
        await reject(
          rawRequest(
            new Uint8Array([
              0xc3,
              0x28,
            ])
          ),
          400,
          "Invalid request encoding."
        );

        assertRateOnly();
      }
    );

    test(
      "CA27",
      "Malformed JSON rejected",
      async () => {
        await reject(
          rawRequest('{"country":'),
          400,
          "Invalid checkout request."
        );

        assertRateOnly();
      }
    );

    test(
      "CA28",
      "Non-object JSON rejected",
      async () => {
        for (const body of [
          "null",
          "[]",
          "123",
          '"text"',
          "true",
        ]) {
          resetMocks();

          await reject(
            rawRequest(body),
            400,
            "Invalid checkout request."
          );

          assertRateOnly();
        }
      }
    );

    // ----------------------------------------------
    // COUNTRY AND PAYMENT OPTION
    // ----------------------------------------------

    test(
      "CA29",
      "Unsupported billing country rejected",
      async () => {
        await reject(
          checkoutRequest({
            country: "US",
          }),
          400,
          "Invalid billing country."
        );

        assertRateOnly();
      }
    );

    test(
      "CA30",
      "Missing billing country rejected",
      async () => {
        await reject(
          checkoutRequest({
            country: undefined,
          }),
          400,
          "Invalid billing country."
        );

        assertRateOnly();
      }
    );

    test(
      "CA31",
      "Pay-after rejected by prepaid API",
      async () => {
        await reject(
          checkoutRequest({
            paymentOption: "pay_after",
          }),
          400,
          "Invalid payment option."
        );

        assertRateOnly();
      }
    );

    test(
      "CA32",
      "Missing payment option rejected",
      async () => {
        await reject(
          checkoutRequest({
            paymentOption: undefined,
          }),
          400,
          "Invalid payment option."
        );

        assertRateOnly();
      }
    );

    // ----------------------------------------------
    // CUSTOMER NAME
    // ----------------------------------------------

    test(
      "CA33",
      "Missing or invalid name rejected",
      async () => {
        for (const name of [
          undefined,
          null,
          "",
          "   ",
          123,
          {},
        ]) {
          resetMocks();

          await reject(
            checkoutRequest({ name }),
            400,
            NAME_ERROR
          );

          assertRateOnly();
        }
      }
    );

    test(
      "CA34",
      "Oversized customer name rejected",
      async () => {
        await reject(
          checkoutRequest({
            name: "a".repeat(101),
          }),
          400,
          NAME_ERROR
        );

        assertRateOnly();
      }
    );

    test(
      "CA35",
      "Name control characters rejected",
      async () => {
        for (const name of [
          "Customer\nName",
          "Customer\tName",
          "Customer\u0000Name",
          "Customer\u007fName",
        ]) {
          resetMocks();

          await reject(
            checkoutRequest({ name }),
            400,
            NAME_ERROR
          );

          assertRateOnly();
        }
      }
    );

    // ----------------------------------------------
    // WHATSAPP NUMBER
    // ----------------------------------------------

    test(
      "CA36",
      "Missing or invalid phone rejected",
      async () => {
        for (const phoneNumber of [
          undefined,
          null,
          "",
          123,
          {},
          "+123",
        ]) {
          resetMocks();

          await reject(
            checkoutRequest({
              phoneNumber,
            }),
            400,
            PHONE_ERROR
          );

          assertRateOnly();
        }
      }
    );

    test(
      "CA37",
      "Phone without country prefix rejected",
      async () => {
        await reject(
          checkoutRequest({
            phoneNumber: "2025550123",
          }),
          400,
          PHONE_ERROR
        );

        assertRateOnly();
      }
    );

    test(
      "CA38",
      "Phone extension rejected",
      async () => {
        await reject(
          checkoutRequest({
            phoneNumber:
              "+12025550123 ext 12",
          }),
          400,
          PHONE_ERROR
        );

        assertRateOnly();
      }
    );

    test(
      "CA39",
      "Oversized phone input rejected",
      async () => {
        await reject(
          checkoutRequest({
            phoneNumber:
              "+" + "1".repeat(41),
          }),
          400,
          PHONE_ERROR
        );

        assertRateOnly();
      }
    );

    // ----------------------------------------------
    // EMAIL VALIDATION
    // ----------------------------------------------

    test(
      "CA40",
      "Invalid email format rejected",
      async () => {
        for (const email of [
          "invalid-email",
          "customer@",
          "customer@example",
          123,
          {},
        ]) {
          resetMocks();

          await reject(
            checkoutRequest({ email }),
            400,
            EMAIL_ERROR
          );

          assertRateOnly();
        }
      }
    );

    test(
      "CA41",
      "Oversized email rejected",
      async () => {
        await reject(
          checkoutRequest({
            email:
              `${"a".repeat(255)}@example.invalid`,
          }),
          400,
          EMAIL_ERROR
        );

        assertRateOnly();
      }
    );

    test(
      "CA42",
      "Email control characters rejected",
      async () => {
        await reject(
          checkoutRequest({
            email:
              "customer\u0000@example.invalid",
          }),
          400,
          EMAIL_ERROR
        );

        assertRateOnly();
      }
    );

    test(
      "CA43",
      "Privacy-deleted email rejected",
      async () => {
        await reject(
          checkoutRequest({
            email:
              "deleted-order@DELETED.INVALID",
          }),
          400,
          EMAIL_ERROR
        );

        assertRateOnly();
      }
    );

    // ----------------------------------------------
    // TERMS AND TURNSTILE
    // ----------------------------------------------

    test(
      "CA44",
      "Explicit terms acceptance required",
      async () => {
        for (const agreed of [
          false,
          undefined,
          null,
          "true",
          1,
        ]) {
          resetMocks();

          await reject(
            checkoutRequest({ agreed }),
            400,
            TERMS_ERROR
          );

          assertRateOnly();
        }
      }
    );

    test(
      "CA45",
      "Missing Turnstile token rejected",
      async () => {
        await reject(
          checkoutRequest({
            turnstileToken: undefined,
          }),
          403,
          TURNSTILE_ERROR
        );

        assertRateOnly();
      }
    );

    test(
      "CA46",
      "Oversized Turnstile token rejected",
      async () => {
        await reject(
          checkoutRequest({
            turnstileToken:
              "a".repeat(2049),
          }),
          403,
          TURNSTILE_ERROR
        );

        assertRateOnly();
      }
    );

    test(
      "CA47",
      "Failed Turnstile verification rejected",
      async () => {
        turnstileSuccess = false;

        await reject(
          checkoutRequest(),
          403,
          TURNSTILE_ERROR
        );

        assertNoOrder();

        assert.equal(turnstileCalls, 1);
      }
    );

    test(
      "CA48",
      "Turnstile connection failure rejected",
      async () => {
        turnstileFailure = true;

        await reject(
          checkoutRequest(),
          403,
          TURNSTILE_ERROR
        );

        assertNoOrder();

        assert.equal(turnstileCalls, 1);
      }
    );

    test(
      "CA49",
      "Non-boolean Turnstile success rejected",
      async () => {
        turnstileSuccess = "true";

        await reject(
          checkoutRequest(),
          403,
          TURNSTILE_ERROR
        );

        assertNoOrder();

        assert.equal(turnstileCalls, 1);
      }
    );

    test(
      "CA50",
      "Missing production Turnstile secret rejected",
      async () => {
        env.NODE_ENV = "production";

        delete env.TURNSTILE_SECRET_KEY;

        await reject(
          checkoutRequest(),
          403,
          TURNSTILE_ERROR
        );

        assertRateOnly();
      }
    );

    // ----------------------------------------------
    // PROVIDER CONFIGURATION
    // ----------------------------------------------

    test(
      "CA51",
      "Missing Razorpay credentials rejected",
      async () => {
        delete env.RAZORPAY_KEY_SECRET;

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assertNoOrder();

        assert.equal(turnstileCalls, 1);
      }
    );

    test(
      "CA52",
      "Live Razorpay key rejected",
      async () => {
        env.RAZORPAY_KEY_ID =
          "rzp_live_synthetic";

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assertNoOrder();

        assert.equal(turnstileCalls, 1);
      }
    );

    // ----------------------------------------------
    // PENDING ORDER PROTECTION
    // ----------------------------------------------

    test(
      "CA53",
      "Pending order limit enforced",
      async () => {
        pendingCount = 5;

        await reject(
          checkoutRequest(),
          429,
          PENDING_LIMIT_ERROR
        );

        assertNoOrder();

        assert.deepEqual(
          operationKinds(),
          [
            "rate-lock",
            "rate-count",
            "rate-insert",
            "phone-lock",
            "pending-count",
          ]
        );
      }
    );

    test(
      "CA54",
      "Invalid pending count type rejected",
      async () => {
        pendingCount = "0";

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assertNoOrder();
      }
    );

    test(
      "CA55",
      "Negative pending count rejected",
      async () => {
        pendingCount = -1;

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assertNoOrder();
      }
    );

    test(
      "CA56",
      "Fractional pending count rejected",
      async () => {
        pendingCount = 1.5;

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assertNoOrder();
      }
    );

    test(
      "CA57",
      "Pending count database failure rejected",
      async () => {
        pendingFailure = true;

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assertNoOrder();
      }
    );

    test(
      "CA58",
      "Availability change inside transaction rejected",
      async () => {
        disableAfterPendingCount = true;

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assertNoOrder();
      }
    );

    // ----------------------------------------------
    // ORDER CREATION FAILURES
    // ----------------------------------------------

    test(
      "CA59",
      "Local order insert failure rejected",
      async () => {
        insertFailure = true;

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assert.equal(localOrder, null);

        assert.equal(razorpayCalls, 0);

        assert.ok(
          operationKinds().includes(
            "order-insert"
          )
        );
      }
    );

    test(
      "CA60",
      "Missing inserted order rejected",
      async () => {
        insertRows = [];

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assert.equal(localOrder, null);

        assert.equal(razorpayCalls, 0);
      }
    );

    test(
      "CA61",
      "Invalid inserted order identifier rejected",
      async () => {
        insertRows = [
          { id: "" },
        ];

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assert.equal(localOrder, null);

        assert.equal(razorpayCalls, 0);
      }
    );

    // ----------------------------------------------
    // SUCCESSFUL CHECKOUT CREATION
    // ----------------------------------------------

    test(
      "CA62",
      "Valid India checkout creates pending order",
      async () => {
        const order =
          await successfulCheckout();

        assert.equal(
          order.name,
          CUSTOMER_NAME
        );

        assert.equal(
          order.phoneNumber,
          CUSTOMER_PHONE
        );

        assert.equal(
          order.email,
          CUSTOMER_EMAIL
        );
      }
    );

    test(
      "CA63",
      "Customer name normalized",
      async () => {
        const order =
          await successfulCheckout({
            name: "  Synthetic   Customer  ",
          });

        assert.equal(
          order.name,
          CUSTOMER_NAME
        );
      }
    );

    test(
      "CA64",
      "Unicode name normalized to NFC",
      async () => {
        const order =
          await successfulCheckout({
            name: "Jose\u0301 Customer",
          });

        assert.equal(
          order.name,
          "Jos\u00e9 Customer"
        );
      }
    );

    test(
      "CA65",
      "International phone normalized",
      async () => {
        const order =
          await successfulCheckout({
            phoneNumber:
              "+1 (202) 555-0123",
          });

        assert.equal(
          order.phoneNumber,
          CUSTOMER_PHONE
        );
      }
    );

    test(
      "CA66",
      "Billing country independent of phone country",
      async () => {
        const order =
          await successfulCheckout({
            country: "IN",
            phoneNumber:
              CUSTOMER_PHONE,
          });

        assert.equal(order.country, "IN");

        assert.equal(
          order.phoneNumber,
          CUSTOMER_PHONE
        );
      }
    );

    test(
      "CA67",
      "Email trimmed and lowercased",
      async () => {
        const order =
          await successfulCheckout({
            email:
              " CUSTOMER@EXAMPLE.INVALID ",
          });

        assert.equal(
          order.email,
          CUSTOMER_EMAIL
        );
      }
    );

    test(
      "CA68",
      "Missing optional email accepted",
      async () => {
        const order =
          await successfulCheckout({
            email: undefined,
          });

        assert.equal(order.email, null);
      }
    );

    test(
      "CA69",
      "Null optional email accepted",
      async () => {
        const order =
          await successfulCheckout({
            email: null,
          });

        assert.equal(order.email, null);
      }
    );

    test(
      "CA70",
      "Empty optional email accepted",
      async () => {
        const order =
          await successfulCheckout({
            email: "   ",
          });

        assert.equal(order.email, null);
      }
    );

    test(
      "CA71",
      "Customer-controlled pricing ignored",
      async () => {
        const order =
          await successfulCheckout({
            amount: 1,
            currency: "USD",
            discount: 100,
            price: 0,
          });

        assert.equal(
          order.amount,
          EXPECTED_AMOUNT
        );

        assert.equal(
          order.currency,
          "INR"
        );
      }
    );

    test(
      "CA72",
      "Customer-controlled provider ignored",
      async () => {
        const order =
          await successfulCheckout({
            provider: "stripe",
          });

        assert.equal(
          order.provider,
          "razorpay"
        );
      }
    );

    test(
      "CA73",
      "Customer-controlled payment status ignored",
      async () => {
        const order =
          await successfulCheckout({
            status: "paid",
            paid: true,
            paid_at:
              "2026-01-01T00:00:00Z",
            provider_ref:
              "pay_Untrusted",
            provider_order_id:
              "order_Untrusted",
          });

        assert.equal(
          order.status,
          "pending"
        );

        assert.equal(order.paidAt, null);

        assert.equal(
          order.providerRef,
          null
        );

        assert.equal(
          order.providerOrderId,
          REMOTE_ORDER_ID
        );
      }
    );

    test(
      "CA74",
      "Four existing pending orders permitted",
      async () => {
        pendingCount = 4;

        await successfulCheckout();
      }
    );

    test(
      "CA75",
      "Ninth existing rate event permitted",
      async () => {
        rateCount = 9;

        await successfulCheckout();
      }
    );

    test(
      "CA76",
      "JSON content type with charset accepted",
      async () => {
        await successfulCheckout(
          {},
          {
            contentType:
              "application/json; charset=utf-8",
          }
        );
      }
    );

    // ----------------------------------------------
    // PAYMENT PROVIDER FAILURES
    // ----------------------------------------------

    test(
      "CA77",
      "Razorpay HTTP failure handled safely",
      async () => {
        razorpayStatus = 500;

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assert.equal(razorpayCalls, 1);

        assert.ok(localOrder);

        assert.equal(
          localOrder.providerOrderId,
          null
        );

        assert.equal(
          localOrder.paidAt,
          null
        );
      }
    );

    test(
      "CA78",
      "Incorrect Razorpay amount rejected",
      async () => {
        razorpayOverrides = {
          amount: 1,
        };

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assert.equal(razorpayCalls, 1);

        assert.ok(localOrder);

        assert.equal(
          localOrder.providerOrderId,
          null
        );
      }
    );

    test(
      "CA79",
      "Incorrect Razorpay currency rejected",
      async () => {
        razorpayOverrides = {
          currency: "AED",
        };

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assert.equal(razorpayCalls, 1);

        assert.ok(localOrder);

        assert.equal(
          localOrder.providerOrderId,
          null
        );
      }
    );

    test(
      "CA80",
      "Incorrect Razorpay receipt rejected",
      async () => {
        razorpayOverrides = {
          receipt: "another-order",
        };

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assert.equal(razorpayCalls, 1);

        assert.ok(localOrder);

        assert.equal(
          localOrder.providerOrderId,
          null
        );
      }
    );

    test(
      "CA81",
      "Unexpected remote order status rejected",
      async () => {
        razorpayOverrides = {
          status: "paid",
        };

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assert.equal(razorpayCalls, 1);

        assert.ok(localOrder);

        assert.equal(
          localOrder.paidAt,
          null
        );

        assert.equal(
          localOrder.providerOrderId,
          null
        );
      }
    );

    // ----------------------------------------------
    // DATABASE ASSOCIATION PROTECTION
    // ----------------------------------------------

    test(
      "CA82",
      "Failed provider association blocks checkout",
      async () => {
        associationRows = [];

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assert.equal(razorpayCalls, 1);

        assert.ok(localOrder);

        assert.equal(
          localOrder.providerOrderId,
          null
        );

        assert.ok(
          operationKinds().includes(
            "provider-association"
          )
        );
      }
    );

    test(
      "CA83",
      "Multiple association rows rejected",
      async () => {
        associationRows = [
          { id: ORDER_ID },
          { id: "another-order" },
        ];

        await reject(
          checkoutRequest(),
          503,
          GENERIC_ERROR
        );

        assert.equal(razorpayCalls, 1);

        assert.ok(localOrder);

        assert.equal(
          localOrder.paidAt,
          null
        );
      }
    );

    test(
      "CA84",
      "Final availability recheck blocks checkout URL",
      async () => {
        disableAfterAssociation = true;

        await reject(
          checkoutRequest(),
          503,
          GLOBAL_DISABLED_ERROR
        );

        assert.equal(razorpayCalls, 1);

        assert.ok(localOrder);

        assert.equal(
          localOrder.providerOrderId,
          REMOTE_ORDER_ID
        );

        assert.equal(
          localOrder.paidAt,
          null
        );
      }
    );

    // ----------------------------------------------
    // UAE CHECKOUT INTEGRATION
    // ----------------------------------------------
    function enableAE() {
      expectAE = true;
      env.PREPAID_AE_ENABLED = "true";
    }
    function normalizeRequestBody(
      value: unknown
    ): URLSearchParams {
      if (typeof value === "string") {
        return new URLSearchParams(value);
      }

      if (Buffer.isBuffer(value)) {
        return new URLSearchParams(
          value.toString("utf8")
        );
      }

      if (
        value === null ||
        typeof value !== "object"
      ) {
        throw new Error(
          "Unexpected Stripe request body."
        );
      }

      const result = new URLSearchParams();

      function appendValue(
        key: string,
        item: unknown
      ) {
        if (Array.isArray(item)) {
          item.forEach((entry, index) => {
            appendValue(
              `${key}[${index}]`,
              entry
            );
          });

          return;
        }

        if (
          item !== null &&
          typeof item === "object"
        ) {
          for (
            const [childKey, childValue]
            of Object.entries(item)
          ) {
            appendValue(
              `${key}[${childKey}]`,
              childValue
            );
          }

          return;
        }

        result.append(
          key,
          item === null
            ? ""
            : String(item)
        );
      }

      for (
        const [key, item]
        of Object.entries(value)
      ) {
        appendValue(key, item);
      }

      return result;
    }

    function stripeMock(overrides: Record<string, unknown> = {}) {
      return nock("https://api.stripe.com", {
        reqheaders: {
          authorization: "Bearer sk_test_fake8",
          "idempotency-key": `postingglobal-checkout-v1-${ORDER_ID}`,
        },
      }).post("/v1/checkout/sessions", (body: unknown) => {
        stripeCalls++;
        mockAssert(() => {
          assert.ok(localOrder);
          assert.equal(localOrder.country, "AE");
          const params = normalizeRequestBody(body);
          const url = `${SITE_URL}/order/${localOrder.token}`;
          for (const [key, value] of Object.entries({
            mode: "payment", client_reference_id: ORDER_ID, success_url: url, cancel_url: url,
            "allowed_payment_method_types[0]": "card",
            "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": "aed",
            "line_items[0][price_data][unit_amount]": String(AE_AMOUNT),
            allow_promotion_codes: "false", "automatic_tax[enabled]": "false",
          })) assert.equal(params.get(key), value, key);
          assert.equal(params.get("customer_email"), localOrder.email);
          for (const prefix of ["metadata", "payment_intent_data[metadata]"]) {
            for (const [key,value] of Object.entries({order_id: ORDER_ID, country: "AE", currency: "AED", payment_option: "prepaid"})) assert.equal(params.get(`${prefix}[${key}]`), value);
          }
        });
        return true;
      }).reply(200, JSON.stringify({id: SESSION, object: "checkout.session", livemode: false, mode: "payment", status: "open", payment_status: "unpaid", currency: "aed", amount_total: AE_AMOUNT, client_reference_id: ORDER_ID, metadata: {order_id: ORDER_ID, country: "AE", currency: "AED", payment_option: "prepaid"}, payment_method_types: ["card"], url: HOSTED, ...overrides}), {"Content-Type": "application/json", "Request-Id": "req_synthetic_checkout"});
    }
    for (const [i, value] of ["false", undefined, "TRUE"].entries()) {
      test(`CA${85+i}`, "UAE country flag fails closed", async () => {
        enableAE(); if (value === undefined) delete env.PREPAID_AE_ENABLED; else env.PREPAID_AE_ENABLED = value;
        await reject(checkoutRequest({country: "AE"}), 503, UAE_DISABLED_ERROR); assertRateOnly();
      });
    }
    test("CA88", "UAE Vercel production blocked", async () => {
      enableAE(); env.VERCEL_ENV = "production";
      await reject(checkoutRequest({country: "AE"}), 503, UAE_DISABLED_ERROR); assertRateOnly();
    });
    for (const [i, value] of [undefined, "sk_live_fake2"].entries()) {
      test(`CA${89+i}`, "Invalid Stripe credentials rejected", async () => {
        enableAE(); if (value === undefined) delete env.STRIPE_SECRET_KEY; else env.STRIPE_SECRET_KEY = value;
        await reject(checkoutRequest({country: "AE"}), 503, GENERIC_ERROR); assertNoOrder();
      });
    }
    for (const [i, email] of [CUSTOMER_EMAIL, null].entries()) {
      test(`CA${91+i}`, "UAE checkout uses authoritative pricing and stays pending", async () => {
        enableAE(); env.PAYMENT_PROVIDER = "unknown"; env.PREPAID_IN_ENABLED = "false";
        const scope = stripeMock();
        const result = await expectResponse(await POST(checkoutRequest({country: "AE", email, amount: 1, currency: "INR", provider: "razorpay"})), 200);
        assert.ok(localOrder); assert.deepEqual(result, {provider: "stripe", checkoutUrl: HOSTED, url: `${SITE_URL}/order/${localOrder.token}`});
        assert.equal(localOrder.email, email); assert.equal(localOrder.providerOrderId, SESSION);
        assert.equal(localOrder.status, "pending"); assert.equal(localOrder.paidAt, null); assert.equal(localOrder.providerRef, null);
        assert.equal(razorpayCalls, 0); assert.equal(stripeCalls, 1); assert.equal(turnstileCalls, 1);
        assert.deepEqual(operationKinds(), ["rate-lock", "rate-count", "rate-insert", "phone-lock", "pending-count", "order-insert", "stripe-eligible", "stripe-association"]);
        assert.ok(scope.isDone());
      });
    }
    test("CA93", "Ineligible UAE order blocks remote session", async () => {
      enableAE(); eligibleRows = []; await reject(checkoutRequest({country: "AE"}), 503, GENERIC_ERROR); assert.equal(stripeCalls, 0);
    });
    test("CA94", "Late UAE flag change blocks session", async () => {
      enableAE(); disableAfterEligibility = true; await reject(checkoutRequest({country: "AE"}), 503, GENERIC_ERROR); assert.equal(stripeCalls, 0);
    });
    for (const [i, rows] of [[], [{id: ORDER_ID}, {id: "another-order"}]].entries()) {
      test(`CA${95+i}`, "Failed Stripe association blocks URL", async () => {
        enableAE(); associationRows = rows; const scope = stripeMock(); await reject(checkoutRequest({country: "AE"}), 503, GENERIC_ERROR); assert.ok(scope.isDone()); assert.equal(stripeCalls, 1); assert.ok(localOrder); assert.equal(localOrder.providerOrderId, null);
      });
    }
    test("CA97", "Late UAE flag change blocks hosted URL", async () => {
      enableAE(); disableAfterAssociation = true; const scope = stripeMock(); await reject(checkoutRequest({country: "AE"}), 503, GENERIC_ERROR); assert.ok(scope.isDone()); assert.ok(localOrder); assert.equal(localOrder.providerOrderId, SESSION); assert.equal(localOrder.paidAt, null);
    });
    test("CA98", "Paid Stripe session rejected during creation", async () => {
      enableAE(); const scope = stripeMock({payment_status: "paid"}); await reject(checkoutRequest({country: "AE"}), 503, GENERIC_ERROR); assert.ok(scope.isDone()); assert.ok(localOrder); assert.equal(localOrder.providerOrderId, null); assert.equal(localOrder.paidAt, null);
    });
    // EXECUTE TEST SUITE
    // ----------------------------------------------

    console.log(
      "Checkout API security tests"
    );

    console.log(
      "----------------------------------------"
    );

    for (const item of tests) {
      resetEnvironment();

      resetMocks();

      try {
        assert.equal(
          globals.__sql,
          sqlMock
        );

        assert.equal(
          globalThis.fetch,
          mockFetch
        );

        assert.equal(
          nock.isActive(),
          true
        );

        await item.run();

        assert.deepEqual(
          unexpectedOperations,
          [],
          "Unexpected mock operation detected."
        );

        assert.equal(
          transactionDepth,
          0,
          "Unclosed mock transaction."
        );

        assert.equal(
          env.DATABASE_URL,
          undefined
        );

        passed++;

        console.log(
          `PASS: ${item.id} - ${item.description}`
        );
      } catch (error) {
        failed++;

        console.error(
          `FAIL: ${item.id} - ${item.description}`
        );

        console.error(
          error instanceof Error
            ? error.message
            : "Unknown test failure."
        );
      } finally {
        nock.cleanAll();
      }
    }

    console.log(
      "----------------------------------------"
    );

    console.log(
      `RESULT: ${passed}/${tests.length} checks passed`
    );

    console.log(
      `FAILED: ${failed}`
    );

    if (failed > 0) {
      process.exitCode = 1;
    }
  } finally {
    nock.emitter.removeListener(
      "no match",
      onUnexpectedHttp
    );

    nock.cleanAll();

    nock.enableNetConnect();

    if (nock.isActive()) {
      nock.restore();
    }

    globalThis.fetch = originalFetch;

    if (originalSql === undefined) {
      delete globals.__sql;
    } else {
      globals.__sql = originalSql;
    }

    restoreEnvironment();

    console.log(
      "Original process environment restored."
    );

    console.log(
      "Original database connection restored."
    );

    console.log(
      "Nock HTTP interception restored."
    );

    console.log(
      "Global fetch restored."
    );
  }
}

main().catch((error) => {
  console.error(
    "Checkout API test initialization failed."
  );

  console.error(
    error instanceof Error
      ? error.message
      : "Unknown initialization failure."
  );

  process.exitCode = 1;
});