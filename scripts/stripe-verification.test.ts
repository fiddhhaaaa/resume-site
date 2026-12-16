import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import nock from "nock";

import { createHmac } from "node:crypto";

// --------------------------------------------------
// MOCK EXTERNAL SERVICES
// --------------------------------------------------

const mocks = vi.hoisted(() => ({
  sql: vi.fn(),
  sendEmail: vi.fn(),
  buildEmail: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: () => Object.assign(mocks.sql, {
    begin: async (
      callback: (tx: typeof mocks.sql) => Promise<unknown>
    ) => callback(mocks.sql),
  }),
}));

vi.mock("@/lib/email/send", () => ({
  sendEmail: mocks.sendEmail,
}));

vi.mock("@/lib/email/order-emails", () => ({
  buildOrderConfirmationEmail: mocks.buildEmail,
}));

// --------------------------------------------------
// SYNTHETIC CONFIGURATION
// --------------------------------------------------

const ORDER_ID =
  "11111111-1111-4111-8111-111111111111";

const OTHER_ORDER_ID =
  "22222222-2222-4222-8222-222222222222";

const SESSION_ID =
  "cs_test_SyntheticVerification123";

const INTENT_ID =
  "pi_SyntheticVerification123";

const CHARGE_ID =
  "ch_SyntheticVerification123";

const EVENT_ID =
  "evt_SyntheticVerification123";

const SECRET_KEY =
  "sk_test_fake7";

const WEBHOOK_SECRET =
  "whsec_synthetic_verification_secret";

const API_BASE =
  "https://api.stripe.com";

const AMOUNT = 2500;

const PAID_AT =
  "2026-01-01T00:00:00.000Z";

// --------------------------------------------------
// LOCAL ORDER FIXTURE
// --------------------------------------------------

type LocalOrder = {
  id: string;
  provider: string;
  provider_order_id: string;
  provider_ref: string | null;
  country: string;
  currency: string;
  amount: number;
  payment_option: string;
  status: string;
  paid_at: string | null;
  email: string | null;
};

function makeOrder(
  overrides: Partial<LocalOrder> = {}
): LocalOrder {
  return {
    id: ORDER_ID,
    provider: "stripe",
    provider_order_id: SESSION_ID,
    provider_ref: null,
    country: "AE",
    currency: "AED",
    amount: AMOUNT,
    payment_option: "prepaid",
    status: "pending",
    paid_at: null,
    email: "customer@example.invalid",
    ...overrides,
  };
}

let order: LocalOrder | null;

let operations: string[];

let sqlErrors: string[];

let unexpectedNetwork: number;

let financialUpdates: number;

let failSelect: boolean;

let failUpdate: boolean;

let duplicateRows: boolean;

let beforeUpdate:
  | (() => void)
  | undefined;

// --------------------------------------------------
// APPLICATION FUNCTIONS
// --------------------------------------------------

let confirmStripePayment:
  typeof import(
    "@/lib/payments/stripe-verification"
  ).confirmStripePayment;

let isStripeChargeId:
  typeof import(
    "@/lib/payments/stripe-verification"
  ).isStripeChargeId;

let markStripeOrderPaid:
  typeof import(
    "@/lib/orders"
  ).markStripeOrderPaid;

let webhookPost:
  typeof import(
    "@/app/api/webhooks/stripe/route"
  ).POST;

// --------------------------------------------------
// STRIPE RESPONSE FIXTURES
// --------------------------------------------------

function metadata() {
  return {
    order_id: ORDER_ID,
    country: "AE",
    currency: "AED",
    payment_option: "prepaid",
  };
}

function session(
  overrides: Record<string, unknown> = {}
) {
  return {
    object: "checkout.session",
    id: SESSION_ID,
    livemode: false,
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    currency: "aed",
    amount_total: AMOUNT,
    client_reference_id: ORDER_ID,
    payment_intent: INTENT_ID,
    payment_method_types: ["card"],
    metadata: metadata(),
    ...overrides,
  };
}

function intent(
  overrides: Record<string, unknown> = {}
) {
  return {
    object: "payment_intent",
    id: INTENT_ID,
    livemode: false,
    currency: "aed",
    amount: AMOUNT,
    amount_received: AMOUNT,
    status: "succeeded",
    capture_method: "automatic",
    latest_charge: CHARGE_ID,
    metadata: metadata(),
    ...overrides,
  };
}

function charge(
  overrides: Record<string, unknown> = {}
) {
  return {
    object: "charge",
    id: CHARGE_ID,
    livemode: false,
    payment_intent: INTENT_ID,
    currency: "aed",
    amount: AMOUNT,
    amount_captured: AMOUNT,
    amount_refunded: 0,
    status: "succeeded",
    paid: true,
    captured: true,
    refunded: false,
    disputed: false,
    payment_method_details: {
      type: "card",
    },
    ...overrides,
  };
}

// --------------------------------------------------
// SYNTHETIC WEBHOOK EVENTS
// --------------------------------------------------

function event(
  sessionOverrides: Record<string, unknown> = {},
  eventOverrides: Record<string, unknown> = {}
) {
  return {
    object: "event",
    id: EVENT_ID,
    type: "checkout.session.completed",
    livemode: false,
    created: Math.floor(Date.now() / 1000),
    data: {
      object: session(sessionOverrides),
    },
    ...eventOverrides,
  };
}

function sign(
  body: string,
  timestamp = Math.floor(Date.now() / 1000),
  secret = WEBHOOK_SECRET
): string {
  const signature = createHmac(
    "sha256",
    secret
  )
    .update(`${timestamp}.${body}`, "utf8")
    .digest("hex");

  return `t=${timestamp},v1=${signature}`;
}

