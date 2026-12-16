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

import type { PaymentOrder } from "@/lib/payments/index";

// --------------------------------------------------
// IMPLEMENTATION READINESS EXPECTATION
// --------------------------------------------------

const EXPECT_UAE_READY = true;

// --------------------------------------------------
// TEST MOCKS
// --------------------------------------------------

const mocks = vi.hoisted(() => ({
  uaeReady: false,
  sql: vi.fn(),
  stripeCreate: vi.fn(),
  razorpayCreate: vi.fn(),
  markPaid: vi.fn(),
}));

vi.mock(
  "@/config/payment-availability",
  async (importOriginal) => {
    const actual = await importOriginal<
      typeof import("@/config/payment-availability")
    >();

    return {
      ...actual,

      isPrepaidAvailable: (
        country: "IN" | "AE"
      ): boolean => {
        // Explicit test-only override for downstream
        // dispatcher guard and association tests.

        if (country === "AE" && mocks.uaeReady) {
          return (
            process.env.PREPAID_ENABLED === "true" &&
            process.env.PREPAID_AE_ENABLED === "true"
          );
        }

        return actual.isPrepaidAvailable(country);
      },
    };
  }
);

vi.mock("@/lib/db", () => ({
  db: () => mocks.sql,
}));

vi.mock("@/lib/orders", () => ({
  markOrderPaid: mocks.markPaid,
}));

vi.mock(
  "@/lib/payments/stripe-checkout",
  async (importOriginal) => {
    const actual = await importOriginal<
      typeof import("@/lib/payments/stripe-checkout")
    >();

    return {
      ...actual,
      createStripeCheckoutSession: mocks.stripeCreate,
      createStripeModeCheckoutSession: mocks.stripeCreate,
    };
  }
);

vi.mock(
  "@/lib/payments/razorpay",
  async (importOriginal) => {
    const actual = await importOriginal<
      typeof import("@/lib/payments/razorpay")
    >();

    return {
      ...actual,
      createRazorpayOrder: mocks.razorpayCreate,
      createRazorpayModeOrder: mocks.razorpayCreate,
    };
  }
);

// --------------------------------------------------
// SYNTHETIC FIXTURES
// --------------------------------------------------

const SITE_URL = "https://posting-global.test";

const ORDER_ID =
  "11111111-1111-4111-8111-111111111111";

const TOKEN = "synthetic_order_token_123456789";

const EMAIL = "customer@example.invalid";

const STRIPE_SESSION_ID =
  "cs_test_Synthetic123456789";

const RAZORPAY_ORDER_ID =
  "order_Synthetic123456";

const STRIPE_URL =
  `https://checkout.stripe.com/c/pay/${STRIPE_SESSION_ID}`;

const PRIVATE_URL = `${SITE_URL}/order/${TOKEN}`;

const AVAILABILITY_ERROR =
  "Prepaid checkout is currently unavailable.";

const ELIGIBILITY_ERROR =
  "Order is not eligible for Stripe checkout.";

const ASSOCIATION_ERROR =
  "Unable to associate the Stripe session with the order.";

const SANDBOX_ERROR =
  "Stripe sandbox operations are unavailable.";

// --------------------------------------------------
// LOCAL DATABASE FIXTURE
// --------------------------------------------------

type LocalOrder = {
  id: string;
  token: string;
  provider: string;
  payment_mode: string | null;
  country: string;
  currency: string;
  amount: number;
  email: string | null;
  payment_option: string;
  status: string;
  paid_at: string | null;
  provider_ref: string | null;
  provider_order_id: string | null;
};

let localOrder: LocalOrder | null;

let operations: string[] = [];

let unexpectedNetwork = 0;
let unexpectedSql = 0;

let selectRowsOverride:
  | { id: string }[]
  | undefined;

let updateRowsOverride:
  | { id: string }[]
  | undefined;

let failSelect = false;
let failUpdate = false;

let afterSelect: (() => void) | undefined;
let afterUpdate: (() => void) | undefined;

// --------------------------------------------------
// APPLICATION FUNCTIONS
// --------------------------------------------------

let createCheckout:
  typeof import("@/lib/payments/index").createCheckout;

let resolvePaymentProvider:
  typeof import("@/lib/payments/index").resolvePaymentProvider;

let isPrepaidAvailable:
  typeof import("@/config/payment-availability").isPrepaidAvailable;

// --------------------------------------------------
// ORDER FACTORIES
// --------------------------------------------------

function makeStripeOrder(
  overrides: Partial<PaymentOrder> = {}
): PaymentOrder {
  return {
    id: ORDER_ID,
    token: TOKEN,
    name: "Synthetic Customer",
    email: EMAIL,
    phoneNumber: "+971501234567",
    country: "AE",
    currency: "AED",
    amount: 2500,
    provider: "stripe",
    ...overrides,
  };
}

function makeRazorpayOrder(
  overrides: Partial<PaymentOrder> = {}
): PaymentOrder {
  return {
    id: ORDER_ID,
    token: TOKEN,
    name: "Synthetic Customer",
    email: EMAIL,
    phoneNumber: "+919876543210",
    country: "IN",
    currency: "INR",
    amount: 60000,
    provider: "razorpay",
    ...overrides,
  };
}

