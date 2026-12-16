
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import nock from "nock";

import type {
  StripeRecoveryOrder,
} from "@/lib/payments/stripe-recovery";

// --------------------------------------------------
// MOCK DATABASE AND PAYMENT CONFIRMATION
// --------------------------------------------------

const mocks = vi.hoisted(() => ({
  sql: vi.fn(),
  confirmStripePayment: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: () => mocks.sql,
}));

vi.mock(
  "@/lib/payments/stripe-verification",
  () => ({
    confirmStripePayment:
      mocks.confirmStripePayment,
  })
);

// --------------------------------------------------
// SYNTHETIC TEST DATA
// --------------------------------------------------

const ORDER_ID =
  "11111111-1111-4111-8111-111111111111";

const OTHER_ORDER_ID =
  "22222222-2222-4222-8222-222222222222";

const TOKEN =
  "synthetic_recovery_token_123456789";

const OTHER_TOKEN =
  "synthetic_other_token_123456789";

const SESSION_ID =
  "cs_test_SyntheticRecovery123";

const OTHER_SESSION_ID =
  "cs_test_OtherRecovery123";

const INTENT_ID =
  "pi_SyntheticRecovery123";

const OTHER_INTENT_ID =
  "pi_OtherRecovery123";

const CHECKOUT_URL =
  `https://checkout.stripe.com/c/pay/${SESSION_ID}`;

const STRIPE_API =
  "https://api.stripe.com";

const AMOUNT = 2500;

const PAID_AT =
  "2026-01-01T00:00:00.000Z";

const METADATA = {
  order_id: ORDER_ID,
  country: "AE",
  currency: "AED",
  payment_option: "prepaid",
};

// --------------------------------------------------
// TEST TYPES
// --------------------------------------------------

type MockOrder =
  StripeRecoveryOrder & {
    email: string | null;
  };

type RemoteFields =
  Record<string, unknown>;

// --------------------------------------------------
// TEST STATE
// --------------------------------------------------

let order: MockOrder | null;

let duplicateRows = false;

let databaseReads = 0;

let beforeRead:
  | ((readNumber: number) => void)
  | undefined;

let databaseFailure = false;

let unexpectedRequests: string[];

let networkScopes: nock.Scope[];

let recoverStripePayment:
  typeof import(
    "@/lib/payments/stripe-recovery"
  ).recoverStripePayment;

let isStripeRecoveryToken:
  typeof import(
    "@/lib/payments/stripe-recovery"
  ).isStripeRecoveryToken;

// --------------------------------------------------
// FIXTURE FACTORIES
// --------------------------------------------------

