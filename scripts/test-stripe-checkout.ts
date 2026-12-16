import assert from "node:assert/strict";
import nock from "nock";

// --------------------------------------------------
// SYNTHETIC CONFIGURATION
// --------------------------------------------------

const SITE_URL = "https://posting-global.test";

const ORDER_ID =
  "11111111-1111-4111-8111-111111111111";

const ORDER_TOKEN =
  "synthetic_order_token_123456789";

const SESSION_ID =
  "cs_test_Synthetic123456789";

const CHECKOUT_URL =
  `https://checkout.stripe.com/c/pay/${SESSION_ID}`;

const CUSTOMER_EMAIL =
  "customer@example.invalid";

const TEST_SECRET =
  "sk_test_fakeb";

const TEST_PUBLISHABLE_KEY =
  "pk_test_synthetic_checkout_key";

const STRIPE_API =
  "https://api.stripe.com";

const CHECKOUT_PATH =
  "/v1/checkout/sessions";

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
  "STRIPE_SANDBOX_ENABLED",
  "STRIPE_SECRET_KEY",
  "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "RAZORPAY_SANDBOX_ENABLED",
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "RESEND_API_KEY",
  "TURNSTILE_SECRET_KEY",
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

// --------------------------------------------------
// TYPES
// --------------------------------------------------

type CheckoutOrder =
  import("../src/lib/payments/stripe-checkout")
    .StripeCheckoutOrder;

type RecordedRequest = {
  body: URLSearchParams;
};

type TestCase = {
  id: string;
  description: string;
  run: () => void | Promise<void>;
};

// --------------------------------------------------
// TEST STATE
// --------------------------------------------------

let expectedAmount = 0;

let requests: RecordedRequest[] = [];

let unexpectedRequests = 0;

let passed = 0;

let failed = 0;

const tests: TestCase[] = [];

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

  env.STRIPE_SANDBOX_ENABLED = "true";

  env.STRIPE_SECRET_KEY = TEST_SECRET;

  env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY =
    TEST_PUBLISHABLE_KEY;

  env.RAZORPAY_SANDBOX_ENABLED = "false";

  // These flags exist only in the isolated
  // test process, not in .env.local.

  env.PREPAID_ENABLED = "true";

  env.PREPAID_AE_ENABLED = "true";

  env.PREPAID_IN_ENABLED = "false";

  env.PAY_AFTER_ENABLED = "false";
  env.PAY_AFTER_IN_PREVIEW_READY = "false";

  env.PAY_AFTER_IN_ENABLED = "false";

  env.PAY_AFTER_AE_ENABLED = "false";

  env.PRIVACY_DELETE_ENABLED = "false";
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
// SYNTHETIC ORDER
// --------------------------------------------------

function makeOrder(
  overrides: Record<string, unknown> = {}
): CheckoutOrder {
  return {
    id: ORDER_ID,
    token: ORDER_TOKEN,
    country: "AE",
    currency: "AED",
    amount: expectedAmount,
    email: CUSTOMER_EMAIL,
    provider: "stripe",
    ...overrides,
  } as CheckoutOrder;
}

// --------------------------------------------------
// SYNTHETIC SESSION RESPONSE
// --------------------------------------------------

function makeSession(
  overrides: Record<string, unknown> = {}
) {
  return {
    id: SESSION_ID,

    object: "checkout.session",

    livemode: false,

    mode: "payment",

    status: "open",

    payment_status: "unpaid",

    currency: "aed",

    amount_total: expectedAmount,

    client_reference_id: ORDER_ID,

    metadata: {
      order_id: ORDER_ID,
      country: "AE",
      currency: "AED",
      payment_option: "prepaid",
    },

    payment_method_types: [
      "card",
    ],

    adaptive_pricing: {
      enabled: false,
    },

    url: CHECKOUT_URL,

    ...overrides,
  };
}

// --------------------------------------------------
// FORM BODY NORMALIZATION
//
// Nock may expose form-encoded request bodies
// as strings, buffers or parsed objects.
// --------------------------------------------------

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

// --------------------------------------------------
// REGISTER EXPECTED STRIPE REQUEST
// --------------------------------------------------