function setLocalOrder(order: PaymentOrder): void {
  localOrder = {
    id: order.id,
    token: order.token,
    provider: order.provider,
    payment_mode: order.provider === "dev" ? "dev" : "test",
    country: order.country,
    currency: order.currency,
    amount: order.amount,
    email: order.email,
    payment_option: "prepaid",
    status: "pending",
    paid_at: null,
    provider_ref: null,
    provider_order_id: null,
  };
}

// --------------------------------------------------
// SYNTHETIC ENVIRONMENT
// --------------------------------------------------

function configureEnvironment(): void {
  const values: Record<string, string | undefined> = {
    NODE_ENV: "test",
    VERCEL_ENV: "development",
    SITE_URL,

    DATABASE_URL: undefined,
    NOCK_OFF: undefined,
    RESEND_API_KEY: undefined,

    PAYMENT_PROVIDER: "razorpay",

    RAZORPAY_LIVE_ENABLED: "false",
    STRIPE_LIVE_ENABLED: "false",
    RAZORPAY_SANDBOX_ENABLED: "true",
    RAZORPAY_KEY_ID: "rzp_test_synthetic",
    RAZORPAY_KEY_SECRET: "synthetic_razorpay_secret",

    STRIPE_SANDBOX_ENABLED: "true",
    STRIPE_SECRET_KEY: "sk_test_fake1",

    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:
      "pk_test_synthetic_dispatcher",

    STRIPE_WEBHOOK_SECRET: undefined,

    PREPAID_ENABLED: "true",
    PREPAID_IN_ENABLED: "true",
    PREPAID_AE_ENABLED: "true",

    PAY_AFTER_ENABLED: "false",
    PAY_AFTER_IN_ENABLED: "false",
    PAY_AFTER_AE_ENABLED: "false",

    PRIVACY_DELETE_ENABLED: "false",
  };

  for (const [key, value] of Object.entries(values)) {
    vi.stubEnv(key, value);
  }
}

// --------------------------------------------------
// SQL VALIDATION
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

function assertCommonPredicates(query: string): void {
  const required = [
    "where id = ?::uuid",
    "and token = ?",
    "and payment_mode = ?",
    "and payment_option = 'prepaid'",
    "and status = 'pending'",
    "and paid_at is null",
    "and provider_ref is null",
    "and provider_order_id is null",
    "and lower(coalesce(email, '')) not like '%@deleted.invalid'",
  ];

  for (const predicate of required) {
    expect(query).toContain(predicate);
  }
}

function assertStripePredicates(query: string): void {
  assertCommonPredicates(query);

  const required = [
    "and provider = 'stripe'",
    "and country = 'ae'",
    "and currency = 'aed'",
    "and amount = ?",
    "and email is not distinct from ?::text",
  ];

  for (const predicate of required) {
    expect(query).toContain(predicate);
  }
}

function assertRazorpayPredicates(query: string): void {
  assertCommonPredicates(query);

  const required = [
    "and provider = 'razorpay'",
    "and country = 'in'",
    "and amount = ?",
    "and currency = ?",
  ];

  for (const predicate of required) {
    expect(query).toContain(predicate);
  }
}

// --------------------------------------------------
// MOCK LOCAL ORDER ELIGIBILITY
// --------------------------------------------------

function isEligible(
  provider: "stripe" | "razorpay",
  id: unknown,
  token: unknown,
  amount: unknown,
  currency: unknown,
  paymentMode: unknown,
  email?: unknown
): boolean {
  if (!localOrder) {
    return false;
  }

  if (
    localOrder.id !== id ||
    localOrder.token !== token ||
    localOrder.provider !== provider ||
    localOrder.payment_mode !== paymentMode ||
    localOrder.amount !== amount ||
    localOrder.currency !== currency ||
    localOrder.payment_option !== "prepaid" ||
    localOrder.status !== "pending" ||
    localOrder.paid_at !== null ||
    localOrder.provider_ref !== null ||
    localOrder.provider_order_id !== null
  ) {
    return false;
  }

  if (
    localOrder.email
      ?.toLowerCase()
      .endsWith("@deleted.invalid")
  ) {
    return false;
  }

  if (provider === "stripe") {
    return (
      localOrder.country === "AE" &&
      localOrder.email === email
    );
  }

  return localOrder.country === "IN";
}

// --------------------------------------------------
// MOCK DATABASE
// --------------------------------------------------