function createOrder(
  overrides: Partial<MockOrder> = {}
): MockOrder {
  return {
    id: ORDER_ID,
    token: TOKEN,
    provider: "stripe",
    payment_mode: "test",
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

function createSession(
  overrides: RemoteFields = {}
): RemoteFields {
  return {
    object: "checkout.session",
    id: SESSION_ID,
    livemode: false,
    mode: "payment",
    status: "open",
    payment_status: "unpaid",
    currency: "aed",
    amount_total: AMOUNT,
    client_reference_id: ORDER_ID,

    metadata: {
      ...METADATA,
    },

    payment_method_types: [
      "card",
    ],

    payment_intent: null,

    expires_at:
      Math.floor(Date.now() / 1000) +
      3600,

    url: CHECKOUT_URL,

    ...overrides,
  };
}

function createIntent(
  overrides: RemoteFields = {}
): RemoteFields {
  return {
    object: "payment_intent",
    id: INTENT_ID,
    livemode: false,
    currency: "aed",
    amount: AMOUNT,

    metadata: {
      ...METADATA,
    },

    amount_received: 0,
    amount_capturable: 0,

    status: "requires_payment_method",

    ...overrides,
  };
}

// --------------------------------------------------
// MOCK STRIPE NETWORK REQUESTS
//
// Only explicitly configured GET requests
// are allowed.
// --------------------------------------------------

function mockSession(
  overrides: RemoteFields = {}
): nock.Scope {
  const scope = nock(STRIPE_API)
    .get(
      `/v1/checkout/sessions/${SESSION_ID}`
    )
    .reply(
      200,
      createSession(overrides)
    );

  networkScopes.push(scope);

  return scope;
}

function mockIntent(
  overrides: RemoteFields = {}
): nock.Scope {
  const scope = nock(STRIPE_API)
    .get(
      `/v1/payment_intents/${INTENT_ID}`
    )
    .reply(
      200,
      createIntent(overrides)
    );

  networkScopes.push(scope);

  return scope;
}

function mockSessionFailure(): void {
  const scope = nock(STRIPE_API)
    .get(
      `/v1/checkout/sessions/${SESSION_ID}`
    )
    .reply(500, {
      error: {
        type: "api_error",
        message:
          "Synthetic Stripe API failure",
      },
    });

  networkScopes.push(scope);
}

function mockIntentFailure(): void {
  const scope = nock(STRIPE_API)
    .get(
      `/v1/payment_intents/${INTENT_ID}`
    )
    .reply(500, {
      error: {
        type: "api_error",
        message:
          "Synthetic Stripe API failure",
      },
    });

  networkScopes.push(scope);
}

// --------------------------------------------------
// DATABASE CONFIRMATION FIXTURE
// --------------------------------------------------

function recordPayment(
  paymentIntentId = INTENT_ID,
  status = "paid"
): void {
  if (!order) {
    throw new Error(
      "Synthetic order is unavailable."
    );
  }

  order = {
    ...order,
    status,
    paid_at: PAID_AT,
    provider_ref: paymentIntentId,
  };
}

function mockSuccessfulConfirmation(
  result: "paid" | "already_paid" =
    "paid"
): void {
  mocks.confirmStripePayment
    .mockImplementation(
      async (
        sessionId: string,
        paymentIntentId: string
      ) => {
        expect(sessionId).toBe(
          SESSION_ID
        );

        expect(paymentIntentId).toBe(
          INTENT_ID
        );

        recordPayment(
          paymentIntentId
        );

        return result;
      }
    );
}

// --------------------------------------------------
// ASSERTION HELPERS
// --------------------------------------------------

async function expectRecoveryStatus(
  status:
    | "paid"
    | "open"
    | "pending"
    | "expired"
    | "not_found"
    | "invalid"
): Promise<void> {
  const result =
    await recoverStripePayment(TOKEN);

  expect(result.status).toBe(status);

  if (status !== "open") {
    expect(result).not.toHaveProperty(
      "checkoutUrl"
    );

    expect(result).not.toHaveProperty(
      "sessionId"
    );
  }
}

function expectNoConfirmation(): void {
  expect(
    mocks.confirmStripePayment
  ).not.toHaveBeenCalled();
}

function expectNoDatabaseAccess(): void {
  expect(mocks.sql)
    .not.toHaveBeenCalled();

  expect(databaseReads).toBe(0);
}

// --------------------------------------------------
// UNEXPECTED NETWORK REQUEST TRACKING
// --------------------------------------------------

function onUnexpectedRequest(
  request: unknown
): void {
  const value =
    request as {
      method?: string;
      path?: string;
    };

  unexpectedRequests.push(
    `${value?.method ?? "UNKNOWN"} ${
      value?.path ?? "UNKNOWN"
    }`
  );
}

// --------------------------------------------------
// TEST ENVIRONMENT SETUP
// --------------------------------------------------

beforeEach(async () => {
  vi.clearAllMocks();

  vi.stubEnv(
    "NODE_ENV",
    "test"
  );

  vi.stubEnv(
    "VERCEL_ENV",
    "development"
  );

  vi.stubEnv(
    "SITE_URL",
    "https://posting-global.test"
  );

  vi.stubEnv(
    "DATABASE_URL",
    undefined
  );

  vi.stubEnv(
    "NOCK_OFF",
    undefined
  );

  vi.stubEnv(
    "STRIPE_SANDBOX_ENABLED",
    "true"
  );

  vi.stubEnv(
    "STRIPE_SECRET_KEY",
    "sk_test_fake6"
  );

  vi.stubEnv(
    "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
    "pk_test_synthetic_recovery"
  );

  vi.stubEnv(
    "STRIPE_WEBHOOK_SECRET",
    undefined
  );

  vi.stubEnv(
    "PAYMENT_PROVIDER",
    "razorpay"
  );

  vi.stubEnv(
    "RAZORPAY_SANDBOX_ENABLED",
    "false"
  );

  // Keep all launch flags disabled.
  //
  // Existing payment recovery must not
  // depend on new checkout availability.

  for (const flag of [
    "PREPAID_ENABLED",
    "PREPAID_IN_ENABLED",
    "PREPAID_AE_ENABLED",
    "PAY_AFTER_ENABLED",
    "PAY_AFTER_IN_ENABLED",
    "PAY_AFTER_AE_ENABLED",
    "PRIVACY_DELETE_ENABLED",
  ]) {
    vi.stubEnv(flag, "false");
  }

  order = createOrder();

  duplicateRows = false;

  databaseReads = 0;

  beforeRead = undefined;

  databaseFailure = false;

  unexpectedRequests = [];

  networkScopes = [];

  nock.cleanAll();

  nock.disableNetConnect();

  nock.emitter.on(
    "no match",
    onUnexpectedRequest
  );

  // Block accidental fetch-based requests.

  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      unexpectedRequests.push(
        "Unexpected fetch request"
      );

      throw new Error(
        "External fetch is blocked."
      );
    })
  );

  // ------------------------------------------------
  // Mock database reads.
  //
  // Validate the SQL security conditions.
  // Reject unexpected SQL operations.
  // ------------------------------------------------

  mocks.sql.mockImplementation(
    async (
      strings: TemplateStringsArray,
      ...values: unknown[]
    ) => {
      const query = strings
        .join("?")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();

      expect(query).toMatch(
        /^select\b/
      );

      expect(query).toContain(
        "from public.orders"
      );

      expect(query).toContain(
        "where token = ? and provider = 'stripe' and payment_mode = ?"
      );

      expect(query).toMatch(
        /email is null\s+or lower\(email\)\s+not like '%@deleted\.invalid'/
      );

      expect(query).toContain(
        "limit 2"
      );

      expect(values).toEqual([TOKEN, "test"]);

      databaseReads++;

      if (databaseFailure) {
        throw new Error(
          "Synthetic database failure"
        );
      }

      beforeRead?.(
        databaseReads
      );

      if (!order) {
        return [];
      }

      if (
        order.email
          ?.toLowerCase()
          .endsWith(
            "@deleted.invalid"
          )
      ) {
        return [];
      }

      const {
        email: _email,
        ...selectedOrder
      } = order;

      // Return independent snapshots.
      //
      // Deliberately allow mutated tokens
      // in fixtures to test defensive
      // service-side validation.

      if (duplicateRows) {
        return [
          { ...selectedOrder },
          { ...selectedOrder },
        ];
      }

      return [
        { ...selectedOrder },
      ];
    }
  );

  mocks.confirmStripePayment
    .mockReset();

  mocks.confirmStripePayment
    .mockImplementation(
      async () => {
        throw new Error(
          "Unexpected payment confirmation."
        );
      }
    );

  // Import after network isolation.

  const recovery = await import(
    "@/lib/payments/stripe-recovery"
  );

  recoverStripePayment =
    recovery.recoverStripePayment;

  isStripeRecoveryToken =
    recovery.isStripeRecoveryToken;
});