function webhookRequest(
  body: string | Uint8Array,
  signature: string | null,
  contentType: string | null = "application/json",
  contentLength?: string
): Request {
  const headers = new Headers();

  if (signature !== null) {
    headers.set(
      "stripe-signature",
      signature
    );
  }

  if (contentType !== null) {
    headers.set(
      "content-type",
      contentType
    );
  }

  if (contentLength !== undefined) {
    headers.set(
      "content-length",
      contentLength
    );
  }

  const bytes =
    typeof body === "string"
      ? new TextEncoder().encode(body)
      : body;

  return new Request(
    "https://posting-global.test/api/webhooks/stripe",
    {
      method: "POST",
      headers,
      body: Uint8Array.from(bytes),
    }
  );
}

async function sendEvent(
  sessionOverrides: Record<string, unknown> = {},
  eventOverrides: Record<string, unknown> = {}
) {
  const raw = JSON.stringify(
    event(
      sessionOverrides,
      eventOverrides
    )
  );

  return webhookPost(
    webhookRequest(raw, sign(raw))
  );
}

// --------------------------------------------------
// ENVIRONMENT ISOLATION
// --------------------------------------------------

function configureEnvironment(): void {
  const values: Record<
    string,
    string | undefined
  > = {
    NODE_ENV: "test",
    VERCEL_ENV: "development",

    SITE_URL:
      "https://posting-global.test",

    DATABASE_URL: undefined,
    RESEND_API_KEY: undefined,
    NOCK_OFF: undefined,

    PAYMENT_PROVIDER: "razorpay",

    RAZORPAY_SANDBOX_ENABLED: "false",
    RAZORPAY_KEY_ID: undefined,
    RAZORPAY_KEY_SECRET: undefined,

    STRIPE_SANDBOX_ENABLED: "true",

    STRIPE_SECRET_KEY: SECRET_KEY,

    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:
      "pk_test_synthetic_verification",

    STRIPE_WEBHOOK_SECRET:
      WEBHOOK_SECRET,

    PREPAID_ENABLED: "false",
    PREPAID_IN_ENABLED: "false",
    PREPAID_AE_ENABLED: "false",

    PAY_AFTER_ENABLED: "false",
    PAY_AFTER_IN_ENABLED: "false",
    PAY_AFTER_AE_ENABLED: "false",

    PRIVACY_DELETE_ENABLED: "false",
  };

  for (
    const [key, value]
    of Object.entries(values)
  ) {
    vi.stubEnv(key, value);
  }
}

// --------------------------------------------------
// MOCK DATABASE
// --------------------------------------------------