async function mockSql(
  strings: TemplateStringsArray,
  ...values: unknown[]
): Promise<{ id: string }[]> {
  const query = normalizeSql(strings);

  // Stripe eligibility lookup.

  if (
    query.startsWith("select id from public.orders")
  ) {
    operations.push("select");

    assertStripePredicates(query);

    expect(query).toContain("limit 1");
    expect(values).toHaveLength(5);

    if (failSelect) {
      throw new Error(
        "Synthetic database select failure."
      );
    }

    const [id, token, paymentMode, amount, email] = values;
    expect(paymentMode).toBe("test");

    const eligible = isEligible(
      "stripe",
      id,
      token,
      amount,
      "AED",
      paymentMode,
      email
    );

    const rows =
      selectRowsOverride ??
      (eligible ? [{ id: ORDER_ID }] : []);

    afterSelect?.();

    return rows;
  }

  // Provider association update.

  if (
    query.startsWith(
      "update public.orders set provider_order_id = ?"
    )
  ) {
    operations.push("associate");

    expect(query).toContain("returning id");

    const setClause = query.split(" where ")[0];

    expect(setClause).toBe(
      "update public.orders set provider_order_id = ?"
    );

    expect(values).toHaveLength(6);

    if (failUpdate) {
      throw new Error(
        "Synthetic database update failure."
      );
    }

    let eligible = false;

    const [
      remoteId,
      id,
      token,
      paymentMode,
      amount,
      lastValue,
    ] = values;

    expect(paymentMode).toBe("test");

    if (query.includes("provider = 'stripe'")) {
      assertStripePredicates(query);

      expect(remoteId).toBe(STRIPE_SESSION_ID);

      eligible = isEligible(
        "stripe",
        id,
        token,
        amount,
        "AED",
        paymentMode,
        lastValue
      );
    } else if (
      query.includes("provider = 'razorpay'")
    ) {
      assertRazorpayPredicates(query);

      expect(remoteId).toBe(RAZORPAY_ORDER_ID);

      eligible = isEligible(
        "razorpay",
        id,
        token,
        amount,
        lastValue,
        paymentMode
      );
    } else {
      unexpectedSql++;

      throw new Error(
        "Unexpected payment provider SQL."
      );
    }

    const rows =
      updateRowsOverride ??
      (eligible ? [{ id: ORDER_ID }] : []);

    if (
      eligible &&
      rows.length === 1 &&
      localOrder
    ) {
      localOrder.provider_order_id =
        String(remoteId);
    }

    afterUpdate?.();

    return rows;
  }

  unexpectedSql++;

  throw new Error(
    "Unexpected database operation."
  );
}

// --------------------------------------------------
// MOCK PROVIDER RESPONSES
// --------------------------------------------------

function stripeResponse() {
  return {
    sessionId: STRIPE_SESSION_ID,
    checkoutUrl: STRIPE_URL,
  };
}

function razorpayResponse() {
  return {
    id: RAZORPAY_ORDER_ID,
    entity: "order",
    amount: 60000,
    currency: "INR",
    receipt: ORDER_ID,
    status: "created",
  };
}

// --------------------------------------------------
// TEST HELPERS
// --------------------------------------------------

function expectNoGatewayCalls(): void {
  expect(mocks.stripeCreate).not.toHaveBeenCalled();
  expect(mocks.razorpayCreate).not.toHaveBeenCalled();
}

function expectNoPaymentConfirmation(): void {
  expect(mocks.markPaid).not.toHaveBeenCalled();

  if (localOrder) {
    expect(localOrder.status).toBe("pending");
    expect(localOrder.paid_at).toBeNull();
    expect(localOrder.provider_ref).toBeNull();
  }
}

async function expectStripeEligibilityFailure(
  order = makeStripeOrder()
): Promise<void> {
  await expect(
    createCheckout(order)
  ).rejects.toThrow(ELIGIBILITY_ERROR);

  expectNoGatewayCalls();

  expect(operations).toEqual(["select"]);

  expect(mocks.markPaid).not.toHaveBeenCalled();
}

function enableSimulatedUae(): void {
  mocks.uaeReady = true;
}

function useActualUaeAvailability(): void {
  mocks.uaeReady = false;
}

function expectActualUaeReadiness(): void {
  expect(mocks.uaeReady).toBe(false);

  expect(
    isPrepaidAvailable("AE")
  ).toBe(EXPECT_UAE_READY);

  if (EXPECT_UAE_READY) {
    expect(
      resolvePaymentProvider("AE")
    ).toBe("stripe");
  } else {
    expect(() =>
      resolvePaymentProvider("AE")
    ).toThrow(AVAILABILITY_ERROR);
  }
}

async function expectActualUaeBlocked(): Promise<void> {
  expect(mocks.uaeReady).toBe(false);

  expect(
    isPrepaidAvailable("AE")
  ).toBe(false);

  expect(() =>
    resolvePaymentProvider("AE")
  ).toThrow(AVAILABILITY_ERROR);

  await expect(
    createCheckout(makeStripeOrder())
  ).rejects.toThrow(AVAILABILITY_ERROR);

  expectNoGatewayCalls();

  expect(operations).toEqual([]);

  expectNoPaymentConfirmation();
}

function expectStripeCheckoutResult(
  result: unknown
): void {
  expect(result).toEqual({
    provider: "stripe",
    checkoutUrl: STRIPE_URL,
    url: PRIVATE_URL,
  });

  expect(operations).toEqual([
    "select",
    "stripe",
    "associate",
  ]);

  expect(
    localOrder!.provider_order_id
  ).toBe(STRIPE_SESSION_ID);

  expect(mocks.stripeCreate).toHaveBeenCalledTimes(1);

  expect(mocks.razorpayCreate).not.toHaveBeenCalled();

  expectNoPaymentConfirmation();
}

// --------------------------------------------------
// NETWORK ISOLATION
// --------------------------------------------------

const onUnexpectedRequest = () => {
  unexpectedNetwork++;
};

