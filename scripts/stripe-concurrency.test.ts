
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

const SESSION_ID =
  "cs_test_ConcurrencySynthetic123";

const INTENT_ID =
  "pi_ConcurrencySynthetic123";

const OTHER_INTENT_ID =
  "pi_ConcurrencyCompeting456";

const CHARGE_ID =
  "ch_ConcurrencySynthetic123";

const SECRET_KEY =
  "sk_test_fake4";

const WEBHOOK_SECRET =
  "whsec_synthetic_concurrency_secret";

const API_BASE =
  "https://api.stripe.com";

const AMOUNT = 2500;

const PAID_AT =
  "2026-01-01T00:00:00.000Z";

const DELETED_EMAIL =
  "deleted-synthetic@deleted.invalid";

// --------------------------------------------------
// TYPES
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

type UpdateHook =
  () => void | Promise<void>;

// --------------------------------------------------
// TEST STATE
// --------------------------------------------------

let order: LocalOrder | null;

let financialUpdates: number;

let updateAttempts: number;

let selectAttempts: number;

let unexpectedNetwork: number;

let sqlErrors: string[];

let failUpdate: boolean;

let beforeUpdate:
  | UpdateHook
  | undefined;

// --------------------------------------------------
// APPLICATION FUNCTIONS
// --------------------------------------------------

let confirmStripePayment:
  typeof import(
    "@/lib/payments/stripe-verification"
  ).confirmStripePayment;

let markStripeOrderPaid:
  typeof import(
    "@/lib/orders"
  ).markStripeOrderPaid;

let webhookPost:
  typeof import(
    "@/app/api/webhooks/stripe/route"
  ).POST;

// --------------------------------------------------
// LOCAL ORDER FIXTURE
// --------------------------------------------------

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

// --------------------------------------------------
// CONTROLLED CONCURRENCY BARRIER
//
// Both requests must reach the database update
// before either request is allowed to proceed.
//
// A timeout prevents indefinite waiting if a
// request fails before reaching the barrier.
// --------------------------------------------------

function createBarrier(
  expectedParticipants: number,
  timeoutMs = 5000
) {
  if (
    !Number.isSafeInteger(
      expectedParticipants
    ) ||
    expectedParticipants < 2
  ) {
    throw new Error(
      "Invalid barrier participant count."
    );
  }

  let arrivals = 0;

  let release!: () => void;

  let rejectBarrier!:
    (error: Error) => void;

  let timer:
    | ReturnType<typeof setTimeout>
    | undefined;

  const gate = new Promise<void>(
    (resolve, reject) => {
      release = resolve;
      rejectBarrier = reject;
    }
  );

  async function wait(): Promise<void> {
    arrivals++;

    if (arrivals === 1) {
      timer = setTimeout(() => {
        rejectBarrier(
          new Error(
            "Concurrency barrier timed out."
          )
        );
      }, timeoutMs);
    }

    if (
      arrivals > expectedParticipants
    ) {
      throw new Error(
        "Unexpected barrier participant."
      );
    }

    if (
      arrivals === expectedParticipants
    ) {
      if (timer !== undefined) {
        clearTimeout(timer);
      }

      release();
    }

    await gate;
  }

  return {
    wait,

    get arrivals() {
      return arrivals;
    },
  };
}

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
// STRIPE HTTP INTERCEPTION
// --------------------------------------------------

function stripeGet(
  path: string,
  body: object,
  count = 1
) {
  return nock(API_BASE, {
    reqheaders: {
      authorization:
        `Bearer ${SECRET_KEY}`,
    },
  })
    .get(path)
    .times(count)
    .reply(200, body);
}

function mockSession(
  count = 1,
  overrides: Record<string, unknown> = {}
) {
  return stripeGet(
    `/v1/checkout/sessions/${SESSION_ID}`,
    session(overrides),
    count
  );
}

function mockSuccessfulPayment(
  count = 1
) {
  mockSession(count);

  stripeGet(
    `/v1/payment_intents/${INTENT_ID}`,
    intent(),
    count
  );

  stripeGet(
    `/v1/charges/${CHARGE_ID}`,
    charge(),
    count
  );
}

// --------------------------------------------------
// SYNTHETIC WEBHOOK EVENTS
// --------------------------------------------------