function mockCheckout(
  overrides: Record<string, unknown> = {},
  orderId = ORDER_ID
) {
  const response = makeSession(overrides);

  return nock(STRIPE_API)
    .matchHeader(
      "authorization",
      `Bearer ${TEST_SECRET}`
    )
    .matchHeader(
      "idempotency-key",
      `postingglobal-checkout-v1-${orderId}`
    )
    .post(
      CHECKOUT_PATH,
      (body) => {
        requests.push({
          body: normalizeRequestBody(body),
        });

        return true;
      }
    )
    .reply(
      200,
      JSON.stringify(response),
      {
        "Content-Type":
          "application/json",

        "Request-Id":
          "req_synthetic_checkout",
      }
    );
}

// --------------------------------------------------
// ASSERTION HELPERS
// --------------------------------------------------

function assertRequestCount(
  expected: number
) {
  assert.equal(
    requests.length,
    expected,
    "Unexpected Stripe request count."
  );
}

function getRequestBody(): URLSearchParams {
  assertRequestCount(1);

  return requests[0].body;
}

function assertNoUnexpectedRequests() {
  assert.equal(
    unexpectedRequests,
    0,
    "Unexpected network operation detected."
  );
}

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

function resetMocks() {
  nock.cleanAll();

  requests = [];

  unexpectedRequests = 0;
}

// --------------------------------------------------
// MAIN RUNNER
// --------------------------------------------------

