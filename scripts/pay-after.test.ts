import {
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const m = vi.hoisted(() => ({
  db: vi.fn(),
  sql: vi.fn(),
  tx: vi.fn(),
  begin: vi.fn(),
  allow: vi.fn(),
  turnstile: vi.fn(),
  available: vi.fn(),
  global: vi.fn(),
  guard: vi.fn(),
  checkout: vi.fn(),
  provider: vi.fn(),
  whatsapp: vi.fn(),
  sandbox: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: m.db,
}));

vi.mock("@/lib/rate-limit", () => ({
  allow: m.allow,
}));

vi.mock("@/lib/turnstile", () => ({
  verifyTurnstile: m.turnstile,
}));

vi.mock("@/config/payment-availability", () => ({
  isPayAfterGloballyEnabled: m.global,
  isPayAfterAvailable: m.available,
  isPaymentCheckoutAvailable: m.available,
}));

vi.mock("@/lib/admin-auth", () => ({
  guardAdminApi: m.guard,
  adminResponseHeaders: () => ({
    "Cache-Control": "no-store",
  }),
}));

vi.mock("@/lib/whatsapp", () => ({
  createServiceWhatsAppLink: m.whatsapp,
}));

vi.mock("@/lib/payments", () => ({
  createCheckout: m.checkout,
  resolvePaymentProvider: m.provider,
}));

vi.mock("@/lib/payments/razorpay", () => ({
  isRazorpaySandboxEnabled: m.sandbox,
}));

vi.mock("@/lib/payments/stripe", () => ({
  isStripeSandboxEnabled: m.sandbox,
  isStripeCheckoutSessionId: (v: unknown) =>
    typeof v === "string" &&
    /^cs_test_[A-Za-z0-9]+$/.test(v),
  isStripePaymentIntentId: (v: unknown) =>
    typeof v === "string" &&
    /^pi_[A-Za-z0-9]+$/.test(v),
}));

vi.mock("@/lib/tokens", () => ({
  randomToken: () => "TestPrivateOrderToken123456789",
}));

import { POST as service } from
  "@/app/api/service-request/route";

import { POST as paymentLink } from
  "@/app/api/admin/service-requests/payment-link/route";

import { markPayAfterOrderPaid as confirm } from
  "@/lib/payments/pay-after-confirmation";

const SITE = "https://example.test";
const ID = "11111111-1111-4111-8111-111111111111";
const RID = "22222222-2222-4222-8222-222222222222";
const REF = "PG-REQ-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const TOKEN = "TestPrivateOrderToken123456789";

function req(body: unknown, origin = SITE) {
  return new Request(SITE, {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

function customer(extra = {}) {
  return req({
    country: "IN",
    turnstileToken: "test-token",
    ...extra,
  });
}

function admin(extra = {}) {
  return req({
    publicReference: REF,
    ...extra,
  });
}

function payment(extra = {}) {
  return {
    orderId: ID,
    provider: "razorpay",
    providerOrderId: "order_Test123",
    providerRef: "pay_Test123",
    amount: 70000,
    ...extra,
  } as Parameters<typeof confirm>[0];
}

function query(s: TemplateStringsArray) {
  return s.join("?")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function queries() {
  return m.tx.mock.calls.map(c => query(c[0]));
}

function locks(q: string) {
  return q.startsWith("set local") ||
    q.startsWith("lock table");
}

function confirmation(
  orders = 1,
  converted = 1,
  requests = 1
) {
  m.tx.mockImplementation(async (s) => {
    const q = query(s);

    if (locks(q)) return [];

    if (
      q ===
        "select r.id from public.reports r inner join public.orders o on o.report_id = r.id where o.id = ?::uuid for update of r" ||
      q ===
        "select rr.id from public.report_requests rr inner join public.orders o on o.report_request_id = rr.id where o.id = ?::uuid for update of rr"
    ) {
      return [];
    }

    // Direct orders do not require ATS conversion.

    if (
      q ===
      "select id, source, report_id, report_request_id from public.orders where id = ?::uuid for update"
    ) {
      return orders === 1
        ? [{
            id: ID,
            source: "direct",
            report_id: null,
            report_request_id: null,
          }]
        : [];
    }

    if (
      q ===
      "select id from public.service_requests where order_id = ?::uuid for update"
    )
      return Array.from(
        { length: requests },
        () => ({ id: RID })
      );

    if (q.startsWith("update public.orders")) {
      expect(q).toContain("and payment_mode = ?");
      return Array.from(
        { length: orders },
        () => ({ id: ID })
      );
    }

    if (q.startsWith("update public.service_requests")) {
      expect(q).toContain("and o.payment_mode = ?");
      return Array.from(
        { length: converted },
        () => ({ id: RID })
      );
    }

    throw new Error(`Unexpected SQL: ${q}`);
  });
}

beforeEach(() => {
  vi.resetAllMocks();

  vi.stubEnv("SITE_URL", SITE);
  vi.stubEnv("VERCEL_ENV", "development");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "test-secret");

  vi.stubEnv("PREPAID_ENABLED", "false");
  vi.stubEnv("PREPAID_IN_ENABLED", "false");
  vi.stubEnv("PREPAID_AE_ENABLED", "false");
  vi.stubEnv("PAY_AFTER_ENABLED", "false");
  vi.stubEnv("PAY_AFTER_IN_ENABLED", "false");
  vi.stubEnv("PAY_AFTER_AE_ENABLED", "false");

  m.allow.mockResolvedValue(true);
  m.turnstile.mockResolvedValue(true);
  m.available.mockReturnValue(true);
  m.global.mockReturnValue(true);
  m.sandbox.mockReturnValue(true);
  m.guard.mockReturnValue(null);
  m.provider.mockReturnValue("razorpay");

  m.whatsapp.mockReturnValue(
    `https://wa.me/919876543210?text=${REF}`
  );

  m.checkout.mockResolvedValue({
    provider: "razorpay",
    url: `${SITE}/order/${TOKEN}`,
  });

  m.tx.mockResolvedValue([
    { public_reference: REF },
  ]);

  m.sql.mockResolvedValue([{ id: RID }]);

  m.begin.mockImplementation(
    async (callback) => callback(m.tx)
  );

  m.db.mockReturnValue(
    Object.assign(m.sql, { begin: m.begin })
  );

  vi.stubGlobal("fetch", vi.fn(() => {
    throw new Error("Unexpected network request");
  }));

  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("6G.2 - Service request", () => {
  it("PA01 - Invalid origin rejected", async () => {
    const r = await service(req({}, "https://evil.test"));
    expect(r.status).toBe(403);
    expect(m.db).not.toHaveBeenCalled();
  });

  it("PA02 - Disabled global availability", async () => {
    m.global.mockReturnValue(false);
    expect((await service(customer())).status).toBe(503);
    expect(m.db).not.toHaveBeenCalled();
  });

  it("PA03 - Rate limit enforced", async () => {
    m.allow.mockResolvedValue(false);
    expect((await service(customer())).status).toBe(429);
    expect(m.db).not.toHaveBeenCalled();
  });

  it.each([
    { country: "US" },
    { country: null },
    { turnstileToken: "" },
    { turnstileToken: null },
    { turnstileToken: "x".repeat(2049) },
    { amount: 1 },
    { status: "paid" },
    { payment_option: "prepaid" },
    { orderId: ID },
    { email: "test@example.test" },
  ])("PA04 - Invalid fields rejected: %j", async (extra) => {
    expect((await service(customer(extra))).status).toBe(400);
    expect(m.db).not.toHaveBeenCalled();
  });

  it("PA05 - Disabled country rejected", async () => {
    m.available.mockReturnValue(false);
    expect((await service(customer())).status).toBe(503);
    expect(m.db).not.toHaveBeenCalled();
  });

  it("PA06 - Missing Turnstile secret", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    expect((await service(customer())).status).toBe(503);
    expect(m.db).not.toHaveBeenCalled();
  });

  it("PA07 - Failed Turnstile rejected", async () => {
    m.turnstile.mockResolvedValue(false);
    expect((await service(customer())).status).toBe(403);
    expect(m.db).not.toHaveBeenCalled();
  });

  it.each([
    ["IN", "INR", 70000],
    ["AE", "AED", 3000],
  ])("PA08 - Server pricing for %s", async (
    country, currency, amount
  ) => {
    const r = await service(customer({ country }));
    expect(r.status).toBe(201);

    expect(await r.json()).toEqual({
      ok: true,
      publicReference: REF,
      whatsappUrl: `https://wa.me/919876543210?text=${REF}`,
    });

    const call = m.tx.mock.calls[0];
    expect(call.slice(1)).toEqual([
      country, currency, amount,
    ]);

    expect(query(call[0])).toContain("'pay_after'");
    expect(query(call[0])).toContain("'requested'");
    expect(m.checkout).not.toHaveBeenCalled();
  });

  it("PA09 - Invalid WhatsApp URL fails closed", async () => {
    m.whatsapp.mockReturnValue("https://evil.test");
    expect((await service(customer())).status).toBe(503);
  });

  it("PA10 - Database failure fails closed", async () => {
    m.begin.mockRejectedValue(new Error("DB failure"));
    expect((await service(customer())).status).toBe(503);
  });

  it("PA11 - Invalid returned reference rejected", async () => {
    m.tx.mockResolvedValue([{ public_reference: "invalid" }]);
    expect((await service(customer())).status).toBe(503);
  });
});

describe("6G.2 - Discontinued automatic payment links", () => {
  function expectNoSideEffects() {
    expect(m.db).not.toHaveBeenCalled();
    expect(m.begin).not.toHaveBeenCalled();
    expect(m.tx).not.toHaveBeenCalled();
    expect(m.sql).not.toHaveBeenCalled();
    expect(m.checkout).not.toHaveBeenCalled();
    expect(m.provider).not.toHaveBeenCalled();
    expect(m.whatsapp).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  }

  it.each([401, 403])(
    "rejects unauthorized or forbidden requests: %s",
    async (status) => {
      m.guard.mockReturnValue(
        new Response(null, { status })
      );

      const response = await paymentLink(admin());

      expect(response.status).toBe(status);
      expect(m.guard).toHaveBeenCalledTimes(1);

      expectNoSideEffects();
    }
  );

  it.each([
    ["development", "false"],
    ["development", "true"],
    ["preview", "false"],
    ["preview", "true"],
    ["production", "false"],
    ["production", "true"],
  ])(
    "keeps automatic payment links disabled in %s with flag %s",
    async (environment, enabled) => {
      vi.stubEnv("VERCEL_ENV", environment);
      vi.stubEnv("PAY_AFTER_ENABLED", enabled);

      const response = await paymentLink(admin());

      expect(response.status).toBe(410);
      expect(await response.json()).toMatchObject({
        ok: false,
        error: expect.any(String),
      });

      expect(response.headers.get("Cache-Control"))
        .toContain("no-store");

      expectNoSideEffects();
    }
  );

  it.each([
    {},
    { country: "IN" },
    { country: "AE" },
    { amount: 70000 },
    { amount: 3000 },
    { amount: 1 },
    { status: "paid" },
    { orderId: ID },
    { publicReference: "invalid" },
    { provider: "razorpay" },
    { provider: "stripe" },
    { payment_option: "prepaid" },
    { payment_option: "pay_after" },
    { payment_mode: "live" },
    { payment_mode: "test" },
    { payment_mode: "dev" },
    { payment_mode: null },
    { checkout_creation_status: "created" },
    { checkout_creation_status: "creating" },
    { checkout_creation_status: "review_required" },
    { reused: true },
    { force: true },
    { retry: true },
    { paid: true },
    { confirmed: true },
  ])(
    "cannot reactivate automatic payment links: %j",
    async (extra) => {
      vi.stubEnv("PAY_AFTER_ENABLED", "true");

      const response = await paymentLink(admin(extra));

      expect(response.status).toBe(410);

      expectNoSideEffects();
    }
  );

  it("does not parse malformed payment requests", async () => {
    const response = await paymentLink(
      new Request(SITE, {
        method: "POST",
        headers: {
          origin: SITE,
          "content-type": "application/json",
        },
        body: "{invalid-json",
      })
    );

    expect(response.status).toBe(410);

    expectNoSideEffects();
  });
});

describe("6G.3 - Payment confirmation", () => {
  it.each([
    { orderId: "invalid" },
    { amount: 0 },
    { amount: -1 },
    { amount: 1.5 },
    { amount: 2147483648 },
    { amount: NaN },
    { provider: "dev" },
    { providerOrderId: "invalid" },
    { providerRef: "invalid" },
    {
      provider: "stripe",
      providerOrderId: "cs_live_Test123",
      providerRef: "pi_Test123",
    },
  ])("PA24 - Invalid confirmation: %j", async (extra) => {
    await expect(confirm(payment(extra))).rejects.toThrow();
    expect(m.db).not.toHaveBeenCalled();
  });

  it("PA25 - Sandbox protection", async () => {
    m.sandbox.mockReturnValue(false);
    await expect(confirm(payment())).rejects.toThrow();
    expect(m.db).not.toHaveBeenCalled();
  });

  it("PA26 - Razorpay confirmation", async () => {
    confirmation();

    expect(await confirm(payment())).toBe(true);

    const q = queries().find(
      x => x.startsWith("update public.orders")
    );

    expect(q).toContain("payment_option = 'pay_after'");
    expect(q).toContain("paid_at is null");
    expect(q).toContain("provider_ref is null");
    expect(q).toContain("status = 'pending'");
    expect(q).toContain("amount = ?");
  });

  it("PA27 - Stripe confirmation", async () => {
    confirmation();

    expect(await confirm(payment({
      provider: "stripe",
      providerOrderId: "cs_test_Test123",
      providerRef: "pi_Test123",
      amount: 3000,
    }))).toBe(true);

    const call = m.tx.mock.calls.find(
      c => query(c[0]).startsWith("update public.orders")
    );

    expect(call?.slice(1)).toEqual([
      "pi_Test123",
      ID,
      "stripe",
      "test",
      "cs_test_Test123",
      "AE",
      "AED",
      3000,
    ]);
  });

  it("PA28 - Unmatched order cannot convert request", async () => {
    confirmation(0);

    expect(await confirm(payment())).toBe(false);

    expect(queries().some(
      q => q.startsWith("update public.service_requests")
    )).toBe(false);
  });

  it("PA29 - Duplicate association rejected", async () => {
    confirmation(1, 1, 2);
    await expect(confirm(payment())).rejects.toThrow();

    expect(queries().some(
      q => q.startsWith("update public.orders")
    )).toBe(false);
  });

  it("PA30 - Unexpected order count rejected", async () => {
    confirmation(2);
    await expect(confirm(payment())).rejects.toThrow();
  });

  it("PA31 - Unexpected conversion count rejected", async () => {
    confirmation(1, 2);
    await expect(confirm(payment())).rejects.toThrow();
  });

  it("PA32 - Missing conversion preserves financial record", async () => {
    confirmation(1, 0);

    expect(await confirm(payment())).toBe(true);
    expect(console.warn).toHaveBeenCalled();
  });

  it("PA33 - Confirmation independent of launch flags", async () => {
    confirmation();

    expect(process.env.PAY_AFTER_ENABLED).toBe("false");
    expect(await confirm(payment())).toBe(true);
  });

  it("PA34 - Transaction lock order", async () => {
    confirmation();
    await confirm(payment());

    expect(queries().slice(0, 4)).toEqual([
      "set local lock_timeout = '5s'",
      "set local statement_timeout = '15s'",
      "lock table public.reports, public.report_requests, public.leads, public.orders in row exclusive mode",
      "lock table public.service_requests in row exclusive mode",
    ]);
  });

  it("PA35 - Transaction failure propagates", async () => {
    m.begin.mockRejectedValue(new Error("Transaction failed"));
    await expect(confirm(payment())).rejects.toThrow();
  });
});

describe("6G.4 - Confirmation privacy safeguards", () => {
  it("PA36 - Deleted customer status preserved by SQL", async () => {
    confirmation(1, 0);
    await confirm(payment());

    const q = queries().find(
      x => x.startsWith("update public.orders")
    );

    expect(q).toContain("@deleted.invalid");
    expect(q).toContain("then status");
    expect(q).toContain("paid_at = now()");
  });

  it("PA37 - Conversion requires valid checkout", async () => {
    confirmation();
    await confirm(payment());

    const q = queries().find(
      x => x.startsWith("update public.service_requests")
    );

    expect(q).toContain("'awaiting_payment'");
    expect(q).toContain("'created'");
    expect(q).toContain("checkout_attempt_id is not null");
    expect(q).toContain("checkout_started_at is not null");
    expect(q).toContain("checkout_completed_at is not null");
    expect(q).toContain("o.status = 'paid'");
    expect(q).toContain("o.paid_at is not null");
    expect(q).toContain("o.terms_accepted_at = sr.terms_accepted_at");
    expect(q).toContain("@deleted.invalid");
  });

  it("PA38 - Conversion failure propagates inside transaction", async () => {
    confirmation();

    const original = m.tx.getMockImplementation()!;

    m.tx.mockImplementation(async (s, ...values) => {
      if (
        query(s).startsWith("update public.service_requests")
      ) {
        throw new Error("Conversion failed");
      }

      return original(s, ...values);
    });

    await expect(confirm(payment())).rejects.toThrow(
      "Conversion failed"
    );

    expect(m.begin).toHaveBeenCalledTimes(1);
  });

  it("PA39 - Confirmation does not create checkout", async () => {
    confirmation();
    await confirm(payment());

    expect(m.checkout).not.toHaveBeenCalled();
    expect(m.whatsapp).not.toHaveBeenCalled();
  });
});
beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("PAYMENT_PROVIDER", "razorpay");

  vi.stubEnv("RAZORPAY_SANDBOX_ENABLED", "true");
  vi.stubEnv("RAZORPAY_LIVE_ENABLED", "false");

  vi.stubEnv("STRIPE_SANDBOX_ENABLED", "true");
  vi.stubEnv("STRIPE_LIVE_ENABLED", "false");
});