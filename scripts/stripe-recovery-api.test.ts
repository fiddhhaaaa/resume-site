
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
  StripeRecoveryResult,
} from "@/lib/payments/stripe-recovery";

// --------------------------------------------------
// MOCK STATE
// --------------------------------------------------

const EXPECT_UAE_READY = true;

const mocks = vi.hoisted(() => ({
  allow: vi.fn(),
  recover: vi.fn(),
  database: vi.fn(),
  simulateUaeReadiness: false,
  availabilityCalls: 0,
}));

// --------------------------------------------------
// MOCK RATE LIMITER
// --------------------------------------------------

vi.mock("@/lib/rate-limit", () => ({
  allow: mocks.allow,
}));

// --------------------------------------------------
// BLOCK REAL DATABASE ACCESS
// --------------------------------------------------

vi.mock("@/lib/db", () => ({
  db: mocks.database,
}));

// --------------------------------------------------
// MOCK RECOVERY SERVICE
//
// Preserve the actual private token validator.
// --------------------------------------------------

vi.mock(
  "@/lib/payments/stripe-recovery",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import(
          "@/lib/payments/stripe-recovery"
        )
      >();

    return {
      ...actual,
      recoverStripePayment:
        mocks.recover,
    };
  }
);

// --------------------------------------------------
// PAYMENT AVAILABILITY
//
// Preserve actual implementation readiness
// by default.
//
// Selected tests simulate completed UAE
// implementation readiness without changing
// the real application configuration.
// --------------------------------------------------

vi.mock(
  "@/config/payment-availability",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import(
          "@/config/payment-availability"
        )
      >();

    return {
      ...actual,

      isPrepaidAvailable: (
        country: "IN" | "AE"
      ) => {
        mocks.availabilityCalls++;

        if (
          country === "AE" &&
          mocks.simulateUaeReadiness
        ) {
          return (
            process.env.PREPAID_ENABLED ===
              "true" &&
            process.env.PREPAID_AE_ENABLED ===
              "true" &&
            process.env.STRIPE_SANDBOX_ENABLED ===
              "true" &&
            process.env.VERCEL_ENV !==
              "production"
          );
        }

        return actual.isPrepaidAvailable(
          country
        );
      },
    };
  }
);

// --------------------------------------------------
// SYNTHETIC TEST DATA
// --------------------------------------------------

const SITE_URL =
  "https://posting-global.test";

const TOKEN =
  "synthetic_recovery_api_token_123456789";

const SESSION_ID =
  "cs_test_SyntheticRecoveryApi123";

const INTENT_ID =
  "pi_SyntheticRecoveryApi123";

const CHECKOUT_URL =
  `https://checkout.stripe.com/c/pay/${SESSION_ID}`;

const SECRET_KEY =
  "sk_test_fake5";

const PUBLISHABLE_KEY =
  "pk_test_synthetic_recovery_api";

const PRIVATE_EMAIL =
  "customer@example.invalid";

const PRIVATE_PHONE =
  "+971501234567";

const PRIVATE_NAME =
  "Synthetic Private Customer";

const PRIVATE_DATABASE_ERROR =
  "Synthetic confidential database error";

// --------------------------------------------------
// TEST TYPES
// --------------------------------------------------

type Endpoint =
  "reconcile" | "retry";

type Handler =
  (req: Request) => Promise<Response>;

type RequestOptions = {
  origin?: string | null;
  contentType?: string | null;
  contentLength?: string;
  body?: string | Uint8Array | null;
};

const ENDPOINTS = [
  "reconcile",
  "retry",
] as const;

// --------------------------------------------------
// TEST STATE
// --------------------------------------------------

let handlers: Record<
  Endpoint,
  Handler
>;

let unexpectedRequests: string[];

let errorSpy:
  ReturnType<typeof vi.spyOn>;

// --------------------------------------------------
// RECOVERY FIXTURES
// --------------------------------------------------

function openResult(
  checkoutUrl = CHECKOUT_URL
): StripeRecoveryResult {
  return {
    status: "open",
    sessionId: SESSION_ID,
    checkoutUrl,
  };
}

function paidResult(
  orderStatus = "paid"
): StripeRecoveryResult {
  return {
    status: "paid",
    orderStatus,
  };
}

function setRecoveryResult(
  result: StripeRecoveryResult
): void {
  mocks.recover.mockResolvedValue(
    result
  );
}

// --------------------------------------------------
// LAUNCH FLAG HELPERS
// --------------------------------------------------

function enableSimulatedUaeCheckout(): void {
  mocks.simulateUaeReadiness = true;

  vi.stubEnv(
    "PREPAID_ENABLED",
    "true"
  );

  vi.stubEnv(
    "PREPAID_AE_ENABLED",
    "true"
  );
}

// --------------------------------------------------
// REQUEST FACTORY
// --------------------------------------------------

function createRequest(
  endpoint: Endpoint,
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
    headers.set(
      "origin",
      origin
    );
  }

  if (contentType !== null) {
    headers.set(
      "content-type",
      contentType
    );
  }

  if (
    options.contentLength !==
    undefined
  ) {
    headers.set(
      "content-length",
      options.contentLength
    );
  }

  const body =
    options.body === undefined
      ? JSON.stringify({ token: TOKEN })
      : options.body;

  // Convert binary fixtures to an independent
  // ArrayBuffer for strict UTF-8 tests.

  const requestBody =
    body instanceof Uint8Array
      ? Uint8Array.from(body).buffer
      : body;

  return new Request(
    `${SITE_URL}/api/payments/stripe/${endpoint}`,
    {
      method: "POST",
      headers,
      body: requestBody,
    }
  );
}