beforeAll(() => {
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

  mocks.uaeReady = false;

  operations = [];

  unexpectedNetwork = 0;
  unexpectedSql = 0;

  selectRowsOverride = undefined;
  updateRowsOverride = undefined;

  failSelect = false;
  failUpdate = false;

  afterSelect = undefined;
  afterUpdate = undefined;

  nock.cleanAll();

  vi.stubGlobal(
    "fetch",
    async () => {
      unexpectedNetwork++;

      throw new Error(
        "Unexpected network operation."
      );
    }
  );

  mocks.sql.mockReset();
  mocks.stripeCreate.mockReset();
  mocks.razorpayCreate.mockReset();
  mocks.markPaid.mockReset();

  mocks.sql.mockImplementation(mockSql);

  mocks.stripeCreate.mockImplementation(
    async () => {
      operations.push("stripe");
      return stripeResponse();
    }
  );

  mocks.razorpayCreate.mockImplementation(
    async () => {
      operations.push("razorpay");
      return razorpayResponse();
    }
  );

  mocks.markPaid.mockImplementation(
    async () => {
      operations.push("mark-paid");
      return true;
    }
  );

  setLocalOrder(makeStripeOrder());

  const availability = await import(
    "@/config/payment-availability"
  );

  isPrepaidAvailable =
    availability.isPrepaidAvailable;

  const dispatcher = await import(
    "@/lib/payments/index"
  );

  createCheckout = dispatcher.createCheckout;

  resolvePaymentProvider =
    dispatcher.resolvePaymentProvider;
});