// --------------------------------------------------
// TEST CLEANUP
// --------------------------------------------------

afterEach(() => {
  try {
    expect(
      unexpectedRequests
    ).toEqual([]);

    for (const scope of networkScopes) {
      expect(
        scope.isDone(),
        scope.pendingMocks().join(", ")
      ).toBe(true);
    }
  } finally {
    nock.emitter.removeListener(
      "no match",
      onUnexpectedRequest
    );

    nock.abortPendingRequests();

    nock.cleanAll();

    nock.enableNetConnect();

    vi.unstubAllGlobals();

    vi.unstubAllEnvs();

    vi.restoreAllMocks();
  }
});

// --------------------------------------------------
// 1. TOKEN VALIDATION
// --------------------------------------------------

describe(
  "Stripe recovery token validation",
  () => {
    it(
      "SR01 - Valid private token accepted",
      () => {
        expect(
          isStripeRecoveryToken(TOKEN)
        ).toBe(true);
      }
    );

    it(
      "SR02 - Token length boundaries accepted",
      () => {
        expect(
          isStripeRecoveryToken(
            "a".repeat(20)
          )
        ).toBe(true);

        expect(
          isStripeRecoveryToken(
            "a".repeat(64)
          )
        ).toBe(true);
      }
    );

    it.each([
      ["SR03", ""],
      ["SR04", "a".repeat(19)],
      ["SR05", "a".repeat(65)],
      ["SR06", `${TOKEN}/`],
      ["SR07", `${TOKEN} `],
      ["SR08", `${TOKEN}?`],
      ["SR09", null],
      ["SR10", undefined],
      ["SR11", 12345],
      ["SR12", {}],
      ["SR13", [TOKEN]],
    ])(
      "%s - Invalid token rejected",
      (_id, value) => {
        expect(
          isStripeRecoveryToken(value)
        ).toBe(false);
      }
    );

    it(
      "SR14 - Invalid recovery token performs no database lookup",
      async () => {
        const result =
          await recoverStripePayment(
            "invalid"
          );

        expect(result).toEqual({
          status: "invalid",
        });

        expectNoDatabaseAccess();

        expectNoConfirmation();
      }
    );
  }
);

// --------------------------------------------------
// 2. SANDBOX AND CONFIGURATION PROTECTION
// --------------------------------------------------