function createEvent(
  eventId =
    "evt_ConcurrencySynthetic123",

  eventType =
    "checkout.session.completed",

  sessionOverrides:
    Record<string, unknown> = {}
) {
  return {
    object: "event",
    id: eventId,
    type: eventType,
    livemode: false,

    created:
      Math.floor(Date.now() / 1000),

    data: {
      object: session(
        sessionOverrides
      ),
    },
  };
}

function sign(
  body: string
): string {
  const timestamp =
    Math.floor(Date.now() / 1000);

  const signature = createHmac(
    "sha256",
    WEBHOOK_SECRET
  )
    .update(
      `${timestamp}.${body}`,
      "utf8"
    )
    .digest("hex");

  return (
    `t=${timestamp},v1=${signature}`
  );
}

function webhookRequest(
  body: string,
  signature: string
): Request {
  return new Request(
    "https://posting-global.test/api/webhooks/stripe",
    {
      method: "POST",

      headers: {
        "content-type":
          "application/json",

        "stripe-signature":
          signature,
      },

      body,
    }
  );
}

async function sendEvent(
  eventId?: string,
  eventType?: string,

  sessionOverrides:
    Record<string, unknown> = {}
) {
  const body = JSON.stringify(
    createEvent(
      eventId,
      eventType,
      sessionOverrides
    )
  );

  return webhookPost(
    webhookRequest(
      body,
      sign(body)
    )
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
      "pk_test_synthetic_concurrency",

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
// SQL VALIDATION HELPERS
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

// --------------------------------------------------
// MOCK DATABASE
//
// The synchronization hook runs before the
// atomic check-and-update section.
//
// No asynchronous operation is allowed between
// the guarded predicates and the state mutation.
// --------------------------------------------------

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

  // Privacy-compatible table locking.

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

  // Report association locking.

  if (
    query ===
      "select r.id from public.reports r inner join public.orders o on o.report_id = r.id where o.id = ?::uuid for update of r" ||
    query ===
      "select rr.id from public.report_requests rr inner join public.orders o on o.report_request_id = rr.id where o.id = ?::uuid for update of rr"
  ) {
    requireSql(
      values.length === 1 &&
      values[0] === ORDER_ID,
      "Unexpected report association lock parameters."
    );

    return [];
  }

  // Direct-order report conversion lookup.
  // These concurrency fixtures have no ATS report association.

  if (
    query ===
    "select id, source, report_id, report_request_id from public.orders where id = ?::uuid for update"
  ) {
    requireSql(
      values.length === 1 &&
      values[0] === ORDER_ID,
      "Unexpected report conversion lookup parameters."
    );

    if (!order || order.id !== values[0]) {
      return [];
    }

    return [{
      id: order.id,
      source: "direct",
      report_id: null,
      report_request_id: null,
    }];
  }

  // ------------------------------------------------
  // Local Stripe order retrieval
  // ------------------------------------------------

  if (
    query.startsWith("select ") &&
    query.includes("from public.orders")
  ) {
    selectAttempts++;

    requireSql(query.includes("and payment_mode = ?"), "Missing stored payment mode lookup protection.");

    requireSql(
      query.includes(
        "where provider = 'stripe'"
      ),

      "Missing Stripe provider lookup."
    );

    requireSql(
      query.includes(
        "and provider_order_id = ?"
      ),

      "Missing Checkout Session lookup."
    );

    requireSql(
      query.includes("limit 2"),

      "Missing duplicate association protection."
    );

    requireSql(
      values.length === 2 && values[1] === "test" &&
      values[0] === SESSION_ID,

      "Unexpected order lookup parameters."
    );

    // Simulate actual SQL filtering.

    if (
      !order ||
      order.provider !== "stripe" ||
      order.provider_order_id !== values[0]
    ) {
      return [];
    }

    // Return a snapshot, not the mutable
    // database state object.

    return [{ ...order }];
  }

  // ------------------------------------------------
  // Atomic Stripe payment confirmation
  // ------------------------------------------------

  if (
    query.startsWith(
      "update public.orders"
    )
  ) {
    updateAttempts++;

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

      "paid_at = now()",

      "provider_ref = ?",

      "returning id",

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

    requireSql(
      typeof paymentIntentId === "string",

      "Invalid payment reference parameter."
    );

    if (failUpdate) {
      throw new Error(
        "Synthetic database update failure."
      );
    }

    // Allow deterministic overlapping requests
    // or simulated database changes.

    await beforeUpdate?.();

    // ----------------------------------------------
    // Begin simulated atomic operation.
    // Do not add an await inside this section.
    // ----------------------------------------------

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

    // End simulated atomic operation.
  }

  sqlErrors.push(
    "Unexpected database operation."
  );

  throw new Error(
    "Unexpected database operation."
  );
}

// --------------------------------------------------
// ASSERTION HELPERS
// --------------------------------------------------

function confirmation(
  paymentIntentId = INTENT_ID
) {
  return {
    orderId: ORDER_ID,
    sessionId: SESSION_ID,
    paymentIntentId,
    amount: AMOUNT,
  };
}

function expectSinglePayment(
  expectedStatus = "paid"
) {
  expect(financialUpdates).toBe(1);

  expect(order?.status).toBe(
    expectedStatus
  );

  expect(order?.paid_at).toBe(
    PAID_AT
  );

  expect(order?.provider_ref).toBe(
    INTENT_ID
  );

  expect(order?.amount).toBe(
    AMOUNT
  );
}

function expectUnpaidOrder() {
  expect(financialUpdates).toBe(0);

  expect(order?.paid_at).toBeNull();

  expect(order?.provider_ref).toBeNull();
}

async function expectWebhookResponse(
  response: Response,
  status: number,
  body: Record<string, unknown>
) {
  expect(response.status).toBe(status);

  expect(
    response.headers.get(
      "cache-control"
    )
  ).toBe("no-store");

  expect(
    response.headers.get(
      "referrer-policy"
    )
  ).toBe("no-referrer");

  expect(
    response.headers.get(
      "x-content-type-options"
    )
  ).toBe("nosniff");

  const result = await response.json();

  expect(result).toEqual(body);

  const serialized =
    JSON.stringify(result);

  expect(serialized).not.toContain(
    SECRET_KEY
  );

  expect(serialized).not.toContain(
    WEBHOOK_SECRET
  );

  expect(serialized).not.toContain(
    "customer@example.invalid"
  );
}

async function expectPaidWebhook(
  response: Response
) {
  await expectWebhookResponse(
    response,
    200,
    {
      received: true,
      status: "paid",
    }
  );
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

  financialUpdates = 0;

  updateAttempts = 0;

  selectAttempts = 0;

  unexpectedNetwork = 0;

  sqlErrors = [];

  failUpdate = false;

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

  mocks.sql.mockImplementation(
    mockSql
  );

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
    expect(
      unexpectedNetwork
    ).toBe(0);

    expect(
      sqlErrors
    ).toEqual([]);

    expect(
      nock.pendingMocks()
    ).toEqual([]);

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
// 1. DUPLICATE WEBHOOK DELIVERY
// --------------------------------------------------

describe(
  "Stripe duplicate webhook protection",
  () => {
    it(
      "CC01 - Repeated identical signed webhook records payment once",
      async () => {
        const body = JSON.stringify(
          createEvent()
        );

        const signature = sign(body);

        mockSuccessfulPayment();

        const first = await webhookPost(
          webhookRequest(
            body,
            signature
          )
        );

        await expectPaidWebhook(first);

        const second = await webhookPost(
          webhookRequest(
            body,
            signature
          )
        );

        await expectPaidWebhook(second);

        expectSinglePayment();

        expect(updateAttempts).toBe(1);

        expect(selectAttempts).toBe(2);
      }
    );

    it(
      "CC02 - Different event IDs and types for the same payment are idempotent",
      async () => {
        mockSuccessfulPayment();

        await expectPaidWebhook(
          await sendEvent(
            "evt_ConcurrencyFirst123",

            "checkout.session.completed"
          )
        );

        await expectPaidWebhook(
          await sendEvent(
            "evt_ConcurrencySecond456",

            "checkout.session.async_payment_succeeded"
          )
        );

        expectSinglePayment();

        expect(updateAttempts).toBe(1);

        expect(selectAttempts).toBe(2);
      }
    );
  }
);

// --------------------------------------------------
// 2. CONCURRENT PAYMENT CONFIRMATION
// --------------------------------------------------

describe(
  "Stripe concurrent payment confirmation",
  () => {
    it(
      "CC03 - Simultaneous duplicate webhooks record payment once",
      async () => {
        const barrier =
          createBarrier(2);

        beforeUpdate = barrier.wait;

        mockSuccessfulPayment(2);

        const body = JSON.stringify(
          createEvent()
        );

        const signature = sign(body);

        const responses =
          await Promise.all([
            webhookPost(
              webhookRequest(
                body,
                signature
              )
            ),

            webhookPost(
              webhookRequest(
                body,
                signature
              )
            ),
          ]);

        for (
          const response of responses
        ) {
          await expectPaidWebhook(
            response
          );
        }

        expect(
          barrier.arrivals
        ).toBe(2);

        expect(updateAttempts).toBe(2);

        expect(selectAttempts).toBe(3);

        expectSinglePayment();
      }
    );

    it(
      "CC04 - Concurrent direct verification returns paid and already_paid",
      async () => {
        const barrier =
          createBarrier(2);

        beforeUpdate = barrier.wait;

        mockSuccessfulPayment(2);

        const results =
          await Promise.all([
            confirmStripePayment(
              SESSION_ID,
              INTENT_ID
            ),

            confirmStripePayment(
              SESSION_ID,
              INTENT_ID
            ),
          ]);

        expect(
          [...results].sort()
        ).toEqual([
          "already_paid",
          "paid",
        ]);

        expect(
          barrier.arrivals
        ).toBe(2);

        expect(updateAttempts).toBe(2);

        expect(selectAttempts).toBe(3);

        expectSinglePayment();
      }
    );

    it(
      "CC05 - Competing payment references cannot overwrite the first confirmation",
      async () => {
        const barrier =
          createBarrier(2);

        beforeUpdate = barrier.wait;

        const results =
          await Promise.all([
            markStripeOrderPaid(
              confirmation(INTENT_ID)
            ),

            markStripeOrderPaid(
              confirmation(
                OTHER_INTENT_ID
              )
            ),
          ]);

        expect(
          results.filter(
            (value) => value === true
          )
        ).toHaveLength(1);

        expect(
          results.filter(
            (value) => value === false
          )
        ).toHaveLength(1);

        const winningIntent =
          results[0]
            ? INTENT_ID
            : OTHER_INTENT_ID;

        const losingIntent =
          results[0]
            ? OTHER_INTENT_ID
            : INTENT_ID;

        expect(
          barrier.arrivals
        ).toBe(2);

        expect(updateAttempts).toBe(2);

        expect(financialUpdates).toBe(1);

        expect(order?.provider_ref).toBe(
          winningIntent
        );

        expect(order?.paid_at).toBe(
          PAID_AT
        );

        expect(order?.status).toBe(
          "paid"
        );

        // A competing reference cannot
        // be treated as already paid.

        expect(
          await confirmStripePayment(
            SESSION_ID,
            losingIntent
          )
        ).toBe("invalid");

        expect(
          await confirmStripePayment(
            SESSION_ID,
            winningIntent
          )
        ).toBe("already_paid");

        expect(financialUpdates).toBe(1);

        expect(order?.provider_ref).toBe(
          winningIntent
        );
      }
    );
  }
);

// --------------------------------------------------
// 3. ORDER ASSOCIATION CHANGES DURING VERIFICATION
// --------------------------------------------------

describe(
  "Stripe concurrent order mutation protection",
  () => {
    const mutations: [
      string,
      Partial<LocalOrder>
    ][] = [
      [
        "CC06 - Changed amount",
        {
          amount: AMOUNT + 100,
        },
      ],

      [
        "CC07 - Changed provider",
        {
          provider: "razorpay",
        },
      ],

      [
        "CC08 - Changed Checkout Session",
        {
          provider_order_id:
            "cs_test_ChangedSession456",
        },
      ],

      [
        "CC09 - Changed country",
        {
          country: "IN",
        },
      ],

      [
        "CC10 - Changed currency",
        {
          currency: "INR",
        },
      ],

      [
        "CC11 - Changed payment option",
        {
          payment_option: "pay_after",
        },
      ],
    ];

    it.each(mutations)(
      "%s prevents payment confirmation",
      async (_name, changes) => {
        mockSuccessfulPayment();

        beforeUpdate = () => {
          if (!order) {
            throw new Error(
              "Missing synthetic order."
            );
          }

          Object.assign(
            order,
            changes
          );
        };

        const result =
          await confirmStripePayment(
            SESSION_ID,
            INTENT_ID
          );

        expect(result).toBe("invalid");

        expect(updateAttempts).toBe(1);

        expect(selectAttempts).toBe(2);

        expectUnpaidOrder();

        expect(order).toMatchObject(
          changes
        );
      }
    );

    it(
      "CC12 - Privacy deletion during verification preserves service status",
      async () => {
        mockSuccessfulPayment();

        beforeUpdate = () => {
          if (!order) {
            throw new Error(
              "Missing synthetic order."
            );
          }

          order.email =
            DELETED_EMAIL;
        };

        const result =
          await confirmStripePayment(
            SESSION_ID,
            INTENT_ID
          );

        expect(result).toBe("paid");

        expectSinglePayment(
          "pending"
        );

        expect(order?.email).toBe(
          DELETED_EMAIL
        );

        expect(updateAttempts).toBe(1);

        expect(selectAttempts).toBe(1);
      }
    );

    it(
      "CC13 - Order removed during verification cannot be recreated or confirmed",
      async () => {
        mockSuccessfulPayment();

        beforeUpdate = () => {
          order = null;
        };

        const result =
          await confirmStripePayment(
            SESSION_ID,
            INTENT_ID
          );

        expect(result).toBe("invalid");

        expect(order).toBeNull();

        expect(financialUpdates).toBe(0);

        expect(updateAttempts).toBe(1);

        expect(selectAttempts).toBe(2);
      }
    );
  }
);

// --------------------------------------------------
// 4. FAILURE RECOVERY AND PRIVACY IDEMPOTENCY
// --------------------------------------------------

describe(
  "Stripe retry and privacy idempotency",
  () => {
    it(
      "CC14 - Database failure followed by retry records payment once",
      async () => {
        const body = JSON.stringify(
          createEvent()
        );

        const signature = sign(body);

        failUpdate = true;

        mockSuccessfulPayment();

        const failed =
          await webhookPost(
            webhookRequest(
              body,
              signature
            )
          );

        await expectWebhookResponse(
          failed,
          503,
          {
            error:
              "Webhook processing unavailable.",
          }
        );

        expectUnpaidOrder();

        expect(updateAttempts).toBe(1);

        // Simulate database recovery.

        failUpdate = false;

        mockSuccessfulPayment();

        const retried =
          await webhookPost(
            webhookRequest(
              body,
              signature
            )
          );

        await expectPaidWebhook(
          retried
        );

        expectSinglePayment();

        expect(updateAttempts).toBe(2);

        // Another delivery must not
        // trigger a third update.

        const duplicate =
          await webhookPost(
            webhookRequest(
              body,
              signature
            )
          );

        await expectPaidWebhook(
          duplicate
        );

        expectSinglePayment();

        expect(updateAttempts).toBe(2);

        expect(selectAttempts).toBe(3);
      }
    );

    it(
      "CC15 - Concurrent confirmation of privacy-deleted order records payment once without reactivation",
      async () => {
        order = makeOrder({
          email: DELETED_EMAIL,
        });

        const barrier =
          createBarrier(2);

        beforeUpdate = barrier.wait;

        mockSuccessfulPayment(2);

        const results =
          await Promise.all([
            confirmStripePayment(
              SESSION_ID,
              INTENT_ID
            ),

            confirmStripePayment(
              SESSION_ID,
              INTENT_ID
            ),
          ]);

        expect(
          [...results].sort()
        ).toEqual([
          "already_paid",
          "paid",
        ]);

        expect(
          barrier.arrivals
        ).toBe(2);

        expectSinglePayment(
          "pending"
        );

        expect(order?.email).toBe(
          DELETED_EMAIL
        );

        expect(updateAttempts).toBe(2);

        expect(selectAttempts).toBe(3);

        // Subsequent signed webhook must
        // acknowledge the recorded payment
        // without reactivating the order.

        await expectPaidWebhook(
          await sendEvent(
            "evt_PrivacyDuplicate123"
          )
        );

        expectSinglePayment(
          "pending"
        );

        expect(updateAttempts).toBe(2);

        expect(selectAttempts).toBe(4);
      }
    );
  }
);