// --------------------------------------------------
// RESPONSE ASSERTIONS
// --------------------------------------------------

async function expectResponse(
  response: Response,
  expectedStatus: number,
  allowCheckoutUrl = false
): Promise<Record<string, unknown>> {
  expect(response.status).toBe(
    expectedStatus
  );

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

  expect(
    response.headers.get(
      "content-type"
    )
  ).toContain("application/json");

  expect(
    response.headers.has("location")
  ).toBe(false);

  const body =
    await response.json() as
      Record<string, unknown>;

  expect(body).not.toBeNull();

  expect(typeof body).toBe(
    "object"
  );

  expect(
    Array.isArray(body)
  ).toBe(false);

  const serialized =
    JSON.stringify(body);

  // Sensitive information must never
  // appear in customer responses.

  for (const sensitive of [
    TOKEN,
    INTENT_ID,
    SECRET_KEY,
    PUBLISHABLE_KEY,
    PRIVATE_EMAIL,
    PRIVATE_PHONE,
    PRIVATE_NAME,
    PRIVATE_DATABASE_ERROR,
  ]) {
    expect(serialized)
      .not.toContain(sensitive);
  }

  for (const field of [
    "token",
    "sessionId",
    "paymentIntentId",
    "provider_order_id",
    "provider_ref",
    "secretKey",
    "email",
    "phoneNumber",
    "name",
    "stack",
    "raw",
  ]) {
    expect(body)
      .not.toHaveProperty(field);
  }

  if (!allowCheckoutUrl) {
    expect(body)
      .not.toHaveProperty(
        "checkoutUrl"
      );

    expect(serialized)
      .not.toContain(SESSION_ID);

    expect(serialized)
      .not.toContain(CHECKOUT_URL);
  }

  return body;
}

async function callEndpoint(
  endpoint: Endpoint,
  expectedStatus: number,
  options: RequestOptions = {},
  allowCheckoutUrl = false
): Promise<Record<string, unknown>> {
  const response =
    await handlers[endpoint](
      createRequest(
        endpoint,
        options
      )
    );

  return expectResponse(
    response,
    expectedStatus,
    allowCheckoutUrl
  );
}

function expectNoRecovery(): void {
  expect(mocks.recover)
    .not.toHaveBeenCalled();
}

function expectRecoveryOnce(): void {
  expect(mocks.recover)
    .toHaveBeenCalledTimes(1);

  expect(mocks.recover)
    .toHaveBeenCalledWith(TOKEN);
}

function expectNoRateLimit(): void {
  expect(mocks.allow)
    .not.toHaveBeenCalled();
}

// --------------------------------------------------
// NETWORK ISOLATION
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
// TEST SETUP
// --------------------------------------------------

beforeEach(async () => {
  vi.clearAllMocks();

  mocks.allow.mockReset();

  mocks.recover.mockReset();

  mocks.database.mockReset();

  mocks.simulateUaeReadiness = false;

  mocks.availabilityCalls = 0;

  mocks.allow.mockResolvedValue(
    true
  );

  mocks.recover.mockResolvedValue({
    status: "pending",
  });

  mocks.database.mockImplementation(
    () => {
      throw new Error(
        "Real database access is forbidden."
      );
    }
  );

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
    SITE_URL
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
    SECRET_KEY
  );

  vi.stubEnv(
    "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
    PUBLISHABLE_KEY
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

  unexpectedRequests = [];

  nock.cleanAll();

  nock.disableNetConnect();

  nock.emitter.on(
    "no match",
    onUnexpectedRequest
  );

  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      unexpectedRequests.push(
        "Unexpected external fetch"
      );

      throw new Error(
        "External network access is blocked."
      );
    })
  );

  errorSpy = vi.spyOn(
    console,
    "error"
  ).mockImplementation(() => {});

  // Import actual route handlers after
  // installing network protection.

  const reconcile = await import(
    "@/app/api/payments/stripe/reconcile/route"
  );

  const retry = await import(
    "@/app/api/payments/stripe/retry/route"
  );

  handlers = {
    reconcile: reconcile.POST,
    retry: retry.POST,
  };
});

// --------------------------------------------------
// TEST CLEANUP
// --------------------------------------------------