describe(
  "Stripe recovery sandbox protection",
  () => {
    it.each([
      [
        "SR15",
        "STRIPE_SANDBOX_ENABLED",
        "false",
      ],
      [
        "SR16",
        "STRIPE_SANDBOX_ENABLED",
        undefined,
      ],
      [
        "SR17",
        "STRIPE_SANDBOX_ENABLED",
        "TRUE",
      ],
      [
        "SR18",
        "VERCEL_ENV",
        "production",
      ],
      [
        "SR19",
        "STRIPE_SECRET_KEY",
        "sk_live_fake2",
      ],
      [
        "SR20",
        "STRIPE_SECRET_KEY",
        undefined,
      ],
      [
        "SR21",
        "STRIPE_SECRET_KEY",
        "sk_test_",
      ],
      [
        "SR22",
        "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
        "pk_live_synthetic",
      ],
    ] as const)(
      "%s - Invalid environment rejected",
      async (_id, key, value) => {
        vi.stubEnv(key, value);

        await expect(
          recoverStripePayment(TOKEN)
        ).rejects.toThrow();

        expectNoDatabaseAccess();

        expectNoConfirmation();
      }
    );

    it(
      "SR23 - Recovery works without publishable key or webhook secret",
      async () => {
        vi.stubEnv(
          "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
          undefined
        );

        mockSession();

        await expectRecoveryStatus(
          "open"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR24 - Recovery remains available with launch flags disabled",
      async () => {
        mockSession();

        const result =
          await recoverStripePayment(
            TOKEN
          );

        expect(result).toEqual({
          status: "open",
          sessionId: SESSION_ID,
          checkoutUrl: CHECKOUT_URL,
        });

        expect(databaseReads).toBe(2);

        expectNoConfirmation();
      }
    );
  }
);

// --------------------------------------------------
// 3. LOCAL ORDER VALIDATION
// --------------------------------------------------

describe(
  "Stripe recovery local order validation",
  () => {
    it(
      "SR25 - Missing order returns not_found",
      async () => {
        order = null;

        await expectRecoveryStatus(
          "not_found"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR26 - Duplicate order association rejected",
      async () => {
        duplicateRows = true;

        await expect(
          recoverStripePayment(TOKEN)
        ).rejects.toThrow(
          "Duplicate private order association."
        );

        expectNoConfirmation();
      }
    );

    it.each([
      [
        "SR27",
        { id: "invalid" },
      ],
      [
        "SR28",
        { token: OTHER_TOKEN },
      ],
      [
        "SR29",
        { provider: "razorpay" },
      ],
      [
        "SR30",
        { country: "IN" },
      ],
      [
        "SR31",
        { currency: "INR" },
      ],
      [
        "SR32",
        { payment_option: "unsupported" },
      ],
      [
        "SR33",
        { amount: 0 },
      ],
      [
        "SR34",
        { amount: -1 },
      ],
      [
        "SR35",
        { amount: 25.5 },
      ],
      [
        "SR36",
        {
          amount:
            Number.MAX_SAFE_INTEGER + 1,
        },
      ],
      [
        "SR37",
        { status: "cancelled" },
      ],
      [
        "SR38",
        { status: "paid" },
      ],
      [
        "SR39",
        { paid_at: PAID_AT },
      ],
      [
        "SR40",
        { provider_ref: INTENT_ID },
      ],
      [
        "SR41",
        {
          provider_order_id:
            "cs_live_synthetic",
        },
      ],
      [
        "SR42",
        {
          provider_order_id:
            "invalid",
        },
      ],
    ] satisfies [
      string,
      Partial<MockOrder>
    ][])(
      "%s - Invalid local order rejected",
      async (_id, overrides) => {
        order = createOrder(overrides);

        await expectRecoveryStatus(
          "invalid"
        );

        expect(databaseReads).toBe(1);

        expectNoConfirmation();
      }
    );

    it(
      "SR43 - Missing session association remains pending",
      async () => {
        order = createOrder({
          provider_order_id: null,
        });

        await expectRecoveryStatus(
          "pending"
        );

        expect(databaseReads).toBe(1);

        expectNoConfirmation();
      }
    );

    it(
      "SR44 - Optional customer email supported",
      async () => {
        order = createOrder({
          email: null,
        });

        mockSession();

        await expectRecoveryStatus(
          "open"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR45 - Privacy-deleted order excluded",
      async () => {
        order = createOrder({
          email:
            "anonymous@deleted.invalid",
        });

        await expectRecoveryStatus(
          "not_found"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR46 - Privacy exclusion is case insensitive",
      async () => {
        order = createOrder({
          email:
            "anonymous@DELETED.INVALID",
        });

        await expectRecoveryStatus(
          "not_found"
        );

        expectNoConfirmation();
      }
    );
  }
);

// --------------------------------------------------
// 4. ALREADY CONFIRMED ORDERS
// --------------------------------------------------

describe(
  "Stripe recovery recorded payments",
  () => {
    it.each([
      ["SR47", "paid"],
      ["SR48", "submitted"],
      ["SR49", "in_progress"],
      ["SR50", "delivered"],
    ])(
      "%s - Existing confirmed order recognized",
      async (_id, status) => {
        recordPayment(
          INTENT_ID,
          status
        );

        const result =
          await recoverStripePayment(
            TOKEN
          );

        expect(result).toEqual({
          status: "paid",
          orderStatus: status,
        });

        expect(databaseReads).toBe(1);

        expectNoConfirmation();
      }
    );

    it(
      "SR51 - Recorded payment without intent rejected",
      async () => {
        order = createOrder({
          status: "paid",
          paid_at: PAID_AT,
          provider_ref: null,
        });

        await expectRecoveryStatus(
          "invalid"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR52 - Recorded payment without session rejected",
      async () => {
        order = createOrder({
          status: "paid",
          paid_at: PAID_AT,
          provider_ref: INTENT_ID,
          provider_order_id: null,
        });

        await expectRecoveryStatus(
          "invalid"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR53 - Recorded payment without paid timestamp rejected",
      async () => {
        order = createOrder({
          status: "paid",
          provider_ref: INTENT_ID,
          paid_at: null,
        });

        await expectRecoveryStatus(
          "invalid"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR54 - Deleted confirmed order cannot be recovered",
      async () => {
        recordPayment();

        order!.email =
          "anonymous@deleted.invalid";

        await expectRecoveryStatus(
          "not_found"
        );

        expectNoConfirmation();
      }
    );
  }
);

// --------------------------------------------------
// 5. STRIPE CHECKOUT SESSION VALIDATION
// --------------------------------------------------

describe(
  "Stripe recovery session validation",
  () => {
    it.each([
      [
        "SR55",
        { object: "payment_intent" },
      ],
      [
        "SR56",
        { id: OTHER_SESSION_ID },
      ],
      [
        "SR57",
        { id: "cs_live_synthetic" },
      ],
      [
        "SR58",
        { livemode: true },
      ],
      [
        "SR59",
        { mode: "subscription" },
      ],
      [
        "SR60",
        { currency: "usd" },
      ],
      [
        "SR61",
        { amount_total: AMOUNT + 1 },
      ],
      [
        "SR62",
        {
          client_reference_id:
            OTHER_ORDER_ID,
        },
      ],
      [
        "SR63",
        { metadata: null },
      ],
      [
        "SR64",
        { metadata: [] },
      ],
      [
        "SR65",
        {
          metadata: {
            ...METADATA,
            order_id: OTHER_ORDER_ID,
          },
        },
      ],
      [
        "SR66",
        {
          metadata: {
            ...METADATA,
            country: "IN",
          },
        },
      ],
      [
        "SR67",
        {
          metadata: {
            ...METADATA,
            currency: "INR",
          },
        },
      ],
      [
        "SR68",
        {
          metadata: {
            ...METADATA,
            payment_option: "pay_after",
          },
        },
      ],
      [
        "SR69",
        {
          payment_method_types: [
            "us_bank_account",
          ],
        },
      ],
      [
        "SR70",
        {
          payment_method_types: [
            "card",
            "link",
          ],
        },
      ],
      [
        "SR71",
        {
          payment_method_types: [],
        },
      ],
      [
        "SR72",
        {
          payment_method_types: null,
        },
      ],
      [
        "SR73",
        {
          payment_intent: "invalid",
        },
      ],
      [
        "SR74",
        {
          payment_intent: {
            id: "invalid",
          },
        },
      ],
      [
        "SR75",
        {
          payment_intent: [],
        },
      ],
      [
        "SR76",
        {
          payment_status:
            "no_payment_required",
        },
      ],
      [
        "SR77",
        { status: "unknown" },
      ],
      [
        "SR78",
        { status: null },
      ],
      [
        "SR79",
        {
          status: "open",
          payment_status: "paid",
        },
      ],
    ] satisfies [
      string,
      RemoteFields
    ][])(
      "%s - Invalid remote session rejected",
      async (_id, overrides) => {
        mockSession(overrides);

        await expectRecoveryStatus(
          "invalid"
        );

        expectNoConfirmation();
      }
    );
  }
);

// --------------------------------------------------
// 6. EXISTING OPEN SESSION RECOVERY
// --------------------------------------------------

describe(
  "Stripe recovery open sessions",
  () => {
    it(
      "SR80 - Open unpaid session without intent can be resumed",
      async () => {
        mockSession();

        const result =
          await recoverStripePayment(
            TOKEN
          );

        expect(result).toEqual({
          status: "open",
          sessionId: SESSION_ID,
          checkoutUrl: CHECKOUT_URL,
        });

        expect(databaseReads).toBe(2);

        expectNoConfirmation();
      }
    );

    it(
      "SR81 - Intent requiring payment method can be resumed",
      async () => {
        mockSession({
          payment_intent: INTENT_ID,
        });

        mockIntent();

        await expectRecoveryStatus(
          "open"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR82 - Expanded intent reference supported",
      async () => {
        mockSession({
          payment_intent: {
            id: INTENT_ID,
          },
        });

        mockIntent();

        await expectRecoveryStatus(
          "open"
        );

        expectNoConfirmation();
      }
    );

    it.each([
      ["SR83", 0],
      ["SR84", -1],
      ["SR85", 123.5],
      ["SR86", null],
      ["SR87", "invalid"],
      [
        "SR88",
        Number.MAX_SAFE_INTEGER + 1,
      ],
    ])(
      "%s - Invalid expiry rejected",
      async (_id, expiresAt) => {
        mockSession({
          expires_at: expiresAt,
        });

        await expectRecoveryStatus(
          "invalid"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR89 - Open session past expiry cannot be resumed",
      async () => {
        mockSession({
          expires_at:
            Math.floor(
              Date.now() / 1000
            ) - 60,
        });

        await expectRecoveryStatus(
          "expired"
        );

        expectNoConfirmation();
      }
    );

    it.each([
      ["SR90", null],
      ["SR91", ""],
      [
        "SR92",
        "http://checkout.stripe.com/c/pay/test",
      ],
      [
        "SR93",
        "https://evil.example/c/pay/test",
      ],
      [
        "SR94",
        "https://checkout.stripe.com.evil.example/c/pay/test",
      ],
      [
        "SR95",
        "https://checkout.stripe.com:8443/c/pay/test",
      ],
      [
        "SR96",
        "https://user@checkout.stripe.com/c/pay/test",
      ],
      [
        "SR97",
        "https://checkout.stripe.com/invalid",
      ],
      [
        "SR98",
        "javascript:alert(1)",
      ],
      [
        "SR99",
        "https://checkout.stripe.com/c/pay/" +
          "a".repeat(8192),
      ],
    ])(
      "%s - Unsafe checkout URL rejected",
      async (_id, url) => {
        mockSession({ url });

        await expectRecoveryStatus(
          "invalid"
        );

        expectNoConfirmation();
      }
    );
  }
);

// --------------------------------------------------
// 7. PAYMENT INTENT VALIDATION
// --------------------------------------------------

describe(
  "Stripe recovery intent validation",
  () => {
    it.each([
      [
        "SR100",
        { object: "charge" },
      ],
      [
        "SR101",
        { id: OTHER_INTENT_ID },
      ],
      [
        "SR102",
        { livemode: true },
      ],
      [
        "SR103",
        { currency: "usd" },
      ],
      [
        "SR104",
        { amount: AMOUNT + 1 },
      ],
      [
        "SR105",
        { metadata: null },
      ],
      [
        "SR106",
        {
          metadata: {
            ...METADATA,
            order_id: OTHER_ORDER_ID,
          },
        },
      ],
      [
        "SR107",
        {
          metadata: {
            ...METADATA,
            country: "IN",
          },
        },
      ],
      [
        "SR108",
        {
          metadata: {
            ...METADATA,
            currency: "INR",
          },
        },
      ],
      [
        "SR109",
        {
          metadata: {
            ...METADATA,
            payment_option: "pay_after",
          },
        },
      ],
      [
        "SR110",
        { amount_received: -1 },
      ],
      [
        "SR111",
        { amount_received: 0.5 },
      ],
      [
        "SR112",
        { amount_received: null },
      ],
      [
        "SR113",
        { amount_capturable: -1 },
      ],
      [
        "SR114",
        { amount_capturable: 0.5 },
      ],
      [
        "SR115",
        { amount_capturable: null },
      ],
      [
        "SR116",
        { status: "canceled" },
      ],
      [
        "SR117",
        { status: "unknown" },
      ],
      [
        "SR118",
        {
          amount_received:
            Number.MAX_SAFE_INTEGER + 1,
        },
      ],
      [
        "SR119",
        {
          amount_capturable:
            Number.MAX_SAFE_INTEGER + 1,
        },
      ],
    ] satisfies [
      string,
      RemoteFields
    ][])(
      "%s - Invalid payment intent rejected",
      async (_id, overrides) => {
        mockSession({
          payment_intent: INTENT_ID,
        });

        mockIntent(overrides);

        await expectRecoveryStatus(
          "invalid"
        );

        expectNoConfirmation();
      }
    );
  }
);

// --------------------------------------------------
// 8. UNSAFE RETRY PREVENTION
// --------------------------------------------------

describe(
  "Stripe recovery processing protection",
  () => {
    it.each([
      ["SR120", "succeeded"],
      ["SR121", "processing"],
      ["SR122", "requires_capture"],
      ["SR123", "requires_action"],
      [
        "SR124",
        "requires_confirmation",
      ],
    ])(
      "%s - Active intent prevents checkout resume",
      async (_id, status) => {
        mockSession({
          payment_intent: INTENT_ID,
        });

        mockIntent({ status });

        await expectRecoveryStatus(
          "pending"
        );

        expect(databaseReads).toBe(2);

        expectNoConfirmation();
      }
    );

    it(
      "SR125 - Received funds prevent retry",
      async () => {
        mockSession({
          payment_intent: INTENT_ID,
        });

        mockIntent({
          amount_received: 100,
        });

        await expectRecoveryStatus(
          "pending"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR126 - Capturable funds prevent retry",
      async () => {
        mockSession({
          payment_intent: INTENT_ID,
        });

        mockIntent({
          amount_capturable: AMOUNT,
        });

        await expectRecoveryStatus(
          "pending"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR127 - Complete unpaid session remains pending",
      async () => {
        mockSession({
          status: "complete",
        });

        await expectRecoveryStatus(
          "pending"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR128 - Complete unpaid session with intent remains pending",
      async () => {
        mockSession({
          status: "complete",
          payment_intent: INTENT_ID,
        });

        mockIntent();

        await expectRecoveryStatus(
          "pending"
        );

        expectNoConfirmation();
      }
    );
  }
);

// --------------------------------------------------
// 9. EXPIRED SESSION PROTECTION
// --------------------------------------------------

describe(
  "Stripe recovery expired sessions",
  () => {
    it(
      "SR129 - Expired session does not create replacement",
      async () => {
        mockSession({
          status: "expired",
          url: null,
        });

        await expectRecoveryStatus(
          "expired"
        );

        expectNoConfirmation();
      }
    );

    it.each([
      ["SR130", "canceled"],
      [
        "SR131",
        "requires_payment_method",
      ],
    ])(
      "%s - Expired session with inactive intent remains expired",
      async (_id, status) => {
        mockSession({
          status: "expired",
          payment_intent: INTENT_ID,
          url: null,
        });

        mockIntent({ status });

        await expectRecoveryStatus(
          "expired"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR132 - Expired session with processing intent remains pending",
      async () => {
        mockSession({
          status: "expired",
          payment_intent: INTENT_ID,
        });

        mockIntent({
          status: "processing",
        });

        await expectRecoveryStatus(
          "pending"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR133 - Expired session with unknown intent state rejected",
      async () => {
        mockSession({
          status: "expired",
          payment_intent: INTENT_ID,
        });

        mockIntent({
          status: "unknown",
        });

        await expectRecoveryStatus(
          "invalid"
        );

        expectNoConfirmation();
      }
    );
  }
);

// --------------------------------------------------
// 10. AUTHORITATIVE PAYMENT CONFIRMATION
// --------------------------------------------------

describe(
  "Stripe recovery confirmation delegation",
  () => {
    it.each([
      ["SR134", "paid"],
      ["SR135", "already_paid"],
    ] as const)(
      "%s - Verified payment recovered",
      async (_id, status) => {
        mockSession({
          status: "complete",
          payment_status: "paid",
          payment_intent: INTENT_ID,
          url: null,
        });

        mockSuccessfulConfirmation(
          status
        );

        const result =
          await recoverStripePayment(
            TOKEN
          );

        expect(result).toEqual({
          status: "paid",
          orderStatus: "paid",
        });

        expect(
          mocks.confirmStripePayment
        ).toHaveBeenCalledTimes(1);

        expect(
          mocks.confirmStripePayment
        ).toHaveBeenCalledWith(
          SESSION_ID,
          INTENT_ID
        );

        expect(databaseReads).toBe(3);
      }
    );

    it(
      "SR136 - Complete paid session requires valid intent",
      async () => {
        mockSession({
          status: "complete",
          payment_status: "paid",
          payment_intent: null,
        });

        await expectRecoveryStatus(
          "invalid"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR137 - Expanded paid intent reference supported",
      async () => {
        mockSession({
          status: "complete",
          payment_status: "paid",
          payment_intent: {
            id: INTENT_ID,
          },
        });

        mockSuccessfulConfirmation();

        await expectRecoveryStatus(
          "paid"
        );

        expect(
          mocks.confirmStripePayment
        ).toHaveBeenCalledWith(
          SESSION_ID,
          INTENT_ID
        );
      }
    );

    it(
      "SR138 - Verification pending remains pending",
      async () => {
        mockSession({
          status: "complete",
          payment_status: "paid",
          payment_intent: INTENT_ID,
        });

        mocks.confirmStripePayment
          .mockResolvedValue(
            "pending"
          );

        await expectRecoveryStatus(
          "pending"
        );

        expect(databaseReads).toBe(2);
      }
    );

    it.each([
      ["SR139", "invalid"],
      ["SR140", "not_found"],
    ])(
      "%s - Unverified payment cannot become confirmed",
      async (_id, result) => {
        mockSession({
          status: "complete",
          payment_status: "paid",
          payment_intent: INTENT_ID,
        });

        mocks.confirmStripePayment
          .mockResolvedValue(result);

        await expectRecoveryStatus(
          "invalid"
        );
      }
    );

    it(
      "SR141 - Confirmation result without database update rejected",
      async () => {
        mockSession({
          status: "complete",
          payment_status: "paid",
          payment_intent: INTENT_ID,
        });

        mocks.confirmStripePayment
          .mockResolvedValue("paid");

        await expectRecoveryStatus(
          "invalid"
        );
      }
    );

    it(
      "SR142 - Recorded intent must match verified intent",
      async () => {
        mockSession({
          status: "complete",
          payment_status: "paid",
          payment_intent: INTENT_ID,
        });

        mocks.confirmStripePayment
          .mockImplementation(
            async () => {
              recordPayment(
                OTHER_INTENT_ID
              );

              return "paid";
            }
          );

        await expectRecoveryStatus(
          "invalid"
        );
      }
    );
  }
);

// --------------------------------------------------
// 11. CONCURRENT ORDER MUTATION PROTECTION
// --------------------------------------------------

describe(
  "Stripe recovery order revalidation",
  () => {
    it.each([
      [
        "SR143",
        { id: OTHER_ORDER_ID },
      ],
      [
        "SR144",
        { token: OTHER_TOKEN },
      ],
      [
        "SR145",
        { provider: "razorpay" },
      ],
      [
        "SR146",
        {
          provider_order_id:
            OTHER_SESSION_ID,
        },
      ],
      [
        "SR147",
        { country: "IN" },
      ],
      [
        "SR148",
        { currency: "INR" },
      ],
      [
        "SR149",
        { amount: AMOUNT + 1 },
      ],
      [
        "SR150",
        { payment_option: "pay_after" },
      ],
      [
        "SR151",
        { status: "cancelled" },
      ],
      [
        "SR152",
        { provider_ref: INTENT_ID },
      ],
      [
        "SR153",
        { paid_at: PAID_AT },
      ],
    ] satisfies [
      string,
      Partial<MockOrder>
    ][])(
      "%s - Concurrent order change prevents resume",
      async (_id, overrides) => {
        mockSession();

        beforeRead = (readNumber) => {
          if (readNumber === 2) {
            order = {
              ...order!,
              ...overrides,
            };
          }
        };

        await expectRecoveryStatus(
          "invalid"
        );

        expect(databaseReads).toBe(2);

        expectNoConfirmation();
      }
    );

    it(
      "SR154 - Concurrent order removal prevents resume",
      async () => {
        mockSession();

        beforeRead = (readNumber) => {
          if (readNumber === 2) {
            order = null;
          }
        };

        await expectRecoveryStatus(
          "not_found"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR155 - Concurrent privacy deletion prevents resume",
      async () => {
        mockSession();

        beforeRead = (readNumber) => {
          if (readNumber === 2) {
            order!.email =
              "anonymous@deleted.invalid";
          }
        };

        await expectRecoveryStatus(
          "not_found"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR156 - Concurrent confirmation returns paid instead of checkout URL",
      async () => {
        mockSession();

        beforeRead = (readNumber) => {
          if (readNumber === 2) {
            recordPayment();
          }
        };

        const result =
          await recoverStripePayment(
            TOKEN
          );

        expect(result).toEqual({
          status: "paid",
          orderStatus: "paid",
        });

        expectNoConfirmation();
      }
    );

    it(
      "SR157 - Concurrent confirmation during processing recognized",
      async () => {
        mockSession({
          payment_intent: INTENT_ID,
        });

        mockIntent({
          status: "processing",
        });

        beforeRead = (readNumber) => {
          if (readNumber === 2) {
            recordPayment();
          }
        };

        await expectRecoveryStatus(
          "paid"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR158 - Privacy deletion during confirmation prevents customer recovery",
      async () => {
        mockSession({
          status: "complete",
          payment_status: "paid",
          payment_intent: INTENT_ID,
        });

        mocks.confirmStripePayment
          .mockImplementation(
            async () => {
              recordPayment();

              order!.email =
                "anonymous@deleted.invalid";

              return "paid";
            }
          );

        await expectRecoveryStatus(
          "not_found"
        );
      }
    );

    it(
      "SR159 - Privacy deletion during final confirmation read rejected",
      async () => {
        mockSession({
          status: "complete",
          payment_status: "paid",
          payment_intent: INTENT_ID,
        });

        mockSuccessfulConfirmation();

        beforeRead = (readNumber) => {
          if (readNumber === 3) {
            order!.email =
              "anonymous@deleted.invalid";
          }
        };

        await expectRecoveryStatus(
          "not_found"
        );
      }
    );

    it(
      "SR160 - Final payment reference mutation rejected",
      async () => {
        mockSession({
          status: "complete",
          payment_status: "paid",
          payment_intent: INTENT_ID,
        });

        mockSuccessfulConfirmation();

        beforeRead = (readNumber) => {
          if (readNumber === 3) {
            order!.provider_ref =
              OTHER_INTENT_ID;
          }
        };

        await expectRecoveryStatus(
          "invalid"
        );
      }
    );

    it(
      "SR161 - Sandbox disabled before returning checkout URL",
      async () => {
        mockSession();

        beforeRead = (readNumber) => {
          if (readNumber === 2) {
            vi.stubEnv(
              "STRIPE_SANDBOX_ENABLED",
              "false"
            );
          }
        };

        await expect(
          recoverStripePayment(TOKEN)
        ).rejects.toThrow(
          "Payment mode is unavailable."
        );

        expectNoConfirmation();
      }
    );
  }
);

// --------------------------------------------------
// 12. FAILURE HANDLING
// --------------------------------------------------

describe(
  "Stripe recovery failure handling",
  () => {
    it(
      "SR162 - Database lookup failure propagates safely",
      async () => {
        databaseFailure = true;

        await expect(
          recoverStripePayment(TOKEN)
        ).rejects.toThrow(
          "Synthetic database failure"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR163 - Stripe session retrieval failure cannot authorize retry",
      async () => {
        mockSessionFailure();

        await expect(
          recoverStripePayment(TOKEN)
        ).rejects.toThrow();

        expectNoConfirmation();
      }
    );

    it(
      "SR164 - Stripe intent retrieval failure cannot authorize retry",
      async () => {
        mockSession({
          payment_intent: INTENT_ID,
        });

        mockIntentFailure();

        await expect(
          recoverStripePayment(TOKEN)
        ).rejects.toThrow();

        expectNoConfirmation();
      }
    );

    it(
      "SR165 - Verification service failure propagates",
      async () => {
        mockSession({
          status: "complete",
          payment_status: "paid",
          payment_intent: INTENT_ID,
        });

        mocks.confirmStripePayment
          .mockRejectedValue(
            new Error(
              "Synthetic verification failure"
            )
          );

        await expect(
          recoverStripePayment(TOKEN)
        ).rejects.toThrow(
          "Synthetic verification failure"
        );
      }
    );

    it(
      "SR166 - Database recheck failure cannot return checkout URL",
      async () => {
        mockSession();

        beforeRead = (readNumber) => {
          if (readNumber === 2) {
            throw new Error(
              "Synthetic recheck failure"
            );
          }
        };

        await expect(
          recoverStripePayment(TOKEN)
        ).rejects.toThrow(
          "Synthetic recheck failure"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR167 - Duplicate association during recheck rejected",
      async () => {
        mockSession();

        beforeRead = (readNumber) => {
          if (readNumber === 2) {
            duplicateRows = true;
          }
        };

        await expect(
          recoverStripePayment(TOKEN)
        ).rejects.toThrow(
          "Duplicate private order association."
        );

        expectNoConfirmation();
      }
    );
  }
);

// --------------------------------------------------
// 13. NETWORK AND ENVIRONMENT ISOLATION
// --------------------------------------------------

describe(
  "Stripe recovery test isolation",
  () => {
    it(
      "SR168 - No real database connection or launch flags required",
      async () => {
        expect(
          process.env.DATABASE_URL
        ).toBeUndefined();

        expect(
          process.env.STRIPE_SECRET_KEY
        ).toBe(
          "sk_test_fake6"
        );

        expect(
          process.env.PREPAID_ENABLED
        ).toBe("false");

        expect(
          process.env.PREPAID_AE_ENABLED
        ).toBe("false");

        mockSession();

        await expectRecoveryStatus(
          "open"
        );

        expectNoConfirmation();
      }
    );

    it(
      "SR169 - Repeated recovery reuses the same existing session",
      async () => {
        mockSession();

        mockSession();

        const first =
          await recoverStripePayment(
            TOKEN
          );

        const second =
          await recoverStripePayment(
            TOKEN
          );

        expect(first).toEqual({
          status: "open",
          sessionId: SESSION_ID,
          checkoutUrl: CHECKOUT_URL,
        });

        expect(second).toEqual(first);

        expect(databaseReads).toBe(4);

        expectNoConfirmation();
      }
    );

    it(
      "SR170 - Recovery does not mutate the stored pending order",
      async () => {
        const original = {
          ...order!,
        };

        mockSession({
          payment_intent: INTENT_ID,
        });

        mockIntent();

        await expectRecoveryStatus(
          "open"
        );

        expect(order).toEqual(
          original
        );

        expectNoConfirmation();
      }
    );
  }
);