afterEach(() => {
  try {
    expect(unexpectedNetwork).toBe(0);
    expect(unexpectedSql).toBe(0);

    expect(
      process.env.DATABASE_URL
    ).toBeUndefined();
  } finally {
    mocks.uaeReady = false;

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
});

// --------------------------------------------------
// 1. PROVIDER ROUTING
// --------------------------------------------------

describe("Provider routing", () => {
  it("PD01 - India selects Razorpay", () => {
    expect(
      resolvePaymentProvider("IN")
    ).toBe("razorpay");
  });

  it("PD02 - Actual UAE provider respects implementation readiness", () => {
    expectActualUaeReadiness();
  });

  it("PD03 - Simulated UAE selects Stripe", () => {
    enableSimulatedUae();

    expect(
      resolvePaymentProvider("AE")
    ).toBe("stripe");
  });

  it("PD04 - Stripe routing is independent of India provider", () => {
    enableSimulatedUae();

    vi.stubEnv("PAYMENT_PROVIDER", "unknown");

    expect(
      resolvePaymentProvider("AE")
    ).toBe("stripe");
  });

  it("PD05 - Unknown India provider is rejected", () => {
    vi.stubEnv("PAYMENT_PROVIDER", "unknown");

    expect(() =>
      resolvePaymentProvider("IN")
    ).toThrow(AVAILABILITY_ERROR);
  });

  it("PD06 - Development provider is available locally", () => {
    vi.stubEnv("PAYMENT_PROVIDER", "dev");

    expect(
      resolvePaymentProvider("IN")
    ).toBe("dev");
  });

  it("PD07 - Unsupported billing country is rejected", () => {
    expect(() =>
      resolvePaymentProvider("US" as "IN")
    ).toThrow(AVAILABILITY_ERROR);
  });
});

// --------------------------------------------------
// 2. LAUNCH AND SANDBOX PROTECTION
// --------------------------------------------------

describe("Launch protection", () => {
  it("PD08 - Global prepaid flag blocks checkout", async () => {
    enableSimulatedUae();

    vi.stubEnv("PREPAID_ENABLED", "false");

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(AVAILABILITY_ERROR);

    expectNoGatewayCalls();

    expect(operations).toEqual([]);
  });

  it("PD09 - UAE prepaid flag blocks checkout", async () => {
    enableSimulatedUae();

    vi.stubEnv("PREPAID_AE_ENABLED", "false");

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(AVAILABILITY_ERROR);

    expectNoGatewayCalls();

    expect(operations).toEqual([]);
  });

  it("PD10 - Actual UAE checkout respects implementation readiness", async () => {
    expectActualUaeReadiness();

    if (EXPECT_UAE_READY) {
      const result = await createCheckout(
        makeStripeOrder()
      );

      expectStripeCheckoutResult(result);
    } else {
      await expectActualUaeBlocked();
    }
  });

  it("PD11 - India prepaid flag blocks checkout", async () => {
    vi.stubEnv("PREPAID_IN_ENABLED", "false");

    await expect(
      createCheckout(makeRazorpayOrder())
    ).rejects.toThrow(AVAILABILITY_ERROR);

    expectNoGatewayCalls();
  });

  it("PD12 - Independent Stripe sandbox guard rejects checkout", async () => {
    enableSimulatedUae();

    vi.stubEnv("STRIPE_SANDBOX_ENABLED", "false");

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow("Payment mode is unavailable.");

    expectNoGatewayCalls();

    expect(operations).toEqual([]);
  });

  it("PD13 - Independent Stripe production guard rejects checkout", async () => {
    enableSimulatedUae();

    vi.stubEnv("VERCEL_ENV", "production");

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow("Payment mode is unavailable.");

    expectNoGatewayCalls();
  });

  it("PD14 - Live Stripe credentials rejected", async () => {
    enableSimulatedUae();

    vi.stubEnv(
      "STRIPE_SECRET_KEY",
      "sk_live_fake2"
    );

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(
      "Stripe test secret key is not configured."
    );

    expectNoGatewayCalls();
  });

  it("PD15 - Missing Stripe credentials rejected", async () => {
    enableSimulatedUae();

    vi.stubEnv("STRIPE_SECRET_KEY", undefined);

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(
      "Stripe test secret key is not configured."
    );

    expectNoGatewayCalls();
  });

  it("PD16 - Razorpay sandbox disabled", async () => {
    vi.stubEnv(
      "RAZORPAY_SANDBOX_ENABLED",
      "false"
    );

    await expect(
      createCheckout(makeRazorpayOrder())
    ).rejects.toThrow(AVAILABILITY_ERROR);

    expectNoGatewayCalls();
  });

  it("PD17 - Live Razorpay credentials rejected", async () => {
    vi.stubEnv(
      "RAZORPAY_KEY_ID",
      "rzp_live_synthetic"
    );

    await expect(
      createCheckout(makeRazorpayOrder())
    ).rejects.toThrow(
      "Only Razorpay test keys are permitted"
    );

    expectNoGatewayCalls();
  });

  it("PD18 - Development provider blocked in production", async () => {
    vi.stubEnv("PAYMENT_PROVIDER", "dev");
    vi.stubEnv("NODE_ENV", "production");

    await expect(
      createCheckout(
        makeRazorpayOrder({ provider: "dev" })
      )
    ).rejects.toThrow(AVAILABILITY_ERROR);

    expect(mocks.markPaid).not.toHaveBeenCalled();
  });
});

// --------------------------------------------------
// 3. DISPATCHER INPUT VALIDATION
// --------------------------------------------------

describe("Dispatcher input validation", () => {
  it("PD19 - Missing SITE_URL rejected", async () => {
    enableSimulatedUae();

    vi.stubEnv("SITE_URL", undefined);

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow();

    expectNoGatewayCalls();

    expect(operations).toEqual([]);
  });

  it("PD20 - Stripe provider rejected for India", async () => {
    await expect(
      createCheckout(
        makeRazorpayOrder({ provider: "stripe" })
      )
    ).rejects.toThrow();

    expectNoGatewayCalls();
  });

  it("PD21 - Razorpay provider rejected for UAE", async () => {
    enableSimulatedUae();

    await expect(
      createCheckout(
        makeStripeOrder({ provider: "razorpay" })
      )
    ).rejects.toThrow();

    expectNoGatewayCalls();
  });

  it("PD22 - Development provider rejected for UAE", async () => {
    enableSimulatedUae();

    await expect(
      createCheckout(
        makeStripeOrder({ provider: "dev" })
      )
    ).rejects.toThrow();

    expectNoGatewayCalls();
  });

  it("PD23 - INR rejected for Stripe UAE", async () => {
    enableSimulatedUae();

    await expect(
      createCheckout(
        makeStripeOrder({ currency: "INR" })
      )
    ).rejects.toThrow();

    expectNoGatewayCalls();
  });

  it("PD24 - AED rejected for Razorpay India", async () => {
    await expect(
      createCheckout(
        makeRazorpayOrder({ currency: "AED" })
      )
    ).rejects.toThrow();

    expectNoGatewayCalls();
  });

  it("PD25 - Invalid payment amounts rejected", async () => {
    enableSimulatedUae();

    const amounts = [
      0,
      -1,
      1.5,
      NaN,
      Infinity,
      Number.MAX_SAFE_INTEGER + 1,
    ];

    for (const amount of amounts) {
      await expect(
        createCheckout(
          makeStripeOrder({ amount })
        )
      ).rejects.toThrow();
    }

    expectNoGatewayCalls();

    expect(operations).toEqual([]);
  });
});

// --------------------------------------------------
// 4. STRIPE ORDER ELIGIBILITY
// --------------------------------------------------

describe("Stripe order eligibility", () => {
  beforeEach(() => {
    enableSimulatedUae();
  });

  it("PD26 - Missing local order rejected", async () => {
    localOrder = null;

    await expectStripeEligibilityFailure();
  });

  it("PD27 - Incorrect internal order ID rejected", async () => {
    localOrder!.id =
      "22222222-2222-4222-8222-222222222222";

    await expectStripeEligibilityFailure();
  });

  it("PD28 - Incorrect private token rejected", async () => {
    localOrder!.token =
      "different_synthetic_order_token";

    await expectStripeEligibilityFailure();
  });

  it("PD29 - Incorrect local provider rejected", async () => {
    localOrder!.provider = "razorpay";

    await expectStripeEligibilityFailure();
  });

  it("PD30 - Incorrect local country rejected", async () => {
    localOrder!.country = "IN";

    await expectStripeEligibilityFailure();
  });

  it("PD31 - Incorrect local currency rejected", async () => {
    localOrder!.currency = "INR";

    await expectStripeEligibilityFailure();
  });

  it("PD32 - Local amount mismatch rejected", async () => {
    localOrder!.amount = 3000;

    await expectStripeEligibilityFailure();
  });

  it("PD33 - Pay-after order rejected", async () => {
    localOrder!.payment_option = "pay_after";

    await expectStripeEligibilityFailure();
  });

  it("PD34 - Non-pending orders rejected", async () => {
    localOrder!.status = "paid";

    await expectStripeEligibilityFailure();
  });

  it("PD35 - Existing paid timestamp rejected", async () => {
    localOrder!.paid_at =
      "2026-01-01T00:00:00Z";

    await expectStripeEligibilityFailure();
  });

  it("PD36 - Existing payment reference rejected", async () => {
    localOrder!.provider_ref = "pi_Synthetic123";

    await expectStripeEligibilityFailure();
  });

  it("PD37 - Existing Checkout Session rejected", async () => {
    localOrder!.provider_order_id =
      "cs_test_PreviousSession";

    await expectStripeEligibilityFailure();
  });

  it("PD38 - Customer email mismatch rejected", async () => {
    localOrder!.email =
      "other@example.invalid";

    await expectStripeEligibilityFailure();
  });

  it("PD39 - Privacy-deleted order rejected", async () => {
    const deletedEmail =
      "deleted-synthetic@deleted.invalid";

    localOrder!.email = deletedEmail;

    await expectStripeEligibilityFailure(
      makeStripeOrder({ email: deletedEmail })
    );
  });

  it("PD40 - Null email mismatch rejected", async () => {
    localOrder!.email = null;

    await expectStripeEligibilityFailure();
  });

  it("PD41 - Multiple eligibility rows rejected", async () => {
    selectRowsOverride = [
      { id: ORDER_ID },
      { id: ORDER_ID },
    ];

    await expectStripeEligibilityFailure();
  });

  it("PD42 - Database lookup failure prevents gateway call", async () => {
    failSelect = true;

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(
      "Synthetic database select failure."
    );

    expectNoGatewayCalls();

    expect(operations).toEqual(["select"]);
  });
});

// --------------------------------------------------
// 5. STRIPE ASSOCIATION AND SUCCESS
// --------------------------------------------------

describe("Stripe session association", () => {
  beforeEach(() => {
    enableSimulatedUae();
  });

  it("PD43 - Valid Stripe checkout returns both URLs", async () => {
    const result = await createCheckout(
      makeStripeOrder()
    );

    expectStripeCheckoutResult(result);
  });

  it("PD44 - Correct order passed to Stripe service", async () => {
    await createCheckout(makeStripeOrder());

    expect(
      mocks.stripeCreate
    ).toHaveBeenCalledExactlyOnceWith({
      id: ORDER_ID,
      token: TOKEN,
      country: "AE",
      currency: "AED",
      amount: 2500,
      email: EMAIL,
      provider: "stripe",
    });
  });

  it("PD45 - Optional null email supported", async () => {
    const order = makeStripeOrder({
      email: null,
    });

    setLocalOrder(order);

    const result = await createCheckout(order);

    expect(result.provider).toBe("stripe");

    expect(
      mocks.stripeCreate
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        email: null,
      })
    );

    expectNoPaymentConfirmation();
  });

  it("PD46 - Stripe failure prevents association", async () => {
    mocks.stripeCreate.mockImplementationOnce(
      async () => {
        operations.push("stripe");

        throw new Error(
          "Synthetic Stripe failure."
        );
      }
    );

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(
      "Synthetic Stripe failure."
    );

    expect(operations).toEqual([
      "select",
      "stripe",
    ]);

    expect(
      localOrder!.provider_order_id
    ).toBeNull();

    expectNoPaymentConfirmation();
  });

  it("PD47 - Zero association rows block checkout URL", async () => {
    updateRowsOverride = [];

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(ASSOCIATION_ERROR);

    expect(
      localOrder!.provider_order_id
    ).toBeNull();

    expectNoPaymentConfirmation();
  });

  it("PD48 - Multiple association rows rejected", async () => {
    updateRowsOverride = [
      { id: ORDER_ID },
      { id: ORDER_ID },
    ];

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(ASSOCIATION_ERROR);

    expectNoPaymentConfirmation();
  });

  it("PD49 - Database update failure blocks checkout URL", async () => {
    failUpdate = true;

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(
      "Synthetic database update failure."
    );

    expect(operations).toEqual([
      "select",
      "stripe",
      "associate",
    ]);

    expectNoPaymentConfirmation();
  });

  it("PD50 - Existing session cannot be overwritten", async () => {
    mocks.stripeCreate.mockImplementationOnce(
      async () => {
        operations.push("stripe");

        localOrder!.provider_order_id =
          "cs_test_ConcurrentSession";

        return stripeResponse();
      }
    );

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(ASSOCIATION_ERROR);

    expect(
      localOrder!.provider_order_id
    ).toBe("cs_test_ConcurrentSession");
  });

  it("PD51 - Order changed to paid during creation is rejected", async () => {
    mocks.stripeCreate.mockImplementationOnce(
      async () => {
        operations.push("stripe");

        localOrder!.status = "paid";

        localOrder!.paid_at =
          "2026-01-01T00:00:00Z";

        localOrder!.provider_ref =
          "pi_ConcurrentPayment";

        return stripeResponse();
      }
    );

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(ASSOCIATION_ERROR);

    expect(
      localOrder!.provider_ref
    ).toBe("pi_ConcurrentPayment");
  });

  it("PD52 - Privacy deletion during creation prevents association", async () => {
    mocks.stripeCreate.mockImplementationOnce(
      async () => {
        operations.push("stripe");

        localOrder!.email =
          "deleted-order@deleted.invalid";

        return stripeResponse();
      }
    );

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(ASSOCIATION_ERROR);

    expect(
      localOrder!.provider_order_id
    ).toBeNull();
  });

  it("PD53 - Email change during creation prevents association", async () => {
    mocks.stripeCreate.mockImplementationOnce(
      async () => {
        operations.push("stripe");

        localOrder!.email =
          "changed@example.invalid";

        return stripeResponse();
      }
    );

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(ASSOCIATION_ERROR);
  });

  it("PD54 - Amount change during creation prevents association", async () => {
    mocks.stripeCreate.mockImplementationOnce(
      async () => {
        operations.push("stripe");

        localOrder!.amount = 3000;

        return stripeResponse();
      }
    );

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(ASSOCIATION_ERROR);
  });

  it("PD55 - Availability rechecked after eligibility lookup", async () => {
    afterSelect = () => {
      vi.stubEnv("PREPAID_AE_ENABLED", "false");
    };

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(AVAILABILITY_ERROR);

    expectNoGatewayCalls();

    expect(operations).toEqual(["select"]);
  });

  it("PD56 - Independent sandbox rechecked after eligibility lookup", async () => {
    afterSelect = () => {
      vi.stubEnv(
        "STRIPE_SANDBOX_ENABLED",
        "false"
      );
    };

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow("Payment mode is unavailable.");

    expectNoGatewayCalls();
  });

  it("PD57 - Final availability recheck blocks checkout URL", async () => {
    afterUpdate = () => {
      vi.stubEnv("PREPAID_ENABLED", "false");
    };

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(AVAILABILITY_ERROR);

    expect(
      localOrder!.provider_order_id
    ).toBe(STRIPE_SESSION_ID);

    expectNoPaymentConfirmation();
  });

  it("PD58 - Independent final sandbox recheck blocks checkout URL", async () => {
    afterUpdate = () => {
      vi.stubEnv(
        "STRIPE_SANDBOX_ENABLED",
        "false"
      );
    };

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow("Payment mode is unavailable.");

    expectNoPaymentConfirmation();
  });

  it("PD59 - Repeated checkout cannot replace stored session", async () => {
    await createCheckout(makeStripeOrder());

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(ELIGIBILITY_ERROR);

    expect(
      mocks.stripeCreate
    ).toHaveBeenCalledTimes(1);

    expect(
      localOrder!.provider_order_id
    ).toBe(STRIPE_SESSION_ID);
  });

  it("PD60 - Stripe never calls payment confirmation", async () => {
    await createCheckout(makeStripeOrder());

    expectNoPaymentConfirmation();

    expect(
      mocks.razorpayCreate
    ).not.toHaveBeenCalled();
  });
});