function normalizeSql(
  strings: TemplateStringsArray
): string {
  return strings
    .join("?")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function requireSql(
  condition: boolean,
  message: string
): void {
  if (!condition) {
    sqlErrors.push(message);

    throw new Error(message);
  }
}

async function mockSql(
  strings: TemplateStringsArray,
  ...values: unknown[]
): Promise<unknown[]> {
  const query = normalizeSql(strings);

  // Transaction configuration.

  if (
    query === "set local lock_timeout = '5s'" ||
    query === "set local statement_timeout = '15s'"
  ) {
    requireSql(
      values.length === 0,
      "Unexpected transaction configuration parameters."
    );

    return [];
  }

  // Privacy-compatible table lock order.

  if (
    query ===
    "lock table public.reports, public.report_requests, public.leads, public.orders, public.service_requests in row exclusive mode"
  ) {
    requireSql(
      values.length === 0,
      "Unexpected table lock parameters."
    );

    return [];
  }

  // Lock associated reports before payment confirmation.

  if (
    query ===
      "select r.id from public.reports r inner join public.orders o on o.report_id = r.id where o.id = ?::uuid for update of r" ||
    query ===
      "select rr.id from public.report_requests rr inner join public.orders o on o.report_request_id = rr.id where o.id = ?::uuid for update of rr"
  ) {
    requireSql(
      values.length === 1,
      "Unexpected report lock parameters."
    );

    return [];
  }

  // Existing Stripe verification fixtures
  // represent direct orders, not ATS conversions.

  if (
    query ===
    "select id, source, report_id, report_request_id from public.orders where id = ?::uuid for update"
  ) {
    requireSql(
      values.length === 1 &&
      order !== null &&
      values[0] === order?.id,
      "Unexpected report conversion order lookup."
    );

    if (!order) {
      return [];
    }

    return [{
      id: order.id,
      source: "direct",
      report_id: null,
      report_request_id: null,
    }];
  }

  // Local Stripe order lookup.

  if (
    query.startsWith("select ") &&
    query.includes("from public.orders")
  ) {
    operations.push("select");

    requireSql(query.includes("and payment_mode = ?"), "Missing stored payment mode lookup protection.");

    requireSql(
      query.includes(
        "where provider = 'stripe'"
      ),
      "Missing Stripe lookup provider."
    );

    requireSql(
      query.includes(
        "and provider_order_id = ?"
      ),
      "Missing session association lookup."
    );

    requireSql(
      query.includes("limit 2"),
      "Missing duplicate association protection."
    );

    requireSql(
      values.length === 2 && values[1] === "test" &&
      values[0] === SESSION_ID,
      "Unexpected session lookup parameters."
    );

    if (failSelect) {
      throw new Error(
        "Synthetic database lookup failure."
      );
    }

    if (!order) {
      return [];
    }

    if (duplicateRows) {
      return [
        { ...order },
        { ...order },
      ];
    }

    return [{ ...order }];
  }

  // Actual guarded Stripe confirmation.

  if (
    query.startsWith(
      "update public.orders"
    )
  ) {
    operations.push("update");

    const required = [
      "where id = ?::uuid",
      "and provider = 'stripe'",
      "and payment_mode = ?",
      "and provider_order_id = ?",
      "and country = 'ae'",
      "and currency = 'aed'",
      "and amount = ?",
      "and payment_option = 'prepaid'",
      "and status = 'pending'",
      "and paid_at is null",
      "and provider_ref is null",
      "returning id",
      "paid_at = now()",
      "provider_ref = ?",
      "when lower(coalesce(email, '')) like '%@deleted.invalid' then status else 'paid' end",
    ];

    for (const predicate of required) {
      requireSql(
        query.includes(predicate),
        `Missing SQL protection: ${predicate}`
      );
    }

    requireSql(
      values.length === 5 && values[2] === "test",
      "Unexpected confirmation parameters."
    );

    const [
      paymentIntentId,
      orderId,
      paymentMode, sessionId,
      amount,
    ] = values;

    if (failUpdate) {
      throw new Error(
        "Synthetic database update failure."
      );
    }

    beforeUpdate?.();

    if (
      !order ||
      order.id !== orderId ||
      order.provider !== "stripe" ||
      order.provider_order_id !== sessionId ||
      order.country !== "AE" ||
      order.currency !== "AED" ||
      order.amount !== amount ||
      order.payment_option !== "prepaid" ||
      order.status !== "pending" ||
      order.paid_at !== null ||
      order.provider_ref !== null
    ) {
      return [];
    }

    const deleted =
      order.email
        ?.toLowerCase()
        .endsWith("@deleted.invalid") ??
      false;

    if (!deleted) {
      order.status = "paid";
    }

    order.paid_at = PAID_AT;

    order.provider_ref =
      String(paymentIntentId);

    financialUpdates++;

    return [{ id: order.id }];
  }

  sqlErrors.push(
    "Unexpected database operation."
  );

  throw new Error(
    "Unexpected database operation."
  );
}

// --------------------------------------------------
// STRIPE HTTP INTERCEPTION
// --------------------------------------------------

function stripeGet(
  path: string,
  body: object,
  status = 200
) {
  return nock(API_BASE, {
    reqheaders: {
      authorization:
        `Bearer ${SECRET_KEY}`,
    },
  })
    .get(path)
    .reply(status, body);
}

function mockSession(
  overrides: Record<string, unknown> = {}
) {
  return stripeGet(
    `/v1/checkout/sessions/${SESSION_ID}`,
    session(overrides)
  );
}

function mockIntent(
  overrides: Record<string, unknown> = {}
) {
  return stripeGet(
    `/v1/payment_intents/${INTENT_ID}`,
    intent(overrides)
  );
}

function mockCharge(
  overrides: Record<string, unknown> = {}
) {
  return stripeGet(
    `/v1/charges/${CHARGE_ID}`,
    charge(overrides)
  );
}

function mockSuccessfulPayment() {
  mockSession();
  mockIntent();
  mockCharge();
}

// --------------------------------------------------
// ASSERTION HELPERS
// --------------------------------------------------

function expectNoFinancialUpdate() {
  expect(financialUpdates).toBe(0);
  expect(operations).not.toContain("update");
}

async function expectWebhookResponse(
  response: Response,
  status: number,
  body?: Record<string, unknown>
) {
  expect(response.status).toBe(status);

  expect(
    response.headers.get("cache-control")
  ).toBe("no-store");

  expect(
    response.headers.get("referrer-policy")
  ).toBe("no-referrer");

  expect(
    response.headers.get(
      "x-content-type-options"
    )
  ).toBe("nosniff");

  const result = await response.json();

  if (body !== undefined) {
    expect(result).toEqual(body);
  }

  const serialized = JSON.stringify(result);

  expect(serialized).not.toContain(
    SECRET_KEY
  );

  expect(serialized).not.toContain(
    WEBHOOK_SECRET
  );

  expect(serialized).not.toContain(
    "customer@example.invalid"
  );

  return result;
}

// --------------------------------------------------
// TEST LIFECYCLE
// --------------------------------------------------

const onUnexpectedRequest = () => {
  unexpectedNetwork++;
};

beforeAll(() => {
  vi.stubEnv("NOCK_OFF", undefined);

  if (!nock.isActive()) {
    nock.activate();
  }

  nock.disableNetConnect();

  nock.emitter.on(
    "no match",
    onUnexpectedRequest
  );
});

beforeEach(async () => {
  configureEnvironment();

  order = makeOrder();

  operations = [];
  sqlErrors = [];

  unexpectedNetwork = 0;
  financialUpdates = 0;

  failSelect = false;
  failUpdate = false;
  duplicateRows = false;
  beforeUpdate = undefined;

  nock.cleanAll();

  vi.stubGlobal(
    "fetch",
    async () => {
      unexpectedNetwork++;

      throw new Error(
        "Unexpected fetch operation."
      );
    }
  );

  mocks.sql.mockReset();

  mocks.sql.mockImplementation(mockSql);

  mocks.sendEmail.mockReset();

  mocks.sendEmail.mockImplementation(
    async () => {
      throw new Error(
        "Email delivery is prohibited."
      );
    }
  );

  mocks.buildEmail.mockReset();

  const verification = await import(
    "@/lib/payments/stripe-verification"
  );

  confirmStripePayment =
    verification.confirmStripePayment;

  isStripeChargeId =
    verification.isStripeChargeId;

  const orders = await import(
    "@/lib/orders"
  );

  markStripeOrderPaid =
    orders.markStripeOrderPaid;

  const webhook = await import(
    "@/app/api/webhooks/stripe/route"
  );

  webhookPost = webhook.POST;
});

afterEach(() => {
  try {
    expect(unexpectedNetwork).toBe(0);

    expect(sqlErrors).toEqual([]);

    expect(nock.pendingMocks()).toEqual([]);

    expect(
      process.env.DATABASE_URL
    ).toBeUndefined();

    expect(
      mocks.sendEmail
    ).not.toHaveBeenCalled();

    expect(
      mocks.buildEmail
    ).not.toHaveBeenCalled();
  } finally {
    nock.cleanAll();

    vi.unstubAllGlobals();

    vi.unstubAllEnvs();
  }
});

afterAll(() => {
  nock.emitter.removeListener(
    "no match",
    onUnexpectedRequest
  );

  nock.cleanAll();

  nock.enableNetConnect();

  if (nock.isActive()) {
    nock.restore();
  }

  vi.unstubAllEnvs();
});

// --------------------------------------------------
// 1. VERIFICATION PREFLIGHT AND SUCCESS
// --------------------------------------------------

describe("Stripe verification preflight", () => {
  it("SV01 - Actual SDK and database confirmation", async () => {
    mockSuccessfulPayment();

    expect(
      await confirmStripePayment(
        SESSION_ID,
        INTENT_ID
      )
    ).toBe("paid");

    expect(operations).toEqual([
      "select",
      "update",
    ]);

    expect(financialUpdates).toBe(1);

    expect(order?.status).toBe("paid");

    expect(order?.paid_at).toBe(PAID_AT);

    expect(order?.provider_ref).toBe(
      INTENT_ID
    );
  });

  it("SV02 - Existing payment confirmed with launch flags disabled", async () => {
    expect(
      process.env.PREPAID_ENABLED
    ).toBe("false");

    expect(
      process.env.PREPAID_AE_ENABLED
    ).toBe("false");

    mockSuccessfulPayment();

    expect(
      await confirmStripePayment(
        SESSION_ID,
        INTENT_ID
      )
    ).toBe("paid");

    expect(financialUpdates).toBe(1);
  });

  it("SV03 - Optional customer email supported", async () => {
    order!.email = null;

    mockSuccessfulPayment();

    expect(
      await confirmStripePayment(
        SESSION_ID,
        INTENT_ID
      )
    ).toBe("paid");

    expect(financialUpdates).toBe(1);
  });

  it("SV04 - Expanded Stripe references supported", async () => {
    mockSession({
      payment_intent: {
        id: INTENT_ID,
      },
    });

    mockIntent({
      latest_charge: {
        id: CHARGE_ID,
      },
    });

    mockCharge({
      payment_intent: {
        id: INTENT_ID,
      },
    });

    expect(
      await confirmStripePayment(
        SESSION_ID,
        INTENT_ID
      )
    ).toBe("paid");
  });
});

// --------------------------------------------------
// 2. IDENTIFIERS AND SANDBOX PROTECTION
// --------------------------------------------------

describe("Stripe verification protection", () => {
  it("SV05 - Invalid Checkout Session rejected", async () => {
    expect(
      await confirmStripePayment(
        "cs_live_Invalid123",
        INTENT_ID
      )
    ).toBe("invalid");

    expect(operations).toEqual([]);
  });

  it("SV06 - Invalid Payment Intent rejected", async () => {
    expect(
      await confirmStripePayment(
        SESSION_ID,
        "invalid_intent"
      )
    ).toBe("invalid");

    expect(operations).toEqual([]);
  });

  it("SV07 - Charge identifiers validated", () => {
    expect(
      isStripeChargeId(CHARGE_ID)
    ).toBe(true);

    for (
      const value of [
        null,
        undefined,
        "",
        "ch_",
        "pi_Invalid123",
        "ch_invalid-id",
        "ch_" + "a".repeat(257),
      ]
    ) {
      expect(
        isStripeChargeId(value)
      ).toBe(false);
    }
  });

  it.each([
    ["SV08", "STRIPE_SANDBOX_ENABLED", "false"],
    ["SV09", "STRIPE_SANDBOX_ENABLED", undefined],
    ["SV10", "STRIPE_SANDBOX_ENABLED", "TRUE"],
    ["SV11", "VERCEL_ENV", "production"],
    ["SV12", "STRIPE_SECRET_KEY", "sk_live_fake2"],
    ["SV13", "STRIPE_SECRET_KEY", undefined],
  ] as const)(
    "%s - Invalid environment rejected",
    async (_id, key, value) => {
      vi.stubEnv(key, value);

      await expect(
        confirmStripePayment(
          SESSION_ID,
          INTENT_ID
        )
      ).rejects.toThrow();

      expect(operations).toEqual([]);
    }
  );
});

// --------------------------------------------------
// 3. LOCAL ORDER VALIDATION
// --------------------------------------------------

describe("Local Stripe order validation", () => {
  it("SV14 - Missing order returns not_found", async () => {
    order = null;

    expect(
      await confirmStripePayment(
        SESSION_ID,
        INTENT_ID
      )
    ).toBe("not_found");

    expectNoFinancialUpdate();
  });

  it("SV15 - Duplicate associations rejected", async () => {
    duplicateRows = true;

    await expect(
      confirmStripePayment(
        SESSION_ID,
        INTENT_ID
      )
    ).rejects.toThrow(
      "Duplicate Stripe order association."
    );

    expectNoFinancialUpdate();
  });

  const invalidOrders: [
    string,
    Partial<LocalOrder>
  ][] = [
    ["SV16 - Invalid internal ID", {
      id: "invalid",
    }],
    ["SV17 - Incorrect provider", {
      provider: "razorpay",
    }],
    ["SV18 - Incorrect session association", {
      provider_order_id: "cs_test_Other123",
    }],
    ["SV19 - Incorrect country", {
      country: "IN",
    }],
    ["SV20 - Incorrect currency", {
      currency: "INR",
    }],
    ["SV21 - Incorrect payment option", {
      payment_option: "unsupported",
    }],
    ["SV22 - Zero amount", {
      amount: 0,
    }],
    ["SV23 - Fractional amount", {
      amount: 1.5,
    }],
    ["SV24 - Negative amount", {
      amount: -1,
    }],
    ["SV25 - Unsafe integer amount", {
      amount: Number.MAX_SAFE_INTEGER + 1,
    }],
    ["SV26 - Paid without payment reference", {
      status: "paid",
      paid_at: PAID_AT,
    }],
    ["SV27 - Pending with existing payment reference", {
      provider_ref: INTENT_ID,
    }],
    ["SV28 - Pending with existing paid timestamp", {
      paid_at: PAID_AT,
    }],
    ["SV29 - Cancelled order", {
      status: "cancelled",
    }],
  ];

  it.each(invalidOrders)(
    "%s rejected",
    async (_name, overrides) => {
      order = makeOrder(overrides);

      expect(
        await confirmStripePayment(
          SESSION_ID,
          INTENT_ID
        )
      ).toBe("invalid");

      expectNoFinancialUpdate();
    }
  );
});

// --------------------------------------------------
// 4. CHECKOUT SESSION VALIDATION
// --------------------------------------------------

describe("Stripe Checkout Session validation", () => {
  const invalidSessions: [
    string,
    Record<string, unknown>
  ][] = [
    ["SV30 - Incorrect object", {
      object: "payment_intent",
    }],
    ["SV31 - Incorrect session ID", {
      id: "cs_test_Other123",
    }],
    ["SV32 - Live-mode session", {
      livemode: true,
    }],
    ["SV33 - Incorrect session mode", {
      mode: "subscription",
    }],
    ["SV34 - Incorrect currency", {
      currency: "usd",
    }],
    ["SV35 - Incorrect amount", {
      amount_total: 1,
    }],
    ["SV36 - Incorrect client reference", {
      client_reference_id: OTHER_ORDER_ID,
    }],
    ["SV37 - Missing metadata", {
      metadata: null,
    }],
    ["SV38 - Incorrect order metadata", {
      metadata: {
        ...metadata(),
        order_id: OTHER_ORDER_ID,
      },
    }],
    ["SV39 - Incorrect country metadata", {
      metadata: {
        ...metadata(),
        country: "IN",
      },
    }],
    ["SV40 - Incorrect currency metadata", {
      metadata: {
        ...metadata(),
        currency: "INR",
      },
    }],
    ["SV41 - Incorrect payment option metadata", {
      metadata: {
        ...metadata(),
        payment_option: "pay_after",
      },
    }],
    ["SV42 - Incorrect payment method", {
      payment_method_types: ["link"],
    }],
    ["SV43 - Additional payment methods", {
      payment_method_types: ["card", "link"],
    }],
    ["SV44 - Missing payment methods", {
      payment_method_types: null,
    }],
    ["SV45 - Incorrect Payment Intent association", {
      payment_intent: "pi_Other123",
    }],
    ["SV46 - Invalid Payment Intent association", {
      payment_intent: "invalid",
    }],
    ["SV47 - Expired session", {
      status: "expired",
    }],
    ["SV48 - Completed session without intent", {
      payment_intent: null,
    }],
    ["SV49 - No payment required", {
      payment_status: "no_payment_required",
    }],
  ];

  it.each(invalidSessions)(
    "%s rejected",
    async (_name, overrides) => {
      mockSession(overrides);

      expect(
        await confirmStripePayment(
          SESSION_ID,
          INTENT_ID
        )
      ).toBe("invalid");

      expectNoFinancialUpdate();
    }
  );

  it("SV50 - Open unpaid session remains pending", async () => {
    mockSession({
      status: "open",
      payment_status: "unpaid",
      payment_intent: null,
    });

    expect(
      await confirmStripePayment(
        SESSION_ID,
        INTENT_ID
      )
    ).toBe("pending");

    expectNoFinancialUpdate();
  });

  it("SV51 - Completed unpaid session remains pending", async () => {
    mockSession({
      payment_status: "unpaid",
    });

    expect(
      await confirmStripePayment(
        SESSION_ID,
        INTENT_ID
      )
    ).toBe("pending");

    expectNoFinancialUpdate();
  });
});

// --------------------------------------------------
// 5. PAYMENT INTENT VALIDATION
// --------------------------------------------------

describe("Stripe Payment Intent validation", () => {
  const invalidIntents: [
    string,
    Record<string, unknown>
  ][] = [
    ["SV52 - Incorrect object", {
      object: "charge",
    }],
    ["SV53 - Incorrect intent ID", {
      id: "pi_Other123",
    }],
    ["SV54 - Live-mode intent", {
      livemode: true,
    }],
    ["SV55 - Incorrect currency", {
      currency: "usd",
    }],
    ["SV56 - Incorrect amount", {
      amount: 1,
    }],
    ["SV57 - Incorrect received amount", {
      amount_received: 1,
    }],
    ["SV58 - Missing metadata", {
      metadata: null,
    }],
    ["SV59 - Incorrect order metadata", {
      metadata: {
        ...metadata(),
        order_id: OTHER_ORDER_ID,
      },
    }],
    ["SV60 - Incorrect country metadata", {
      metadata: {
        ...metadata(),
        country: "IN",
      },
    }],
    ["SV61 - Incorrect currency metadata", {
      metadata: {
        ...metadata(),
        currency: "INR",
      },
    }],
    ["SV62 - Incorrect payment option metadata", {
      metadata: {
        ...metadata(),
        payment_option: "pay_after",
      },
    }],
    ["SV63 - Cancelled intent", {
      status: "canceled",
    }],
    ["SV64 - Failed payment method", {
      status: "requires_payment_method",
    }],
    ["SV65 - Missing latest charge", {
      latest_charge: null,
    }],
    ["SV66 - Invalid latest charge", {
      latest_charge: "invalid",
    }],
  ];

  it.each(invalidIntents)(
    "%s rejected",
    async (_name, overrides) => {
      mockSession();
      mockIntent(overrides);

      expect(
        await confirmStripePayment(
          SESSION_ID,
          INTENT_ID
        )
      ).toBe("invalid");

      expectNoFinancialUpdate();
    }
  );

  it.each([
    ["SV67", "processing"],
    ["SV68", "requires_capture"],
    ["SV69", "requires_action"],
    ["SV70", "requires_confirmation"],
  ])(
    "%s - %s remains pending",
    async (_id, status) => {
      mockSession();

      mockIntent({ status });

      expect(
        await confirmStripePayment(
          SESSION_ID,
          INTENT_ID
        )
      ).toBe("pending");

      expectNoFinancialUpdate();
    }
  );
});

// --------------------------------------------------
// 6. CAPTURED CHARGE VALIDATION
// --------------------------------------------------

describe("Stripe captured Charge validation", () => {
  const invalidCharges: [
    string,
    Record<string, unknown>
  ][] = [
    ["SV71 - Incorrect object", {
      object: "payment_intent",
    }],
    ["SV72 - Incorrect charge ID", {
      id: "ch_Other123",
    }],
    ["SV73 - Live-mode charge", {
      livemode: true,
    }],
    ["SV74 - Incorrect intent association", {
      payment_intent: "pi_Other123",
    }],
    ["SV75 - Incorrect currency", {
      currency: "usd",
    }],
    ["SV76 - Incorrect amount", {
      amount: 1,
    }],
    ["SV77 - Partial capture", {
      amount_captured: 1,
    }],
    ["SV78 - Partial refund", {
      amount_refunded: 1,
    }],
    ["SV79 - Full refund", {
      amount_refunded: AMOUNT,
      refunded: true,
    }],
    ["SV80 - Refunded flag", {
      refunded: true,
    }],
    ["SV81 - Disputed payment", {
      disputed: true,
    }],
    ["SV82 - Failed charge", {
      status: "failed",
    }],
    ["SV83 - Unpaid charge", {
      paid: false,
    }],
    ["SV84 - Uncaptured charge", {
      captured: false,
    }],
    ["SV85 - Incorrect payment method", {
      payment_method_details: {
        type: "link",
      },
    }],
    ["SV86 - Missing payment method details", {
      payment_method_details: null,
    }],
  ];

  it.each(invalidCharges)(
    "%s rejected",
    async (_name, overrides) => {
      mockSession();
      mockIntent();
      mockCharge(overrides);

      expect(
        await confirmStripePayment(
          SESSION_ID,
          INTENT_ID
        )
      ).toBe("invalid");

      expectNoFinancialUpdate();
    }
  );
});

// --------------------------------------------------
// 7. GUARDED DATABASE CONFIRMATION
// --------------------------------------------------

describe("Stripe database confirmation", () => {
  function confirmation(
    overrides: Partial<{
      orderId: string;
      sessionId: string;
      paymentIntentId: string;
      amount: number;
    }> = {}
  ) {
    return {
      orderId: ORDER_ID,
      sessionId: SESSION_ID,
      paymentIntentId: INTENT_ID,
      amount: AMOUNT,
      ...overrides,
    };
  }

  it("SV87 - Guarded database confirmation succeeds", async () => {
    expect(
      await markStripeOrderPaid(
        confirmation()
      )
    ).toBe(true);

    expect(financialUpdates).toBe(1);
  });

  it("SV88 - Database confirmation is idempotent", async () => {
    expect(
      await markStripeOrderPaid(
        confirmation()
      )
    ).toBe(true);

    expect(
      await markStripeOrderPaid(
        confirmation()
      )
    ).toBe(false);

    expect(financialUpdates).toBe(1);
  });

  it("SV89 - Privacy-deleted order preserves service status", async () => {
    order!.email =
      "deleted-synthetic@deleted.invalid";

    mockSuccessfulPayment();

    expect(
      await confirmStripePayment(
        SESSION_ID,
        INTENT_ID
      )
    ).toBe("paid");

    expect(order?.status).toBe("pending");

    expect(order?.paid_at).toBe(PAID_AT);

    expect(order?.provider_ref).toBe(
      INTENT_ID
    );

    expect(financialUpdates).toBe(1);
  });

  it("SV90 - Changed amount prevents confirmation", async () => {
    mockSuccessfulPayment();

    beforeUpdate = () => {
      order!.amount = AMOUNT + 100;
    };

    expect(
      await confirmStripePayment(
        SESSION_ID,
        INTENT_ID
      )
    ).toBe("invalid");

    expect(financialUpdates).toBe(0);
  });

  it("SV91 - Invalid direct confirmation identifiers rejected", async () => {
    for (
      const overrides of [
        { orderId: "invalid" },
        { sessionId: "cs_live_Invalid" },
        { paymentIntentId: "invalid" },
      ]
    ) {
      await expect(
        markStripeOrderPaid(
          confirmation(overrides)
        )
      ).rejects.toThrow();
    }

    expect(operations).toEqual([]);
  });

  it("SV92 - Invalid direct confirmation amounts rejected", async () => {
    for (
      const amount of [
        0,
        -1,
        1.5,
        NaN,
        Infinity,
        Number.MAX_SAFE_INTEGER + 1,
      ]
    ) {
      await expect(
        markStripeOrderPaid(
          confirmation({ amount })
        )
      ).rejects.toThrow();
    }

    expect(operations).toEqual([]);
  });

  it("SV93 - Direct confirmation blocked in production", async () => {
    vi.stubEnv(
      "VERCEL_ENV",
      "production"
    );

    await expect(
      markStripeOrderPaid(
        confirmation()
      )
    ).rejects.toThrow();

    expect(operations).toEqual([]);
  });

  it("SV94 - Direct confirmation blocked without sandbox", async () => {
    vi.stubEnv(
      "STRIPE_SANDBOX_ENABLED",
      "false"
    );

    await expect(
      markStripeOrderPaid(
        confirmation()
      )
    ).rejects.toThrow();

    expect(operations).toEqual([]);
  });
});

// --------------------------------------------------
// 8. WEBHOOK AUTHENTICATION
// --------------------------------------------------

describe("Stripe webhook authentication", () => {
  it("SW01 - Valid signed webhook confirms payment", async () => {
    mockSuccessfulPayment();

    await expectWebhookResponse(
      await sendEvent(),
      200,
      {
        received: true,
        status: "paid",
      }
    );

    expect(financialUpdates).toBe(1);
  });

  it("SW02 - Missing signature rejected", async () => {
    const raw = JSON.stringify(event());

    await expectWebhookResponse(
      await webhookPost(
        webhookRequest(raw, null)
      ),
      400
    );

    expect(operations).toEqual([]);
  });

  it("SW03 - Incorrect signing secret rejected", async () => {
    const raw = JSON.stringify(event());

    await expectWebhookResponse(
      await webhookPost(
        webhookRequest(
          raw,
          sign(
            raw,
            Math.floor(Date.now() / 1000),
            "whsec_wrong_synthetic"
          )
        )
      ),
      400
    );

    expect(operations).toEqual([]);
  });

  it("SW04 - Modified webhook body rejected", async () => {
    const raw = JSON.stringify(event());

    await expectWebhookResponse(
      await webhookPost(
        webhookRequest(
          raw + " ",
          sign(raw)
        )
      ),
      400
    );

    expect(operations).toEqual([]);
  });

  it.each([
    ["SW05", -600],
    ["SW06", 600],
  ] as const)(
    "%s - Invalid signature timestamp rejected",
    async (_id, offset) => {
      const raw = JSON.stringify(event());

      const timestamp =
        Math.floor(Date.now() / 1000) +
        offset;

      await expectWebhookResponse(
        await webhookPost(
          webhookRequest(
            raw,
            sign(raw, timestamp)
          )
        ),
        400
      );

      expect(operations).toEqual([]);
    }
  );

  it("SW07 - Duplicate timestamp rejected", async () => {
    const raw = JSON.stringify(event());

    const signature =
      sign(raw) +
      `,t=${Math.floor(Date.now() / 1000)}`;

    await expectWebhookResponse(
      await webhookPost(
        webhookRequest(raw, signature)
      ),
      400
    );

    expect(operations).toEqual([]);
  });

  it("SW08 - Multiple v1 signatures supported", async () => {
    const raw = JSON.stringify(event());

    const signature =
      sign(raw) +
      ",v1=" +
      "0".repeat(64);

    mockSuccessfulPayment();

    await expectWebhookResponse(
      await webhookPost(
        webhookRequest(raw, signature)
      ),
      200
    );

    expect(financialUpdates).toBe(1);
  });

  it("SW09 - Malformed signature rejected", async () => {
    const raw = JSON.stringify(event());

    await expectWebhookResponse(
      await webhookPost(
        webhookRequest(
          raw,
          "t=123,v1=invalid"
        )
      ),
      400
    );

    expect(operations).toEqual([]);
  });

  it("SW10 - Oversized signature rejected", async () => {
    const raw = JSON.stringify(event());

    await expectWebhookResponse(
      await webhookPost(
        webhookRequest(
          raw,
          sign(raw) + ",x=" + "a".repeat(4096)
        )
      ),
      400
    );

    expect(operations).toEqual([]);
  });

  it("SW11 - Missing v1 signature rejected", async () => {
    const raw = JSON.stringify(event());

    await expectWebhookResponse(
      await webhookPost(
        webhookRequest(
          raw,
          `t=${Math.floor(Date.now() / 1000)}`
        )
      ),
      400
    );

    expect(operations).toEqual([]);
  });
});

// --------------------------------------------------
// 9. WEBHOOK REQUEST VALIDATION
// --------------------------------------------------

describe("Stripe webhook request validation", () => {
  it("SW12 - Unsupported content type rejected", async () => {
    const raw = JSON.stringify(event());

    await expectWebhookResponse(
      await webhookPost(
        webhookRequest(
          raw,
          sign(raw),
          "text/plain"
        )
      ),
      415
    );

    expect(operations).toEqual([]);
  });

  it("SW13 - Oversized declared body rejected", async () => {
    const raw = JSON.stringify(event());

    await expectWebhookResponse(
      await webhookPost(
        webhookRequest(
          raw,
          sign(raw),
          "application/json",
          String(256 * 1024 + 1)
        )
      ),
      413
    );

    expect(operations).toEqual([]);
  });

  it("SW14 - Oversized actual body rejected", async () => {
    const raw = "a".repeat(
      256 * 1024 + 1
    );

    await expectWebhookResponse(
      await webhookPost(
        webhookRequest(raw, sign(raw))
      ),
      413
    );

    expect(operations).toEqual([]);
  });

  it("SW15 - Invalid UTF-8 rejected", async () => {
    const bytes = Uint8Array.from([
      0xc3,
      0x28,
    ]);

    await expectWebhookResponse(
      await webhookPost(
        webhookRequest(
          bytes,
          sign("synthetic")
        )
      ),
      400
    );

    expect(operations).toEqual([]);
  });

  it("SW16 - Signed malformed JSON rejected", async () => {
    const raw = '{"invalid":';

    await expectWebhookResponse(
      await webhookPost(
        webhookRequest(raw, sign(raw))
      ),
      400
    );

    expect(operations).toEqual([]);
  });

  it("SW17 - Content length mismatch rejected", async () => {
    const raw = JSON.stringify(event());

    await expectWebhookResponse(
      await webhookPost(
        webhookRequest(
          raw,
          sign(raw),
          "application/json",
          "1"
        )
      ),
      400
    );

    expect(operations).toEqual([]);
  });

  it("SW18 - Empty request body rejected", async () => {
    const raw = "";

    await expectWebhookResponse(
      await webhookPost(
        webhookRequest(raw, sign(raw))
      ),
      400
    );

    expect(operations).toEqual([]);
  });
});

// --------------------------------------------------
// 10. WEBHOOK EVENT VALIDATION
// --------------------------------------------------

describe("Stripe webhook event validation", () => {
  const invalidEvents: [
    string,
    Record<string, unknown>
  ][] = [
    ["SW19 - Live event", {
      livemode: true,
    }],
    ["SW20 - Invalid event identifier", {
      id: "invalid",
    }],
    ["SW21 - Incorrect event object", {
      object: "charge",
    }],
    ["SW22 - Missing event data", {
      data: null,
    }],
    ["SW23 - Stripe Connect event", {
      account: "acct_Synthetic123",
    }],
    ["SW24 - Invalid event type", {
      type: "",
    }],
  ];

  it.each(invalidEvents)(
    "%s rejected",
    async (_name, overrides) => {
      await expectWebhookResponse(
        await sendEvent({}, overrides),
        400
      );

      expect(operations).toEqual([]);
    }
  );

  it("SW25 - Unrelated event acknowledged without payment update", async () => {
    await expectWebhookResponse(
      await sendEvent(
        {},
        {
          type: "payment_intent.created",
        }
      ),
      200,
      {
        received: true,
        ignored: true,
      }
    );

    expect(operations).toEqual([]);
  });

  const invalidWebhookSessions: [
    string,
    Record<string, unknown>
  ][] = [
    ["SW26 - Live session", {
      livemode: true,
    }],
    ["SW27 - Invalid session ID", {
      id: "cs_live_Invalid123",
    }],
    ["SW28 - Invalid session object", {
      object: "charge",
    }],
    ["SW29 - Invalid session mode", {
      mode: "subscription",
    }],
  ];

  it.each(invalidWebhookSessions)(
    "%s rejected",
    async (_name, overrides) => {
      await expectWebhookResponse(
        await sendEvent(overrides),
        400
      );

      expect(operations).toEqual([]);
    }
  );

  const unrelatedSessions: [
    string,
    Record<string, unknown>
  ][] = [
    ["SW30 - Missing metadata", {
      metadata: null,
    }],
    ["SW31 - Incorrect country", {
      metadata: {
        ...metadata(),
        country: "IN",
      },
    }],
    ["SW32 - Incorrect currency", {
      metadata: {
        ...metadata(),
        currency: "INR",
      },
    }],
    ["SW33 - Incorrect payment option", {
      metadata: {
        ...metadata(),
        payment_option: "unsupported",
      },
    }],
    ["SW34 - Incorrect client reference", {
      client_reference_id: OTHER_ORDER_ID,
    }],
  ];

  it.each(unrelatedSessions)(
    "%s ignored",
    async (_name, overrides) => {
      await expectWebhookResponse(
        await sendEvent(overrides),
        200,
        {
          received: true,
          ignored: true,
        }
      );

      expect(operations).toEqual([]);
    }
  );

  it("SW35 - Missing intent returns retryable response", async () => {
    await expectWebhookResponse(
      await sendEvent({
        payment_intent: null,
      }),
      503
    );

    expect(operations).toEqual([]);
  });

  it("SW36 - Expanded intent reference accepted", async () => {
    mockSuccessfulPayment();

    await expectWebhookResponse(
      await sendEvent({
        payment_intent: {
          id: INTENT_ID,
        },
      }),
      200
    );

    expect(financialUpdates).toBe(1);
  });

  it("SW37 - Async payment success event supported", async () => {
    mockSuccessfulPayment();

    await expectWebhookResponse(
      await sendEvent(
        {},
        {
          type:
            "checkout.session.async_payment_succeeded",
        }
      ),
      200
    );

    expect(financialUpdates).toBe(1);
  });

  it("SW38 - Webhook payment fields are not authoritative", async () => {
    mockSuccessfulPayment();

    await expectWebhookResponse(
      await sendEvent({
        amount_total: 1,
        payment_status: "unpaid",
      }),
      200
    );

    expect(financialUpdates).toBe(1);

    expect(order?.amount).toBe(AMOUNT);
  });

  it("SW39 - Signed event cannot override remote amount", async () => {
    mockSession({
      amount_total: 1,
    });

    await expectWebhookResponse(
      await sendEvent(),
      400
    );

    expectNoFinancialUpdate();
  });
});

// --------------------------------------------------
// 11. WEBHOOK FAILURE HANDLING
// --------------------------------------------------

describe("Stripe webhook failure handling", () => {
  it("SW40 - Missing order association remains retryable", async () => {
    order = null;

    await expectWebhookResponse(
      await sendEvent(),
      503,
      {
        error:
          "Order association unavailable.",
      }
    );

    expectNoFinancialUpdate();
  });

  it("SW41 - Pending remote payment remains retryable", async () => {
    mockSession({
      payment_status: "unpaid",
    });

    await expectWebhookResponse(
      await sendEvent(),
      503,
      {
        error:
          "Payment confirmation pending.",
      }
    );

    expectNoFinancialUpdate();
  });

  it("SW42 - Stripe API failure handled safely", async () => {
    stripeGet(
      `/v1/checkout/sessions/${SESSION_ID}`,
      {
        error: {
          type: "api_error",
          message:
            "Synthetic private provider error.",
        },
      },
      500
    );

    await expectWebhookResponse(
      await sendEvent(),
      503,
      {
        error:
          "Webhook processing unavailable.",
      }
    );

    expectNoFinancialUpdate();
  });

  it("SW43 - Database lookup failure handled safely", async () => {
    failSelect = true;

    await expectWebhookResponse(
      await sendEvent(),
      503
    );

    expectNoFinancialUpdate();
  });

  it("SW44 - Database update failure handled safely", async () => {
    failUpdate = true;

    mockSuccessfulPayment();

    await expectWebhookResponse(
      await sendEvent(),
      503
    );

    expect(financialUpdates).toBe(0);
  });

  it.each([
    ["SW45", "STRIPE_SANDBOX_ENABLED", "false"],
    ["SW46", "VERCEL_ENV", "production"],
    ["SW47", "STRIPE_SECRET_KEY", "sk_live_fake2"],
    ["SW48", "STRIPE_WEBHOOK_SECRET", undefined],
    ["SW49", "STRIPE_WEBHOOK_SECRET", "invalid"],
  ] as const)(
    "%s - Invalid webhook configuration rejected",
    async (_id, key, value) => {
      vi.stubEnv(key, value);

      await expectWebhookResponse(
        await sendEvent(),
        503
      );

      expect(operations).toEqual([]);
    }
  );
});