afterEach(() => {
  try {
    expect(
      unexpectedRequests
    ).toEqual([]);

    expect(mocks.database)
      .not.toHaveBeenCalled();

    expect(
      vi.mocked(globalThis.fetch)
    ).not.toHaveBeenCalled();

    // Verify that unexpected failures
    // never leak sensitive information
    // through application logs.

    const logs = JSON.stringify(
      errorSpy.mock.calls
    );

    for (const sensitive of [
      TOKEN,
      SECRET_KEY,
      PUBLISHABLE_KEY,
      PRIVATE_EMAIL,
      PRIVATE_PHONE,
      PRIVATE_NAME,
      PRIVATE_DATABASE_ERROR,
      SESSION_ID,
      INTENT_ID,
      CHECKOUT_URL,
    ]) {
      expect(logs)
        .not.toContain(sensitive);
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
// SHARED SECURITY TESTS
//
// Run every shared test against both endpoints.
// --------------------------------------------------

describe.each(ENDPOINTS)(
  "Stripe %s API security",
  (endpoint) => {
    // ----------------------------------------------
    // 1. SANDBOX AND CREDENTIAL PROTECTION
    // ----------------------------------------------

    describe(
      "Sandbox and credentials",
      () => {
        it.each([
          [
            "disabled sandbox",
            "STRIPE_SANDBOX_ENABLED",
            "false",
          ],
          [
            "missing sandbox flag",
            "STRIPE_SANDBOX_ENABLED",
            undefined,
          ],
          [
            "incorrect flag casing",
            "STRIPE_SANDBOX_ENABLED",
            "TRUE",
          ],
          [
            "production environment",
            "VERCEL_ENV",
            "production",
          ],
          [
            "live secret key",
            "STRIPE_SECRET_KEY",
            "sk_live_fake2",
          ],
          [
            "missing secret key",
            "STRIPE_SECRET_KEY",
            undefined,
          ],
          [
            "empty test key",
            "STRIPE_SECRET_KEY",
            "sk_test_",
          ],
          [
            "live publishable key",
            "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
            "pk_live_synthetic",
          ],
        ] as const)(
          "Rejects %s",
          async (_name, key, value) => {
            vi.stubEnv(key, value);

            await callEndpoint(
              endpoint,
              503
            );

            expectNoRecovery();

            expectNoRateLimit();
          }
        );

        it(
          "Allows recovery without webhook secret or publishable key",
          async () => {
            vi.stubEnv(
              "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
              undefined
            );

            setRecoveryResult(
              paidResult()
            );

            await callEndpoint(
              endpoint,
              200
            );

            expectRecoveryOnce();
          }
        );
      }
    );

    // ----------------------------------------------
    // 2. ORIGIN VALIDATION
    // ----------------------------------------------

    describe(
      "Origin validation",
      () => {
        it.each([
          [
            "missing origin",
            null,
          ],
          [
            "null origin",
            "null",
          ],
          [
            "untrusted origin",
            "https://evil.example",
          ],
          [
            "lookalike domain",
            "https://posting-global.test.evil.example",
          ],
          [
            "incorrect protocol",
            "http://posting-global.test",
          ],
          [
            "incorrect port",
            "https://posting-global.test:8443",
          ],
          [
            "origin containing path",
            `${SITE_URL}/order`,
          ],
          [
            "origin containing trailing slash",
            `${SITE_URL}/`,
          ],
          [
            "multiple origins",
            `${SITE_URL}, https://evil.example`,
          ],
        ])(
          "Rejects %s",
          async (_name, origin) => {
            await callEndpoint(
              endpoint,
              403,
              { origin }
            );

            expectNoRecovery();

            expectNoRateLimit();
          }
        );

        it.each([
          [
            "missing SITE_URL",
            undefined,
          ],
          [
            "empty SITE_URL",
            "",
          ],
          [
            "malformed URL",
            "not-a-url",
          ],
          [
            "insecure external URL",
            "http://posting-global.test",
          ],
          [
            "URL with credentials",
            "https://user:pass@posting-global.test",
          ],
          [
            "URL with query",
            `${SITE_URL}/?test=1`,
          ],
          [
            "URL with fragment",
            `${SITE_URL}/#test`,
          ],
          [
            "URL with path",
            `${SITE_URL}/order`,
          ],
          [
            "unsupported protocol",
            "ftp://posting-global.test",
          ],
        ] as const)(
          "Rejects %s configuration",
          async (_name, siteUrl) => {
            vi.stubEnv(
              "SITE_URL",
              siteUrl
            );

            await callEndpoint(
              endpoint,
              503
            );

            expectNoRecovery();

            expectNoRateLimit();
          }
        );

        it.each([
          "http://localhost:3000",
          "http://127.0.0.1:3000",
        ])(
          "Accepts development origin %s",
          async (origin) => {
            vi.stubEnv(
              "SITE_URL",
              origin
            );

            await callEndpoint(
              endpoint,
              202,
              { origin }
            );

            expectRecoveryOnce();
          }
        );

        it(
          "Accepts configured HTTPS origin with root slash",
          async () => {
            vi.stubEnv(
              "SITE_URL",
              `${SITE_URL}/`
            );

            await callEndpoint(
              endpoint,
              202
            );

            expectRecoveryOnce();
          }
        );
      }
    );

    // ----------------------------------------------
    // 3. RATE LIMITING
    // ----------------------------------------------

    describe(
      "Strict rate limiting",
      () => {
        it(
          "Uses the correct rate limit and fail-closed option",
          async () => {
            const req =
              createRequest(endpoint);

            const response =
              await handlers[endpoint](
                req
              );

            await expectResponse(
              response,
              202
            );

            expect(mocks.allow)
              .toHaveBeenCalledTimes(1);

            expect(mocks.allow)
              .toHaveBeenCalledWith(
                req,
                `stripe-${endpoint}`,
                endpoint === "reconcile"
                  ? 15
                  : 10,
                3600,
                {
                  failClosed: true,
                }
              );

            expectRecoveryOnce();
          }
        );

        it(
          "Rate limit denial blocks recovery",
          async () => {
            mocks.allow
              .mockResolvedValue(false);

            await callEndpoint(
              endpoint,
              429
            );

            expectNoRecovery();
          }
        );

        it(
          "Rate limiter failure blocks recovery",
          async () => {
            mocks.allow
              .mockRejectedValue(
                new Error(
                  PRIVATE_DATABASE_ERROR
                )
              );

            await callEndpoint(
              endpoint,
              503
            );

            expectNoRecovery();
          }
        );

        it(
          "Rate limit denial occurs before JSON processing",
          async () => {
            mocks.allow
              .mockResolvedValue(false);

            await callEndpoint(
              endpoint,
              429,
              {
                body: "invalid-json",
              }
            );

            expectNoRecovery();
          }
        );
      }
    );

    // ----------------------------------------------
    // 4. CONTENT TYPE AND REQUEST SIZE
    // ----------------------------------------------

    describe(
      "Request body protection",
      () => {
        it.each([
          null,
          "text/plain",
          "text/html",
          "application/xml",
          "application/x-www-form-urlencoded",
          "multipart/form-data",
        ])(
          "Rejects unsupported content type %s",
          async (contentType) => {
            // A null body avoids automatic
            // content-type insertion by Request.

            await callEndpoint(
              endpoint,
              415,
              {
                contentType,
                body:
                  contentType === null
                    ? null
                    : JSON.stringify({
                        token: TOKEN,
                      }),
              }
            );

            expectNoRecovery();
          }
        );

        it(
          "Accepts JSON content type with charset",
          async () => {
            await callEndpoint(
              endpoint,
              202,
              {
                contentType:
                  "application/json; charset=utf-8",
              }
            );

            expectRecoveryOnce();
          }
        );

        it(
          "Accepts case-insensitive JSON media type",
          async () => {
            await callEndpoint(
              endpoint,
              202,
              {
                contentType:
                  "Application/JSON",
              }
            );

            expectRecoveryOnce();
          }
        );

        it(
          "Rejects declared body larger than 4096 bytes",
          async () => {
            await callEndpoint(
              endpoint,
              413,
              {
                contentLength: "4097",
              }
            );

            expectNoRecovery();
          }
        );

        it(
          "Rejects actual body larger than 4096 bytes",
          async () => {
            await callEndpoint(
              endpoint,
              413,
              {
                body: "a".repeat(4097),
              }
            );

            expectNoRecovery();
          }
        );

        it(
          "Rejects oversized actual body despite smaller declared size",
          async () => {
            await callEndpoint(
              endpoint,
              413,
              {
                body: "a".repeat(4097),
                contentLength: "100",
              }
            );

            expectNoRecovery();
          }
        );

        it.each([
          "-1",
          "1.5",
          "abc",
          "1e3",
          "100, 200",
          "9007199254740992",
        ])(
          "Rejects invalid content length %s",
          async (contentLength) => {
            await callEndpoint(
              endpoint,
              400,
              {
                contentLength,
              }
            );

            expectNoRecovery();
          }
        );

        it.each([
          "1",
          "4096",
          "0",
        ])(
          "Rejects declared and actual byte count mismatch %s",
          async (contentLength) => {
            await callEndpoint(
              endpoint,
              400,
              {
                contentLength,
              }
            );

            expectNoRecovery();
          }
        );

        it(
          "Accepts matching content length",
          async () => {
            const body =
              JSON.stringify({
                token: TOKEN,
              });

            await callEndpoint(
              endpoint,
              202,
              {
                body,

                contentLength:
                  String(
                    Buffer.byteLength(body)
                  ),
              }
            );

            expectRecoveryOnce();
          }
        );

        it(
          "Accepts exactly 4096 valid JSON bytes",
          async () => {
            const json =
              JSON.stringify({
                token: TOKEN,
              });

            const body =
              json +
              " ".repeat(
                4096 -
                Buffer.byteLength(json)
              );

            await callEndpoint(
              endpoint,
              202,
              {
                body,
                contentLength: "4096",
              }
            );

            expectRecoveryOnce();
          }
        );

        it(
          "Measures UTF-8 bytes rather than character count",
          async () => {
            await callEndpoint(
              endpoint,
              413,
              {
                body: JSON.stringify({
                  token:
                    "\u00e9".repeat(2100),
                }),
              }
            );

            expectNoRecovery();
          }
        );

        it(
          "Rejects malformed UTF-8",
          async () => {
            await callEndpoint(
              endpoint,
              400,
              {
                body: new Uint8Array([
                  0xc3,
                  0x28,
                ]),
              }
            );

            expectNoRecovery();
          }
        );

        it(
          "Rejects absent request body",
          async () => {
            await callEndpoint(
              endpoint,
              400,
              {
                body: null,
              }
            );

            expectNoRecovery();
          }
        );

        it(
          "Rejects empty request body",
          async () => {
            await callEndpoint(
              endpoint,
              400,
              {
                body: "",
              }
            );

            expectNoRecovery();
          }
        );
      }
    );

    // ----------------------------------------------
    // 5. JSON VALIDATION
    // ----------------------------------------------

    describe(
      "JSON validation",
      () => {
        it.each([
          "{",
          "undefined",
          "null",
          "true",
          "123",
          '"token"',
          "[]",
          "{}",
          JSON.stringify([
            { token: TOKEN },
          ]),
          JSON.stringify({
            orderToken: TOKEN,
          }),
        ])(
          "Rejects invalid JSON shape %s",
          async (body) => {
            await callEndpoint(
              endpoint,
              400,
              { body }
            );

            expectNoRecovery();
          }
        );

        it.each([
          [
            "sessionId",
            SESSION_ID,
          ],
          [
            "paymentIntentId",
            INTENT_ID,
          ],
          [
            "amount",
            1,
          ],
          [
            "currency",
            "USD",
          ],
          [
            "country",
            "IN",
          ],
          [
            "verified",
            true,
          ],
          [
            "status",
            "paid",
          ],
          [
            "checkoutUrl",
            "https://evil.example",
          ],
          [
            "provider",
            "razorpay",
          ],
          [
            "email",
            PRIVATE_EMAIL,
          ],
          [
            "unexpected",
            null,
          ],
        ])(
          "Rejects customer-supplied %s",
          async (field, value) => {
            await callEndpoint(
              endpoint,
              400,
              {
                body: JSON.stringify({
                  token: TOKEN,
                  [String(field)]: value,
                }),
              }
            );

            expectNoRecovery();
          }
        );

        it(
          "Rejects extra prototype-related property",
          async () => {
            await callEndpoint(
              endpoint,
              400,
              {
                body:
                  `{"token":"${TOKEN}",` +
                  `"__proto__":{"verified":true}}`,
              }
            );

            expectNoRecovery();
          }
        );
      }
    );

    // ----------------------------------------------
    // 6. PRIVATE TOKEN VALIDATION
    // ----------------------------------------------

    describe(
      "Private token validation",
      () => {
        it.each([
          "",
          "a".repeat(19),
          "a".repeat(65),
          `${TOKEN}/`,
          `${TOKEN}?`,
          `${TOKEN} `,
          ` ${TOKEN}`,
          `${TOKEN}\n`,
          `${TOKEN}\u0000`,
          null,
          12345,
          true,
          {},
          [TOKEN],
        ])(
          "Rejects invalid token %#",
          async (token) => {
            await callEndpoint(
              endpoint,
              400,
              {
                body: JSON.stringify({
                  token,
                }),
              }
            );

            expectNoRecovery();
          }
        );

        it.each([
          "a".repeat(20),
          "a".repeat(64),
          "synthetic-token_with_valid_chars",
        ])(
          "Accepts valid token format %#",
          async (token) => {
            await callEndpoint(
              endpoint,
              202,
              {
                body: JSON.stringify({
                  token,
                }),
              }
            );

            expect(mocks.recover)
              .toHaveBeenCalledTimes(1);

            expect(mocks.recover)
              .toHaveBeenCalledWith(token);
          }
        );
      }
    );

    // ----------------------------------------------
    // 7. EXISTING PAYMENT RECOVERY
    // ----------------------------------------------

    describe(
      "Existing payment recovery",
      () => {
        it.each([
          "paid",
          "submitted",
          "in_progress",
          "delivered",
        ])(
          "Returns confirmed %s with launch flags disabled",
          async (status) => {
            setRecoveryResult(
              paidResult(status)
            );

            const body =
              await callEndpoint(
                endpoint,
                200
              );

            expect(body).toEqual({
              verified: true,
              status,
            });

            expectRecoveryOnce();

            expect(
              mocks.availabilityCalls
            ).toBe(0);
          }
        );

        it(
          "Returns pending for unresolved payment",
          async () => {
            setRecoveryResult({
              status: "pending",
            });

            const body =
              await callEndpoint(
                endpoint,
                202
              );

            expect(body.verified)
              .toBe(false);

            expect(body.status)
              .toBe("pending");

            expect(body.message)
              .toContain(
                "do not pay again"
              );

            expectRecoveryOnce();
          }
        );

        it(
          "Expired session requires manual support",
          async () => {
            setRecoveryResult({
              status: "expired",
            });

            const body =
              await callEndpoint(
                endpoint,
                409
              );

            expect(body.verified)
              .toBe(false);

            expect(body.status)
              .toBe("expired");

            expect(body.error)
              .toContain(
                "contact support"
              );

            expectRecoveryOnce();
          }
        );

        it(
          "Missing order returns minimal not-found response",
          async () => {
            setRecoveryResult({
              status: "not_found",
            });

            const body =
              await callEndpoint(
                endpoint,
                404
              );

            expect(body).toEqual({
              error: "Order not found.",
            });

            expectRecoveryOnce();
          }
        );

        it(
          "Privacy-deleted order uses the same not-found response",
          async () => {
            mocks.recover
              .mockResolvedValueOnce({
                status: "not_found",
              });

            const missing =
              await callEndpoint(
                endpoint,
                404
              );

            mocks.recover
              .mockResolvedValueOnce({
                status: "not_found",
              });

            const deleted =
              await callEndpoint(
                endpoint,
                404
              );

            expect(deleted)
              .toEqual(missing);

            expect(mocks.recover)
              .toHaveBeenCalledTimes(2);
          }
        );

        it(
          "Invalid association requires manual review",
          async () => {
            setRecoveryResult({
              status: "invalid",
            });

            const body =
              await callEndpoint(
                endpoint,
                409
              );

            expect(body.verified)
              .toBe(false);

            expect(body.error)
              .toContain(
                "manual payment review"
              );

            expectRecoveryOnce();
          }
        );
      }
    );

    // ----------------------------------------------
    // 8. SANDBOX RECHECKS
    // ----------------------------------------------

    describe(
      "Sandbox state revalidation",
      () => {
        it(
          "Blocks recovery when sandbox is disabled during rate limiting",
          async () => {
            mocks.allow
              .mockImplementation(
                async () => {
                  vi.stubEnv(
                    "STRIPE_SANDBOX_ENABLED",
                    "false"
                  );

                  return true;
                }
              );

            await callEndpoint(
              endpoint,
              503
            );

            expectNoRecovery();
          }
        );

        it.each([
          paidResult(),
          openResult(),
          { status: "pending" },
        ] satisfies StripeRecoveryResult[])(
          "Blocks response after sandbox is disabled %#",
          async (result) => {
            enableSimulatedUaeCheckout();

            mocks.recover
              .mockImplementation(
                async () => {
                  vi.stubEnv(
                    "STRIPE_SANDBOX_ENABLED",
                    "false"
                  );

                  return result;
                }
              );

            await callEndpoint(
              endpoint,
              503
            );

            expectRecoveryOnce();
          }
        );

        it(
          "Blocks response after environment becomes production",
          async () => {
            mocks.recover
              .mockImplementation(
                async () => {
                  vi.stubEnv(
                    "VERCEL_ENV",
                    "production"
                  );

                  return paidResult();
                }
              );

            await callEndpoint(
              endpoint,
              503
            );

            expectRecoveryOnce();
          }
        );
      }
    );

    // ----------------------------------------------
    // 9. FAILURE HANDLING AND RESPONSE PRIVACY
    // ----------------------------------------------

    describe(
      "Failure handling",
      () => {
        it(
          "Recovery exception returns safe service-unavailable response",
          async () => {
            mocks.recover
              .mockRejectedValue(
                new Error(
                  [
                    PRIVATE_DATABASE_ERROR,
                    SECRET_KEY,
                    TOKEN,
                    PRIVATE_EMAIL,
                    PRIVATE_PHONE,
                    SESSION_ID,
                    INTENT_ID,
                  ].join(" ")
                )
              );

            const body =
              await callEndpoint(
                endpoint,
                503
              );

            expect(
              Object.keys(body)
            ).toEqual(["error"]);

            expectRecoveryOnce();

            expect(errorSpy)
              .toHaveBeenCalled();
          }
        );

        it(
          "Unexpected recovery status fails closed",
          async () => {
            mocks.recover
              .mockResolvedValue({
                status: "unexpected",
                checkoutUrl: CHECKOUT_URL,
              });

            await callEndpoint(
              endpoint,
              503
            );

            expectRecoveryOnce();
          }
        );

        it(
          "Null recovery result fails closed",
          async () => {
            mocks.recover
              .mockResolvedValue(null);

            await callEndpoint(
              endpoint,
              503
            );

            expectRecoveryOnce();
          }
        );

        it(
          "Does not expose additional internal recovery fields",
          async () => {
            mocks.recover
              .mockResolvedValue({
                status: "paid",
                orderStatus: "paid",

                token: TOKEN,
                sessionId: SESSION_ID,
                paymentIntentId: INTENT_ID,
                checkoutUrl: CHECKOUT_URL,
                secretKey: SECRET_KEY,
                email: PRIVATE_EMAIL,
                phoneNumber: PRIVATE_PHONE,
                name: PRIVATE_NAME,
              });

            const body =
              await callEndpoint(
                endpoint,
                200
              );

            expect(body).toEqual({
              verified: true,
              status: "paid",
            });

            expectRecoveryOnce();
          }
        );
      }
    );
  }
);

// --------------------------------------------------
// RECONCILIATION-SPECIFIC SECURITY TESTS
// --------------------------------------------------

describe(
  "Stripe reconciliation API response protection",
  () => {
    it(
      "Open session never exposes checkout URL with launch disabled",
      async () => {
        setRecoveryResult(
          openResult()
        );

        const body =
          await callEndpoint(
            "reconcile",
            202
          );

        expect(body).toEqual({
          verified: false,
          status: "pending",

          message:
            "Your payment has not been confirmed. If money was deducted, please do not pay again.",
        });

        expectRecoveryOnce();

        expect(
          mocks.availabilityCalls
        ).toBe(0);
      }
    );

    it(
      "Open session never exposes checkout URL with simulated launch enabled",
      async () => {
        enableSimulatedUaeCheckout();

        setRecoveryResult(
          openResult()
        );

        const body =
          await callEndpoint(
            "reconcile",
            202
          );

        expect(body.status)
          .toBe("pending");

        expect(body.verified)
          .toBe(false);

        expectRecoveryOnce();

        expect(
          mocks.availabilityCalls
        ).toBe(0);
      }
    );

    it(
      "Reconciliation never exposes an unsafe URL",
      async () => {
        setRecoveryResult(
          openResult(
            "https://evil.example/payment"
          )
        );

        const body =
          await callEndpoint(
            "reconcile",
            202
          );

        expect(
          JSON.stringify(body)
        ).not.toContain(
          "evil.example"
        );

        expectRecoveryOnce();
      }
    );

    it(
      "Repeated reconciliation never returns checkout URL",
      async () => {
        setRecoveryResult(
          openResult()
        );

        const first =
          await callEndpoint(
            "reconcile",
            202
          );

        const second =
          await callEndpoint(
            "reconcile",
            202
          );

        expect(second)
          .toEqual(first);

        expect(mocks.recover)
          .toHaveBeenCalledTimes(2);
      }
    );

    it(
      "Confirmed payment is independent of checkout readiness",
      async () => {
        setRecoveryResult(
          paidResult()
        );

        const body =
          await callEndpoint(
            "reconcile",
            200
          );

        expect(body).toEqual({
          verified: true,
          status: "paid",
        });

        expect(
          mocks.availabilityCalls
        ).toBe(0);
      }
    );
  }
);

// --------------------------------------------------
// RETRY-SPECIFIC SECURITY TESTS
// --------------------------------------------------

describe(
  "Stripe retry API launch protection",
  () => {
    it(
      "Open session cannot be resumed with all launch flags disabled",
      async () => {
        setRecoveryResult(
          openResult()
        );

        const body =
          await callEndpoint(
            "retry",
            503
          );

        expect(body).toEqual({
          error:
            "Payment checkout is currently unavailable.",
        });

        expectRecoveryOnce();
      }
    );

    it(
      "Actual UAE implementation readiness controls retry",
      async () => {
        vi.stubEnv(
          "PREPAID_ENABLED",
          "true"
        );

        vi.stubEnv(
          "PREPAID_AE_ENABLED",
          "true"
        );

        setRecoveryResult(
          openResult()
        );

        const body = await callEndpoint(
          "retry",
          EXPECT_UAE_READY ? 200 : 503,
          {},
          EXPECT_UAE_READY
        );

        expect(body).toEqual(EXPECT_UAE_READY ? {
          provider: "stripe",
          verified: false,
          status: "open",
          checkoutUrl: CHECKOUT_URL,
        } : { error: "Payment checkout is currently unavailable." });

        expect(
          mocks.simulateUaeReadiness
        ).toBe(false);

        expect(
          mocks.availabilityCalls
        ).toBe(1);

        expectRecoveryOnce();
      }
    );

    it.each([
      [
        "global flag disabled",
        "PREPAID_ENABLED",
        "false",
      ],
      [
        "UAE flag disabled",
        "PREPAID_AE_ENABLED",
        "false",
      ],
      [
        "global flag missing",
        "PREPAID_ENABLED",
        undefined,
      ],
      [
        "UAE flag missing",
        "PREPAID_AE_ENABLED",
        undefined,
      ],
      [
        "incorrect global flag casing",
        "PREPAID_ENABLED",
        "TRUE",
      ],
      [
        "incorrect UAE flag casing",
        "PREPAID_AE_ENABLED",
        "TRUE",
      ],
    ] as const)(
      "Blocks checkout with %s",
      async (_name, key, value) => {
        enableSimulatedUaeCheckout();

        vi.stubEnv(key, value);

        setRecoveryResult(
          openResult()
        );

        await callEndpoint(
          "retry",
          503
        );

        expectRecoveryOnce();
      }
    );

    it(
      "India availability cannot authorize UAE checkout",
      async () => {
        mocks.simulateUaeReadiness =
          true;

        vi.stubEnv(
          "PREPAID_ENABLED",
          "true"
        );

        vi.stubEnv(
          "PREPAID_IN_ENABLED",
          "true"
        );

        vi.stubEnv(
          "PREPAID_AE_ENABLED",
          "false"
        );

        setRecoveryResult(
          openResult()
        );

        await callEndpoint(
          "retry",
          503
        );

        expectRecoveryOnce();
      }
    );

    it(
      "Pay-after flags cannot authorize prepaid checkout",
      async () => {
        mocks.simulateUaeReadiness =
          true;

        vi.stubEnv(
          "PAY_AFTER_ENABLED",
          "true"
        );

        vi.stubEnv(
          "PAY_AFTER_AE_ENABLED",
          "true"
        );

        setRecoveryResult(
          openResult()
        );

        await callEndpoint(
          "retry",
          503
        );

        expectRecoveryOnce();
      }
    );

    it.each([
      "PREPAID_ENABLED",
      "PREPAID_AE_ENABLED",
    ])(
      "Blocks checkout when %s changes during recovery",
      async (flag) => {
        enableSimulatedUaeCheckout();

        mocks.recover
          .mockImplementation(
            async () => {
              vi.stubEnv(
                flag,
                "false"
              );

              return openResult();
            }
          );

        await callEndpoint(
          "retry",
          503
        );

        expectRecoveryOnce();
      }
    );

    it(
      "Rechecks actual readiness when test override is removed during recovery",
      async () => {
        enableSimulatedUaeCheckout();

        mocks.recover
          .mockImplementation(
            async () => {
              mocks.simulateUaeReadiness =
                false;

              return openResult();
            }
          );

        const body = await callEndpoint(
          "retry",
          EXPECT_UAE_READY ? 200 : 503,
          {},
          EXPECT_UAE_READY
        );
        expect(body).toEqual(EXPECT_UAE_READY ? {
          provider: "stripe", verified: false, status: "open", checkoutUrl: CHECKOUT_URL,
        } : { error: "Payment checkout is currently unavailable." });

        expectRecoveryOnce();
      }
    );

    it(
      "Existing confirmed payment remains recoverable when launch is disabled",
      async () => {
        setRecoveryResult(
          paidResult()
        );

        const body =
          await callEndpoint(
            "retry",
            200
          );

        expect(body).toEqual({
          verified: true,
          status: "paid",
        });

        expect(
          mocks.availabilityCalls
        ).toBe(0);

        expectRecoveryOnce();
      }
    );
  }
);

// --------------------------------------------------
// HOSTED CHECKOUT URL SECURITY
// --------------------------------------------------

describe(
  "Stripe retry hosted checkout URL protection",
  () => {
    it(
      "Returns only the existing checkout URL when all simulated conditions allow",
      async () => {
        enableSimulatedUaeCheckout();

        setRecoveryResult(
          openResult()
        );

        const body =
          await callEndpoint(
            "retry",
            200,
            {},
            true
          );

        expect(body).toEqual({
          provider: "stripe",
          verified: false,
          status: "open",
          checkoutUrl: CHECKOUT_URL,
        });

        expectRecoveryOnce();

        expect(
          mocks.availabilityCalls
        ).toBe(1);
      }
    );

    it.each([
      null,
      undefined,
      12345,
      {},
      "",
      "not-a-url",
      "javascript:alert(1)",
      "http://checkout.stripe.com/c/pay/test",
      "https://evil.example/c/pay/test",
      "https://checkout.stripe.com.evil.example/c/pay/test",
      "https://checkout.stripe.com:8443/c/pay/test",
      "https://user@checkout.stripe.com/c/pay/test",
      "https://user:pass@checkout.stripe.com/c/pay/test",
      "https://checkout.stripe.com/invalid",
      "https://checkout.stripe.com/",
      "https://checkout.stripe.com/c/pay/" +
        "a".repeat(8192),
    ])(
      "Rejects unsafe checkout URL %#",
      async (checkoutUrl) => {
        enableSimulatedUaeCheckout();

        mocks.recover
          .mockResolvedValue({
            status: "open",
            sessionId: SESSION_ID,
            checkoutUrl,
          });

        const body =
          await callEndpoint(
            "retry",
            409
          );

        expect(body.verified)
          .toBe(false);

        expect(body.error)
          .toContain(
            "Unable to resume"
          );

        expectRecoveryOnce();
      }
    );

    it(
      "Does not expose internal fields when checkout resume succeeds",
      async () => {
        enableSimulatedUaeCheckout();

        mocks.recover
          .mockResolvedValue({
            ...openResult(),

            token: TOKEN,
            paymentIntentId: INTENT_ID,
            email: PRIVATE_EMAIL,
            phoneNumber: PRIVATE_PHONE,
            name: PRIVATE_NAME,
            secretKey: SECRET_KEY,
          });

        const body =
          await callEndpoint(
            "retry",
            200,
            {},
            true
          );

        expect(body).toEqual({
          provider: "stripe",
          verified: false,
          status: "open",
          checkoutUrl: CHECKOUT_URL,
        });

        expectRecoveryOnce();
      }
    );

    it(
      "Repeated retry returns the same existing checkout URL",
      async () => {
        enableSimulatedUaeCheckout();

        setRecoveryResult(
          openResult()
        );

        const first =
          await callEndpoint(
            "retry",
            200,
            {},
            true
          );

        const second =
          await callEndpoint(
            "retry",
            200,
            {},
            true
          );

        expect(second)
          .toEqual(first);

        expect(mocks.recover)
          .toHaveBeenCalledTimes(2);

        expect(mocks.recover)
          .toHaveBeenNthCalledWith(
            1,
            TOKEN
          );

        expect(mocks.recover)
          .toHaveBeenNthCalledWith(
            2,
            TOKEN
          );
      }
    );

    it(
      "Payment confirmed between retries never returns another checkout URL",
      async () => {
        enableSimulatedUaeCheckout();

        mocks.recover
          .mockResolvedValueOnce(
            openResult()
          )
          .mockResolvedValueOnce(
            paidResult()
          );

        await callEndpoint(
          "retry",
          200,
          {},
          true
        );

        const second =
          await callEndpoint(
            "retry",
            200
          );

        expect(second).toEqual({
          verified: true,
          status: "paid",
        });

        expect(mocks.recover)
          .toHaveBeenCalledTimes(2);
      }
    );

    it(
      "Expired session cannot be resumed even when checkout is enabled",
      async () => {
        enableSimulatedUaeCheckout();

        setRecoveryResult({
          status: "expired",
        });

        await callEndpoint(
          "retry",
          409
        );

        expect(
          mocks.availabilityCalls
        ).toBe(0);

        expectRecoveryOnce();
      }
    );

    it(
      "Processing payment cannot be resumed even when checkout is enabled",
      async () => {
        enableSimulatedUaeCheckout();

        setRecoveryResult({
          status: "pending",
        });

        await callEndpoint(
          "retry",
          202
        );

        expect(
          mocks.availabilityCalls
        ).toBe(0);

        expectRecoveryOnce();
      }
    );

    it(
      "Invalid payment cannot be resumed even when checkout is enabled",
      async () => {
        enableSimulatedUaeCheckout();

        setRecoveryResult({
          status: "invalid",
        });

        await callEndpoint(
          "retry",
          409
        );

        expectRecoveryOnce();
      }
    );

    it(
      "Missing order cannot be resumed even when checkout is enabled",
      async () => {
        enableSimulatedUaeCheckout();

        setRecoveryResult({
          status: "not_found",
        });

        await callEndpoint(
          "retry",
          404
        );

        expectRecoveryOnce();
      }
    );
  }
);

// Actual availability integration (no readiness override).
describe("Actual UAE recovery availability", () => {
  beforeEach(() => {
    mocks.simulateUaeReadiness = false;
    vi.stubEnv("PREPAID_ENABLED", "true");
    vi.stubEnv("PREPAID_AE_ENABLED", "true");
  });

  it.each(["PREPAID_ENABLED", "PREPAID_AE_ENABLED"])(
    "Actual %s disabled blocks retry", async (flag) => {
      vi.stubEnv(flag, "false");
      setRecoveryResult(openResult());
      await callEndpoint("retry", 503);
      expectRecoveryOnce();
    }
  );

  it.each(["PREPAID_ENABLED", "PREPAID_AE_ENABLED"])(
    "Actual %s change during recovery blocks retry", async (flag) => {
      mocks.recover.mockImplementation(async () => {
        vi.stubEnv(flag, "false");
        return openResult();
      });
      await callEndpoint("retry", 503);
      expectRecoveryOnce();
    }
  );

  it("Actual India country flag does not control UAE retry", async () => {
    vi.stubEnv("PREPAID_IN_ENABLED", "false");
    setRecoveryResult(openResult());
    const body = await callEndpoint("retry", EXPECT_UAE_READY ? 200 : 503, {}, EXPECT_UAE_READY);
    expect(body).toEqual(EXPECT_UAE_READY ? {
      provider: "stripe", verified: false, status: "open", checkoutUrl: CHECKOUT_URL,
    } : { error: "Payment checkout is currently unavailable." });
    expectRecoveryOnce();
  });

  it("Actual reconciliation never exposes an open checkout URL", async () => {
    setRecoveryResult(openResult());
    await callEndpoint("reconcile", 202);
    expect(mocks.availabilityCalls).toBe(0);
    expectRecoveryOnce();
  });
});