async function main() {
  const originalFetch = globalThis.fetch;

  const onUnexpectedRequest = () => {
    unexpectedRequests++;
  };

  try {
    resetEnvironment();

    // --------------------------------------------------
    // NETWORK ISOLATION
    // --------------------------------------------------

    if (!nock.isActive()) {
      nock.activate();
    }

    nock.disableNetConnect();

    nock.emitter.on(
      "no match",
      onUnexpectedRequest
    );

    globalThis.fetch = async () => {
      unexpectedRequests++;

      throw new Error(
        "Global fetch is prohibited during Stripe tests."
      );
    };

    assert.equal(
      nock.isActive(),
      true,
      "Nock interception is inactive."
    );

    // Load the application only after
    // HTTP interception is active.

    const {
      createStripeCheckoutSession,
      isStripeHostedCheckoutUrl,
    } = await import(
      "../src/lib/payments/stripe-checkout"
    );

    const {
      isPrepaidAvailable,
    } = await import(
      "../src/config/payment-availability"
    );

    const {
      minorAmount,
    } = await import(
      "../src/lib/pricing"
    );

    expectedAmount = minorAmount(
      "AE",
      "prepaid"
    );

    assert.equal(
      expectedAmount,
      2500,
      "Unexpected configured UAE price."
    );

    // --------------------------------------------------
    // LOCAL REJECTION HELPER
    // --------------------------------------------------

    async function expectLocalRejection(
      expectedError: string,
      order: CheckoutOrder = makeOrder()
    ) {
      await assert.rejects(
        () =>
          createStripeCheckoutSession(order),
        {
          message: expectedError,
        }
      );

      assertRequestCount(0);

      assertNoUnexpectedRequests();
    }

    // --------------------------------------------------
    // RESPONSE REJECTION HELPER
    // --------------------------------------------------

    async function expectResponseRejection(
      overrides: Record<string, unknown>,
      expectedError =
        "Invalid Stripe Checkout Session response."
    ) {
      const scope =
        mockCheckout(overrides);

      await assert.rejects(
        () =>
          createStripeCheckoutSession(
            makeOrder()
          ),
        {
          message: expectedError,
        }
      );

      assert.equal(
        scope.isDone(),
        true,
        "Expected Stripe request was not intercepted."
      );

      assertRequestCount(1);

      assertNoUnexpectedRequests();
    }

    // --------------------------------------------------
    // SUCCESSFUL REQUEST HELPER
    // --------------------------------------------------

    async function createMockedSession(
      order: CheckoutOrder = makeOrder(),
      overrides: Record<string, unknown> = {}
    ) {
      const scope = mockCheckout(
        overrides,
        order.id
      );

      const result =
        await createStripeCheckoutSession(
          order
        );

      assert.equal(
        scope.isDone(),
        true,
        "Expected Stripe request was not intercepted."
      );

      assertRequestCount(1);

      assertNoUnexpectedRequests();

      return result;
    }

    // --------------------------------------------------
    // PREFLIGHT
    //
    // Abort the entire suite if the mock
    // does not intercept a real SDK request.
    // --------------------------------------------------

    resetMocks();

    const preflight =
      await createMockedSession();

    assert.deepEqual(
      preflight,
      {
        sessionId: SESSION_ID,
        checkoutUrl: CHECKOUT_URL,
      }
    );

    assert.equal(
      nock.isDone(),
      true
    );

    console.log(
      "PASS: Stripe HTTP interception preflight"
    );

    console.log(
      "PASS: Synthetic credentials and mocked response verified"
    );

    resetMocks();

    // --------------------------------------------------
    // SUCCESSFUL SESSION CREATION
    // --------------------------------------------------

    test(
      "SC01",
      "Valid UAE Stripe Checkout Session",
      async () => {
        const result =
          await createMockedSession();

        assert.deepEqual(
          result,
          {
            sessionId: SESSION_ID,
            checkoutUrl: CHECKOUT_URL,
          }
        );
      }
    );

    test(
      "SC02",
      "Authoritative AED amount and quantity",
      async () => {
        await createMockedSession();

        const body = getRequestBody();

        assert.equal(
          body.get(
            "line_items[0][price_data][currency]"
          ),
          "aed"
        );

        assert.equal(
          body.get(
            "line_items[0][price_data][unit_amount]"
          ),
          String(expectedAmount)
        );

        assert.equal(
          body.get(
            "line_items[0][quantity]"
          ),
          "1"
        );
      }
    );

    test(
      "SC03",
      "Card-only payment configuration",
      async () => {
        await createMockedSession();

        const body = getRequestBody();

        assert.equal(
          body.get("mode"),
          "payment"
        );

        assert.equal(
          body.get(
            "allowed_payment_method_types[0]"
          ),
          "card"
        );

        assert.equal(
          body.has(
            "allowed_payment_method_types[1]"
          ),
          false
        );
      }
    );

    test(
      "SC04",
      "Session and Payment Intent metadata",
      async () => {
        await createMockedSession();

        const body = getRequestBody();

        const metadata = {
          order_id: ORDER_ID,
          country: "AE",
          currency: "AED",
          payment_option: "prepaid",
        };

        assert.equal(
          body.get("client_reference_id"),
          ORDER_ID
        );

        for (
          const [key, value]
          of Object.entries(metadata)
        ) {
          assert.equal(
            body.get(`metadata[${key}]`),
            value
          );

          assert.equal(
            body.get(
              `payment_intent_data[metadata][${key}]`
            ),
            value
          );
        }
      }
    );

    test(
      "SC05",
      "Private order return addresses",
      async () => {
        await createMockedSession();

        const body = getRequestBody();

        const expectedUrl =
          `${SITE_URL}/order/${ORDER_TOKEN}`;

        assert.equal(
          body.get("success_url"),
          expectedUrl
        );

        assert.equal(
          body.get("cancel_url"),
          expectedUrl
        );
      }
    );

    test(
      "SC06",
      "Stable internal order idempotency key",
      async () => {
        const firstScope = mockCheckout();

        await createStripeCheckoutSession(
          makeOrder()
        );

        assert.equal(
          firstScope.isDone(),
          true
        );

        const secondScope = mockCheckout();

        await createStripeCheckoutSession(
          makeOrder()
        );

        assert.equal(
          secondScope.isDone(),
          true
        );

        // Both requests must match the
        // same expected idempotency header.

        assertRequestCount(2);
      }
    );

    test(
      "SC07",
      "Customer email passed when provided",
      async () => {
        await createMockedSession();

        assert.equal(
          getRequestBody().get(
            "customer_email"
          ),
          CUSTOMER_EMAIL
        );
      }
    );

    test(
      "SC08",
      "Optional email omitted when null",
      async () => {
        await createMockedSession(
          makeOrder({
            email: null,
          })
        );

        assert.equal(
          getRequestBody().has(
            "customer_email"
          ),
          false
        );
      }
    );

    test(
      "SC09",
      "Promotion codes and automatic tax disabled",
      async () => {
        await createMockedSession();

        const body = getRequestBody();

        assert.equal(
          body.get(
            "allow_promotion_codes"
          ),
          "false"
        );

        assert.equal(
          body.get(
            "automatic_tax[enabled]"
          ),
          "false"
        );
      }
    );

    // --------------------------------------------------
    // SANDBOX AND LAUNCH PROTECTION
    // --------------------------------------------------

    const sandboxError =
      "Stripe sandbox operations are unavailable.";

    const launchError =
      "UAE prepaid checkout is unavailable.";

    const secretError =
      "Stripe test secret key is not configured.";

    test(
      "SC10",
      "Disabled Stripe sandbox rejected",
      async () => {
        env.STRIPE_SANDBOX_ENABLED =
          "false";

        await expectLocalRejection(
          sandboxError
        );
      }
    );

    test(
      "SC11",
      "Missing Stripe sandbox flag rejected",
      async () => {
        delete env.STRIPE_SANDBOX_ENABLED;

        await expectLocalRejection(
          sandboxError
        );
      }
    );

    test(
      "SC12",
      "Invalid Stripe sandbox flag rejected",
      async () => {
        env.STRIPE_SANDBOX_ENABLED =
          "TRUE";

        await expectLocalRejection(
          sandboxError
        );
      }
    );

    test(
      "SC13",
      "Vercel production checkout rejected",
      async () => {
        env.VERCEL_ENV = "production";

        await expectLocalRejection(
          sandboxError
        );
      }
    );

    test(
      "SC14",
      "Disabled global prepaid flag rejected",
      async () => {
        env.PREPAID_ENABLED = "false";

        await expectLocalRejection(
          launchError
        );
      }
    );

    test(
      "SC15",
      "Disabled UAE prepaid flag rejected",
      async () => {
        env.PREPAID_AE_ENABLED = "false";

        await expectLocalRejection(
          launchError
        );
      }
    );

    test(
      "SC16",
      "Missing prepaid flags rejected",
      async () => {
        delete env.PREPAID_ENABLED;

        await expectLocalRejection(
          launchError
        );

        env.PREPAID_ENABLED = "true";

        delete env.PREPAID_AE_ENABLED;

        await expectLocalRejection(
          launchError
        );
      }
    );

    test(
      "SC17",
      "Live Stripe secret rejected",
      async () => {
        env.STRIPE_SECRET_KEY =
          "sk_live_fake2";

        await expectLocalRejection(
          secretError
        );
      }
    );

    test(
      "SC18",
      "Missing Stripe secret rejected",
      async () => {
        delete env.STRIPE_SECRET_KEY;

        await expectLocalRejection(
          secretError
        );
      }
    );

    test(
      "SC19", "UAE sandbox checkout available with required flags", () => { assert.equal(isPrepaidAvailable("AE"), true
        );

        assertRequestCount(0);
      }
    );

    // --------------------------------------------------
    // ORDER VALIDATION
    // --------------------------------------------------

    const configurationError =
      "Unsupported Stripe payment configuration.";

    test(
      "SC20",
      "Unsupported country rejected",
      async () => {
        await expectLocalRejection(
          configurationError,
          makeOrder({
            country: "IN",
          })
        );
      }
    );

    test(
      "SC21",
      "Unsupported currency rejected",
      async () => {
        await expectLocalRejection(
          configurationError,
          makeOrder({
            currency: "INR",
          })
        );
      }
    );

    test(
      "SC22",
      "Unsupported provider rejected",
      async () => {
        await expectLocalRejection(
          configurationError,
          makeOrder({
            provider: "razorpay",
          })
        );
      }
    );

    test(
      "SC23",
      "Invalid internal order identifiers rejected",
      async () => {
        for (const id of [
          "",
          "invalid",
          "order_Synthetic123",
          null,
          123,
        ]) {
          await expectLocalRejection(
            "Invalid internal order identifier.",
            makeOrder({ id })
          );
        }
      }
    );

    test(
      "SC24",
      "Invalid private order tokens rejected",
      async () => {
        for (const token of [
          "",
          "short",
          "../invalid-order-token",
          "a".repeat(65),
          null,
        ]) {
          await expectLocalRejection(
            "Invalid internal order token.",
            makeOrder({ token })
          );
        }
      }
    );

    test(
      "SC25",
      "Invalid payment amounts rejected",
      async () => {
        for (const amount of [
          0,
          -2500,
          25.5,
          NaN,
          Infinity,
          Number.MAX_SAFE_INTEGER + 1,
          "2500",
        ]) {
          await expectLocalRejection(
            "Invalid Stripe payment amount.",
            makeOrder({ amount })
          );
        }
      }
    );

    test(
      "SC26",
      "Configured price mismatch rejected",
      async () => {
        for (const amount of [
          1,
          expectedAmount - 1,
          expectedAmount + 1,
          expectedAmount * 2,
        ]) {
          await expectLocalRejection(
            "Stripe payment pricing mismatch.",
            makeOrder({ amount })
          );
        }
      }
    );

    test(
      "SC27",
      "Invalid customer email rejected",
      async () => {
        for (const email of [
          "",
          "invalid-email",
          " customer@example.invalid",
          "customer@example.invalid ",
          `${"a".repeat(255)}@example.invalid`,
          123,
          undefined,
        ]) {
          await expectLocalRejection(
            "Invalid Stripe customer email.",
            makeOrder({ email })
          );
        }
      }
    );

    test(
      "SC28",
      "Privacy-deleted email rejected",
      async () => {
        for (const email of [
          "deleted-order@deleted.invalid",
          "deleted-order@DELETED.INVALID",
        ]) {
          await expectLocalRejection(
            "Invalid Stripe customer email.",
            makeOrder({ email })
          );
        }
      }
    );

    // --------------------------------------------------
    // WEBSITE URL VALIDATION
    // --------------------------------------------------

    test(
      "SC29",
      "Missing SITE_URL rejected",
      async () => {
        delete env.SITE_URL;

        await expectLocalRejection(
          "SITE_URL is not configured."
        );
      }
    );

    test(
      "SC30",
      "Malformed SITE_URL rejected",
      async () => {
        env.SITE_URL = "not-a-url";

        await expectLocalRejection(
          "Invalid checkout site configuration."
        );
      }
    );

    test(
      "SC31",
      "Unsafe SITE_URL configurations rejected",
      async () => {
        const invalidUrls = [
          {
            url: "http://posting-global.test",
            error:
              "Checkout requires a secure site URL.",
          },
          {
            url: "https://user:pass@example.invalid",
            error:
              "Invalid checkout site configuration.",
          },
          {
            url: "https://example.invalid/path",
            error:
              "Invalid checkout site configuration.",
          },
          {
            url: "https://example.invalid/?query=1",
            error:
              "Invalid checkout site configuration.",
          },
          {
            url: "https://example.invalid/#fragment",
            error:
              "Invalid checkout site configuration.",
          },
          {
            url: "ftp://example.invalid",
            error:
              "Checkout requires a secure site URL.",
          },
        ];

        for (const item of invalidUrls) {
          env.SITE_URL = item.url;

          await expectLocalRejection(
            item.error
          );
        }
      }
    );

    test(
      "SC32",
      "Local development HTTP URL accepted",
      async () => {
        env.SITE_URL =
          "http://localhost:3000";

        await createMockedSession();

        assert.equal(
          getRequestBody().get(
            "success_url"
          ),
          `http://localhost:3000/order/${ORDER_TOKEN}`
        );
      }
    );

    // --------------------------------------------------
    // STRIPE RESPONSE VALIDATION
    // --------------------------------------------------

    test(
      "SC33",
      "Incorrect Stripe object rejected",
      async () => {
        await expectResponseRejection({
          object: "payment_intent",
        });
      }
    );

    test(
      "SC34",
      "Live Checkout Session ID rejected",
      async () => {
        await expectResponseRejection({
          id: "cs_live_Synthetic123",
        });
      }
    );

    test(
      "SC35",
      "Malformed Checkout Session ID rejected",
      async () => {
        await expectResponseRejection({
          id: "invalid_session",
        });
      }
    );

    test(
      "SC36",
      "Live-mode session response rejected",
      async () => {
        await expectResponseRejection({
          livemode: true,
        });
      }
    );

    test(
      "SC37",
      "Unexpected session mode rejected",
      async () => {
        await expectResponseRejection({
          mode: "subscription",
        });
      }
    );

    test(
      "SC38",
      "Completed session rejected during creation",
      async () => {
        await expectResponseRejection({
          status: "complete",
        });
      }
    );

    test(
      "SC39",
      "Expired session rejected during creation",
      async () => {
        await expectResponseRejection({
          status: "expired",
        });
      }
    );

    test(
      "SC40",
      "Already-paid session response rejected",
      async () => {
        await expectResponseRejection({
          payment_status: "paid",
        });
      }
    );

    test(
      "SC41",
      "Incorrect response currency rejected",
      async () => {
        await expectResponseRejection({
          currency: "usd",
        });
      }
    );

    test(
      "SC42",
      "Incorrect response amount rejected",
      async () => {
        await expectResponseRejection({
          amount_total:
            expectedAmount + 100,
        });
      }
    );

    test(
      "SC43",
      "Incorrect client reference rejected",
      async () => {
        await expectResponseRejection({
          client_reference_id:
            "another-order",
        });
      }
    );

    test(
      "SC44",
      "Incorrect order metadata rejected",
      async () => {
        await expectResponseRejection({
          metadata: {
            order_id: "another-order",
            country: "AE",
            currency: "AED",
            payment_option: "prepaid",
          },
        });
      }
    );

    test(
      "SC45",
      "Missing session metadata rejected",
      async () => {
        await expectResponseRejection({
          metadata: null,
        });
      }
    );

    test(
      "SC46",
      "Incorrect country metadata rejected",
      async () => {
        await expectResponseRejection({
          metadata: {
            order_id: ORDER_ID,
            country: "IN",
            currency: "AED",
            payment_option: "prepaid",
          },
        });
      }
    );

    test(
      "SC47",
      "Incorrect currency metadata rejected",
      async () => {
        await expectResponseRejection({
          metadata: {
            order_id: ORDER_ID,
            country: "AE",
            currency: "INR",
            payment_option: "prepaid",
          },
        });
      }
    );

    test(
      "SC48",
      "Incorrect payment option metadata rejected",
      async () => {
        await expectResponseRejection({
          metadata: {
            order_id: ORDER_ID,
            country: "AE",
            currency: "AED",
            payment_option: "pay_after",
          },
        });
      }
    );

    const paymentMethodsError =
      "Unexpected Stripe payment methods.";

    test(
      "SC49",
      "Unexpected payment method rejected",
      async () => {
        await expectResponseRejection(
          {
            payment_method_types: [
              "us_bank_account",
            ],
          },
          paymentMethodsError
        );
      }
    );

    test(
      "SC50",
      "Additional payment methods rejected",
      async () => {
        await expectResponseRejection(
          {
            payment_method_types: [
              "card",
              "us_bank_account",
            ],
          },
          paymentMethodsError
        );
      }
    );

    test(
      "SC51",
      "Missing payment methods rejected",
      async () => {
        await expectResponseRejection(
          {
            payment_method_types: null,
          },
          paymentMethodsError
        );
      }
    );

    const hostedUrlError =
      "Invalid Stripe hosted checkout URL.";

    test(
      "SC52",
      "Untrusted hosted checkout URL rejected",
      async () => {
        await expectResponseRejection(
          {
            url:
              "https://example.invalid/c/pay/fake",
          },
          hostedUrlError
        );
      }
    );

    test(
      "SC53",
      "Missing hosted checkout URL rejected",
      async () => {
        await expectResponseRejection(
          {
            url: null,
          },
          hostedUrlError
        );
      }
    );

    // --------------------------------------------------
    // HOSTED URL VALIDATION
    // --------------------------------------------------

    test(
      "SC54",
      "Valid Stripe hosted URL accepted",
      () => {
        assert.equal(
          isStripeHostedCheckoutUrl(
            CHECKOUT_URL
          ),
          true
        );

        assertRequestCount(0);
      }
    );

    test(
      "SC55",
      "Unsafe hosted URLs rejected",
      () => {
        const invalidUrls: unknown[] = [
          null,
          undefined,
          123,
          {},
          "",
          "/c/pay/synthetic",
          "javascript:alert(1)",
          "http://checkout.stripe.com/c/pay/fake",
          "https://checkout.stripe.com.example.invalid/c/pay/fake",
          "https://checkout-stripe.com/c/pay/fake",
          "https://checkout.stripe.com@example.invalid/c/pay/fake",
          "https://user:pass@checkout.stripe.com/c/pay/fake",
          "https://checkout.stripe.com:8443/c/pay/fake",
          "https://checkout.stripe.com/other/path",
          `https://checkout.stripe.com/c/pay/${"a".repeat(8193)}`,
        ];

        for (const url of invalidUrls) {
          assert.equal(
            isStripeHostedCheckoutUrl(url),
            false
          );
        }

        assertRequestCount(0);
      }
    );

    test(
      "SC56",
      "Session creation returns no paid confirmation",
      async () => {
        const result =
          await createMockedSession();

        assert.deepEqual(
          Object.keys(result).sort(),
          [
            "checkoutUrl",
            "sessionId",
          ]
        );

        assert.equal(
          env.DATABASE_URL,
          undefined
        );
      }
    );


    test(
      "SC57",
      "Adaptive Pricing explicitly disabled",
      async () => {
        await createMockedSession();

        const body = getRequestBody();

        assert.equal(
          body.get("adaptive_pricing[enabled]"),
          "false"
        );
      }
    );

    test(
      "SC58",
      "Enabled Adaptive Pricing rejected",
      async () => {
        await expectResponseRejection(
          {
            adaptive_pricing: {
              enabled: true,
            },
          },
          "Unexpected Stripe Adaptive Pricing configuration."
        );
      }
    );

    test(
      "SC59",
      "Missing Adaptive Pricing rejected",
      async () => {
        await expectResponseRejection(
          {
            adaptive_pricing: undefined,
          },
          "Unexpected Stripe Adaptive Pricing configuration."
        );
      }
    );

    test(
      "SC60",
      "Null Adaptive Pricing rejected",
      async () => {
        await expectResponseRejection(
          {
            adaptive_pricing: null,
          },
          "Unexpected Stripe Adaptive Pricing configuration."
        );
      }
    );

    test(
      "SC61",
      "Stripe g/pay hosted checkout URL accepted",
      async () => {
        const checkoutUrl =
          CHECKOUT_URL.replace(
            "/c/pay/",
            "/g/pay/"
          );

        assert.notEqual(
          checkoutUrl,
          CHECKOUT_URL
        );

        assert.equal(
          isStripeHostedCheckoutUrl(checkoutUrl),
          true
        );

        const result =
          await createMockedSession(
            makeOrder(),
            {
              url: checkoutUrl,
            }
          );

        assert.deepEqual(
          result,
          {
            sessionId: SESSION_ID,
            checkoutUrl,
          }
        );
      }
    );

    // --------------------------------------------------
    // EXECUTE ALL TESTS
    // --------------------------------------------------

    console.log(
      "Stripe Checkout Session security tests"
    );

    console.log(
      "----------------------------------------"
    );

    for (const item of tests) {
      resetEnvironment();

      resetMocks();

      try {
        assert.equal(
          nock.isActive(),
          true
        );

        await item.run();

        assertNoUnexpectedRequests();

        assert.equal(
          nock.isDone(),
          true,
          "Expected HTTP mocks were not consumed."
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
      onUnexpectedRequest
    );

    nock.cleanAll();

    nock.enableNetConnect();

    if (nock.isActive()) {
      nock.restore();
    }

    globalThis.fetch = originalFetch;

    restoreEnvironment();

    console.log(
      "Original process environment restored."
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
    "Stripe checkout test initialization failed."
  );

  console.error(
    error instanceof Error
      ? error.message
      : "Unknown initialization failure."
  );

  process.exitCode = 1;
});