// --------------------------------------------------
// 6. RAZORPAY REGRESSION
// --------------------------------------------------

describe("Razorpay dispatcher regression", () => {
  beforeEach(() => {
    setLocalOrder(makeRazorpayOrder());
  });

  it("PD61 - Valid Razorpay checkout associates order", async () => {
    const result = await createCheckout(
      makeRazorpayOrder()
    );

    expect(result).toEqual({
      provider: "razorpay",
      keyId: "rzp_test_synthetic",
      orderId: RAZORPAY_ORDER_ID,
      amount: 60000,
      currency: "INR",
      name: "Synthetic Customer",
      email: EMAIL,
      phoneNumber: "+919876543210",
      url: PRIVATE_URL,
    });

    expect(operations).toEqual([
      "razorpay",
      "associate",
    ]);

    expect(
      localOrder!.provider_order_id
    ).toBe(RAZORPAY_ORDER_ID);

    expectNoPaymentConfirmation();
  });

  it("PD62 - Correct amount and currency passed to Razorpay", async () => {
    await createCheckout(makeRazorpayOrder());

    expect(
      mocks.razorpayCreate
    ).toHaveBeenCalledExactlyOnceWith({
      id: ORDER_ID,
      amount: 60000,
      currency: "INR",
    });
  });

  it("PD63 - Optional email and phone supported", async () => {
    const order = makeRazorpayOrder({
      email: null,
      phoneNumber: null,
    });

    setLocalOrder(order);

    const result = await createCheckout(order);

    expect(result).toEqual(
      expect.objectContaining({
        provider: "razorpay",
        email: null,
        phoneNumber: null,
      })
    );
  });

  it("PD64 - Failed Razorpay association blocks checkout", async () => {
    updateRowsOverride = [];

    await expect(
      createCheckout(makeRazorpayOrder())
    ).rejects.toThrow(
      "Unable to associate the payment with the order."
    );

    expectNoPaymentConfirmation();
  });

  it("PD65 - Existing Razorpay association cannot be overwritten", async () => {
    localOrder!.provider_order_id =
      "order_Previous123";

    await expect(
      createCheckout(makeRazorpayOrder())
    ).rejects.toThrow(
      "Unable to associate the payment with the order."
    );

    expect(
      localOrder!.provider_order_id
    ).toBe("order_Previous123");
  });

  it("PD66 - Privacy-deleted Razorpay order cannot be associated", async () => {
    localOrder!.email =
      "deleted-order@deleted.invalid";

    await expect(
      createCheckout(makeRazorpayOrder())
    ).rejects.toThrow(
      "Unable to associate the payment with the order."
    );
  });

  it("PD67 - Razorpay failure prevents association", async () => {
    mocks.razorpayCreate.mockImplementationOnce(
      async () => {
        operations.push("razorpay");

        throw new Error(
          "Synthetic Razorpay failure."
        );
      }
    );

    await expect(
      createCheckout(makeRazorpayOrder())
    ).rejects.toThrow(
      "Synthetic Razorpay failure."
    );

    expect(operations).toEqual(["razorpay"]);

    expectNoPaymentConfirmation();
  });

  it("PD68 - Razorpay never invokes Stripe or marks payment paid", async () => {
    await createCheckout(makeRazorpayOrder());

    expect(
      mocks.stripeCreate
    ).not.toHaveBeenCalled();

    expectNoPaymentConfirmation();
  });
});

