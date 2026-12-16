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
const TERMS = "2026-12-15T10:00:00.000Z";
const LEAD_ID = "33333333-3333-4333-8333-333333333333";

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

function row(extra = {}) {
  return {
    id: RID,
    public_reference: REF,
    order_id: null,
    lead_id: LEAD_ID,
    report_id: null,
    report_request_id: null,
    name: "Test Customer",
    email: null,
    phone_number: "+919876543210",
    country: "IN",
    currency: "INR",
    amount: 70000,
    payment_option: "pay_after",
    status: "resume_ready",
    source: "direct",
    terms_accepted_at: TERMS,
    contacted_at: TERMS,
    whatsapp_confirmed_at: TERMS,
    checkout_creation_status: "not_started",
    ...extra,
  };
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

function claimReportLock(q: string) {
  return (
    q ===
      "select r.id from public.reports r inner join public.service_requests sr on sr.report_id = r.id where sr.public_reference = ? for update of r" ||
    q ===
      "select rr.id from public.report_requests rr inner join public.service_requests sr on sr.report_request_id = rr.id where sr.public_reference = ? for update of rr"
  );
}

function customerAssociationQuery(q: string) {
  return (
    q.startsWith("select sr.id from public.service_requests sr") &&
    q.includes("inner join public.leads l") &&
    q.endsWith("for update of l")
  );
}

function customerAssociation(request: ReturnType<typeof row>) {
  const eligible =
    request.lead_id === LEAD_ID &&
    typeof request.name === "string" &&
    request.name.trim().length > 0 &&
    request.name.trim().length <= 100 &&
    request.name.trim().toLowerCase() === "test customer" &&
    typeof request.phone_number === "string" &&
    /^[+][1-9][0-9]{7,14}$/.test(request.phone_number) &&
    request.phone_number === "+919876543210" &&
    request.contacted_at !== null &&
    request.whatsapp_confirmed_at !== null &&
    request.terms_accepted_at !== null &&
    !String(request.email ?? "")
      .toLowerCase()
      .endsWith("@deleted.invalid") &&
    ["direct", "manual"].includes(request.source) &&
    request.report_id === null &&
    request.report_request_id === null;

  return eligible ? [{ id: request.id }] : [];
}

function claim(extra = {}) {
  m.tx.mockImplementation(async (s) => {
    const q = query(s);

    if (locks(q)) return [];

    if (claimReportLock(q)) return [];

    if (customerAssociationQuery(q)) {
      return customerAssociation(row(extra));
    }

    if (
      q.includes("from public.service_requests") &&
      q.endsWith("for update")
    ) return [row(extra)];

    if (q.startsWith("insert into public.orders"))
      return [{ id: ID }];

    if (q.startsWith("update public.service_requests"))
      return [{ id: RID }];

    throw new Error(`Unexpected SQL: ${q}`);
  });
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

describe("6G.2 - Executive payment link", () => {
  beforeEach(() => {
    vi.stubEnv("PAY_AFTER_ENABLED", "true");
    claim();
  });

  it("PA12 - Unauthorized administrator rejected", async () => {
    m.guard.mockReturnValue(
      new Response(null, { status: 401 })
    );

    expect((await paymentLink(admin())).status).toBe(401);
    expect(m.db).not.toHaveBeenCalled();
  });

  it("PA13 - Disabled global flag rejected", async () => {
    vi.stubEnv("PAY_AFTER_ENABLED", "false");
    expect((await paymentLink(admin())).status).toBe(503);
    expect(m.db).not.toHaveBeenCalled();
  });

  it("PA14 - Rate limit enforced", async () => {
    m.allow.mockResolvedValue(false);
    expect((await paymentLink(admin())).status).toBe(429);
    expect(m.db).not.toHaveBeenCalled();
  });

  it.each([
    { publicReference: "invalid" },
    { amount: 1 },
    { status: "paid" },
    { orderId: ID },
  ])("PA15 - Invalid admin fields: %j", async (extra) => {
    expect((await paymentLink(admin(extra))).status).toBe(400);
    expect(m.db).not.toHaveBeenCalled();
  });

  it.each([
    { terms_accepted_at: null },
    { name: null },
    { phone_number: null },
    { phone_number: "123" },
    { email: "deleted@deleted.invalid" },
    { status: "requested" },
    { status: "in_progress" },
    { status: "converted" },
    { status: "cancelled" },
    { payment_option: "prepaid" },
    { country: "US" },
    { source: "invalid" },
    { checkout_creation_status: "creating" },
    { checkout_creation_status: "review_required" },
    { order_id: ID },
  ])("PA16 - Ineligible request: %j", async (extra) => {
    claim(extra);
    expect((await paymentLink(admin())).status).toBe(409);
    expect(m.checkout).not.toHaveBeenCalled();
  });

  it("PA17 - Country checkout disabled", async () => {
    m.available.mockReturnValue(false);
    expect((await paymentLink(admin())).status).toBe(503);
    expect(m.checkout).not.toHaveBeenCalled();
  });

  it("PA18 - Creates Indian payment link", async () => {
    const r = await paymentLink(admin());

    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({
      ok: true,
      reused: false,
      publicReference: REF,
      country: "IN",
      currency: "INR",
      amount: 70000,
      paymentUrl: `${SITE}/order/${TOKEN}`,
    });

    expect(m.checkout).toHaveBeenCalledTimes(1);
    expect(m.checkout).toHaveBeenCalledWith(
      expect.objectContaining({
        id: ID,
        amount: 70000,
        provider: "razorpay",
        paymentOption: "pay_after",
      })
    );
  });

  it("PA19 - Creates UAE payment link", async () => {
    claim({
      country: "AE",
      currency: "AED",
      amount: 3000,
    });

    m.provider.mockReturnValue("stripe");
    m.checkout.mockResolvedValue({
      provider: "stripe",
      url: `${SITE}/order/${TOKEN}`,
    });

    expect((await paymentLink(admin())).status).toBe(201);

    expect(m.checkout).toHaveBeenCalledWith(
      expect.objectContaining({
        country: "AE",
        currency: "AED",
        amount: 3000,
        provider: "stripe",
        paymentOption: "pay_after",
      })
    );
  });

  it("PA20 - Gateway failure requires review", async () => {
    m.checkout.mockRejectedValue(new Error("Gateway failure"));

    expect((await paymentLink(admin())).status).toBe(503);
    expect(m.checkout).toHaveBeenCalledTimes(1);

    expect(query(m.sql.mock.calls[0][0]))
      .toContain("'review_required'");
  });

  it("PA21 - Incorrect checkout URL rejected", async () => {
    m.checkout.mockResolvedValue({
      provider: "razorpay",
      url: "https://evil.test",
    });

    expect((await paymentLink(admin())).status).toBe(503);
    expect(query(m.sql.mock.calls[0][0]))
      .toContain("'review_required'");
  });

  it("PA22 - Checkout claim lock order", async () => {
    await paymentLink(admin());

    expect(queries().slice(0, 4)).toEqual([
      "set local lock_timeout = '5s'",
      "set local statement_timeout = '15s'",
      "lock table public.reports, public.report_requests, public.leads, public.orders in row exclusive mode",
      "lock table public.service_requests in row exclusive mode",
    ]);
  });

  it("PA23 - Existing checkout reused", async () => {
    m.tx.mockImplementation(async (s) => {
      const q = query(s);

      if (locks(q)) return [];

      if (claimReportLock(q)) return [];

      if (customerAssociationQuery(q)) {
        return customerAssociation(row({
          order_id: ID,
          status: "awaiting_payment",
          checkout_creation_status: "created",
        }));
      }

      if (
        q.includes("from public.service_requests") &&
        q.endsWith("for update")
      ) {
        return [row({
          order_id: ID,
          status: "awaiting_payment",
          checkout_creation_status: "created",
        })];
      }

      if (q.includes("from public.orders")) {
        return [{
          id: ID,
          token: TOKEN,
          country: "IN",
          currency: "INR",
          amount: 70000,
          provider: "razorpay",
          payment_mode: "test",
          provider_order_id: "order_Test123",
          provider_ref: null,
          payment_option: "pay_after",
          status: "pending",
          paid_at: null,
          email: null,
        }];
      }

      throw new Error("Unexpected query");
    });

    const r = await paymentLink(admin());

    expect(r.status).toBe(200);
    expect((await r.json()).reused).toBe(true);
    expect(m.checkout).not.toHaveBeenCalled();
  });

  it("PA23A - Reject live order in test mode", async () => {
    m.tx.mockImplementation(async (s) => {
      const q = query(s);

      if (locks(q)) return [];

      if (claimReportLock(q)) return [];

      if (customerAssociationQuery(q)) {
        return customerAssociation(row({
          order_id: ID,
          status: "awaiting_payment",
          checkout_creation_status: "created",
        }));
      }

      if (
        q.includes("from public.service_requests") &&
        q.endsWith("for update")
      ) {
        return [row({
          order_id: ID,
          status: "awaiting_payment",
          checkout_creation_status: "created",
        })];
      }

      if (q.includes("from public.orders")) {
        return [{
          id: ID,
          token: TOKEN,
          country: "IN",
          currency: "INR",
          amount: 70000,
          provider: "razorpay",
          payment_mode: "live",
          provider_order_id: "order_Test123",
          provider_ref: null,
          payment_option: "pay_after",
          status: "pending",
          paid_at: null,
          email: null,
        }];
      }

      throw new Error("Unexpected query");
    });

    const r = await paymentLink(admin());

    expect(r.status).toBe(409);
    expect(m.checkout).not.toHaveBeenCalled();
  });

  it("PA23B - Reject development payment mode", async () => {
    m.tx.mockImplementation(async (s) => {
      const q = query(s);

      if (locks(q)) return [];

      if (claimReportLock(q)) return [];

      if (customerAssociationQuery(q)) {
        return customerAssociation(row({
          order_id: ID,
          status: "awaiting_payment",
          checkout_creation_status: "created",
        }));
      }

      if (
        q.includes("from public.service_requests") &&
        q.endsWith("for update")
      ) {
        return [row({
          order_id: ID,
          status: "awaiting_payment",
          checkout_creation_status: "created",
        })];
      }

      if (q.includes("from public.orders")) {
        return [{
          id: ID,
          token: TOKEN,
          country: "IN",
          currency: "INR",
          amount: 70000,
          provider: "razorpay",
          payment_mode: "dev",
          provider_order_id: "order_Test123",
          provider_ref: null,
          payment_option: "pay_after",
          status: "pending",
          paid_at: null,
          email: null,
        }];
      }

      throw new Error("Unexpected query");
    });

    const r = await paymentLink(admin());

    expect(r.status).toBe(409);
    expect(m.checkout).not.toHaveBeenCalled();
  });

  it("PA23C - Reject unclassified payment mode", async () => {
    m.tx.mockImplementation(async (s) => {
      const q = query(s);

      if (locks(q)) return [];

      if (claimReportLock(q)) return [];

      if (customerAssociationQuery(q)) {
        return customerAssociation(row({
          order_id: ID,
          status: "awaiting_payment",
          checkout_creation_status: "created",
        }));
      }

      if (
        q.includes("from public.service_requests") &&
        q.endsWith("for update")
      ) {
        return [row({
          order_id: ID,
          status: "awaiting_payment",
          checkout_creation_status: "created",
        })];
      }

      if (q.includes("from public.orders")) {
        return [{
          id: ID,
          token: TOKEN,
          country: "IN",
          currency: "INR",
          amount: 70000,
          provider: "razorpay",
          payment_mode: null,
          provider_order_id: "order_Test123",
          provider_ref: null,
          payment_option: "pay_after",
          status: "pending",
          paid_at: null,
          email: null,
        }];
      }

      throw new Error("Unexpected query");
    });

    const r = await paymentLink(admin());

    expect(r.status).toBe(409);
    expect(m.checkout).not.toHaveBeenCalled();
  });

  it("PA23D - Reject invalid payment mode", async () => {
    m.tx.mockImplementation(async (s) => {
      const q = query(s);

      if (locks(q)) return [];

      if (claimReportLock(q)) return [];

      if (customerAssociationQuery(q)) {
        return customerAssociation(row({
          order_id: ID,
          status: "awaiting_payment",
          checkout_creation_status: "created",
        }));
      }

      if (
        q.includes("from public.service_requests") &&
        q.endsWith("for update")
      ) {
        return [row({
          order_id: ID,
          status: "awaiting_payment",
          checkout_creation_status: "created",
        })];
      }

      if (q.includes("from public.orders")) {
        return [{
          id: ID,
          token: TOKEN,
          country: "IN",
          currency: "INR",
          amount: 70000,
          provider: "razorpay",
          payment_mode: "unknown",
          provider_order_id: "order_Test123",
          provider_ref: null,
          payment_option: "pay_after",
          status: "pending",
          paid_at: null,
          email: null,
        }];
      }

      throw new Error("Unexpected query");
    });

    const r = await paymentLink(admin());

    expect(r.status).toBe(409);
    expect(m.checkout).not.toHaveBeenCalled();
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