// --------------------------------------------------
// 7. DEVELOPMENT PROVIDER REGRESSION
// --------------------------------------------------

describe("Development provider regression", () => {
  beforeEach(() => {
    vi.stubEnv("PAYMENT_PROVIDER", "dev");

    setLocalOrder(
      makeRazorpayOrder({ provider: "dev" })
    );
  });

  it("PD69 - Development checkout confirms synthetic payment", async () => {
    const result = await createCheckout(
      makeRazorpayOrder({ provider: "dev" })
    );

    expect(result).toEqual({
      provider: "dev",
      url: PRIVATE_URL,
    });

    expect(
      mocks.markPaid
    ).toHaveBeenCalledExactlyOnceWith({
      orderId: ORDER_ID,
      providerRef: `dev-${ORDER_ID}`,
    });

    expectNoGatewayCalls();
  });

  it("PD70 - Failed development confirmation rejected", async () => {
    mocks.markPaid.mockResolvedValueOnce(false);

    await expect(
      createCheckout(
        makeRazorpayOrder({ provider: "dev" })
      )
    ).rejects.toThrow(
      "Unable to confirm development payment."
    );

    expectNoGatewayCalls();
  });

  it("PD71 - Development checkout blocked on Vercel production", async () => {
    vi.stubEnv("VERCEL_ENV", "production");

    await expect(
      createCheckout(
        makeRazorpayOrder({ provider: "dev" })
      )
    ).rejects.toThrow(AVAILABILITY_ERROR);

    expect(mocks.markPaid).not.toHaveBeenCalled();
  });

  it("PD72 - Development checkout rejects incorrect currency", async () => {
    await expect(
      createCheckout(
        makeRazorpayOrder({
          provider: "dev",
          currency: "AED",
        })
      )
    ).rejects.toThrow();

    expect(mocks.markPaid).not.toHaveBeenCalled();
  });
});

// --------------------------------------------------
// 8. ACTUAL UAE AVAILABILITY INTEGRATION
// --------------------------------------------------

describe("Actual UAE availability integration", () => {
  beforeEach(() => {
    useActualUaeAvailability();
  });

  it("PD73 - Actual global prepaid flag blocks UAE checkout", async () => {
    vi.stubEnv("PREPAID_ENABLED", "false");

    await expectActualUaeBlocked();

    expect(
      isPrepaidAvailable("IN")
    ).toBe(false);
  });

  it("PD74 - Actual UAE country flag blocks Stripe checkout", async () => {
    vi.stubEnv("PREPAID_AE_ENABLED", "false");

    await expectActualUaeBlocked();

    expect(
      resolvePaymentProvider("IN")
    ).toBe("razorpay");
  });

  it("PD75 - Actual disabled Stripe sandbox blocks checkout", async () => {
    vi.stubEnv(
      "STRIPE_SANDBOX_ENABLED",
      "false"
    );

    await expectActualUaeBlocked();

    expect(
      resolvePaymentProvider("IN")
    ).toBe("razorpay");
  });

  it("PD76 - Actual missing Stripe sandbox flag fails closed", async () => {
    vi.stubEnv(
      "STRIPE_SANDBOX_ENABLED",
      undefined
    );

    await expectActualUaeBlocked();
  });

  it("PD77 - Actual invalid Stripe sandbox flags fail closed", async () => {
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
      vi.stubEnv(
        "STRIPE_SANDBOX_ENABLED",
        value
      );

      await expectActualUaeBlocked();
    }
  });

  it("PD78 - Actual Vercel production blocks Stripe checkout", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("NODE_ENV", "development");

    await expectActualUaeBlocked();

    expect(
      isPrepaidAvailable("IN")
    ).toBe(false);
  });

  it("PD79 - Actual UAE checkout is independent of India provider", async () => {
    vi.stubEnv("PAYMENT_PROVIDER", "unknown");

    expect(
      isPrepaidAvailable("IN")
    ).toBe(false);

    expectActualUaeReadiness();

    if (EXPECT_UAE_READY) {
      const result = await createCheckout(
        makeStripeOrder()
      );

      expectStripeCheckoutResult(result);
    } else {
      await expectActualUaeBlocked();
    }
  });

  it("PD80 - Actual UAE availability rechecked after database lookup", async () => {
    expectActualUaeReadiness();

    afterSelect = () => {
      vi.stubEnv(
        "STRIPE_SANDBOX_ENABLED",
        "false"
      );
    };

    await expect(
      createCheckout(makeStripeOrder())
    ).rejects.toThrow(AVAILABILITY_ERROR);

    expectNoGatewayCalls();

    expect(operations).toEqual(
      EXPECT_UAE_READY ? ["select"] : []
    );

    expect(
      localOrder!.provider_order_id
    ).toBeNull();

    expectNoPaymentConfirmation();
  });
});

describe("Stored payment mode isolation", () => {
  it.each(["live", "dev", null])("Rejects mismatched Stripe order mode: %s", async (mode) => {
    mocks.uaeReady = true;
    const order = makeStripeOrder();
    setLocalOrder(order);
    localOrder!.payment_mode = mode;
    await expect(createCheckout(order)).rejects.toThrow(ELIGIBILITY_ERROR);
    expectNoGatewayCalls();
    expectNoPaymentConfirmation();
  });
});
