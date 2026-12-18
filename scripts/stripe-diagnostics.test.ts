import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  checkout: vi.fn(),
  intents: vi.fn(),
  charges: vi.fn(),
  constructor: vi.fn(),
  allow: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("stripe", () => ({
  default: class {
    constructor(key: string) {
      mocks.constructor(key);
    }

    checkout = {
      sessions: {
        list: mocks.checkout,
      },
    };

    paymentIntents = {
      list: mocks.intents,
    };

    charges = {
      list: mocks.charges,
    };
  },
}));

vi.mock("@/lib/rate-limit", () => ({
  allow: mocks.allow,
}));

import {
  runStripeDiagnostics,
} from "@/lib/admin/stripe-diagnostics";

import {
  POST,
} from "@/app/api/admin/system/stripe/route";

import {
  ADMIN_SESSION_COOKIE,
  createAdminSession,
} from "@/lib/admin-session";

function request(
  authenticated = true,
  origin = "https://www.postingglobal.com"
): Request {
  const headers = new Headers({
    origin,
  });

  if (authenticated) {
    headers.set(
      "cookie",
      ADMIN_SESSION_COOKIE + "=" + createAdminSession()
    );
  }

  return new Request(
    "https://www.postingglobal.com/api/admin/system/stripe",
    {
      method: "POST",
      headers,
    }
  );
}

beforeEach(() => {
  vi.resetAllMocks();

  vi.stubEnv(
    "VERCEL_ENV",
    "production"
  );

  vi.stubEnv(
    "STRIPE_SECRET_KEY",
    "rk_live_synthetic123"
  );

  vi.stubEnv(
    "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
    "pk_live_synthetic123"
  );

  vi.stubEnv(
    "STRIPE_WEBHOOK_SECRET",
    "whsec_synthetic123"
  );

  vi.stubEnv(
    "STRIPE_LIVE_ENABLED",
    "false"
  );

  vi.stubEnv(
    "STRIPE_SANDBOX_ENABLED",
    "false"
  );

  vi.stubEnv(
    "ADMIN_USER",
    "diagnostic-admin"
  );

  vi.stubEnv(
    "ADMIN_PASSWORD",
    "synthetic-password"
  );

  vi.stubEnv(
    "ADMIN_SESSION_SECRET",
    "a1".repeat(32)
  );

  vi.stubEnv(
    "SITE_URL",
    "https://www.postingglobal.com"
  );

  mocks.checkout.mockResolvedValue({
    data: [
      {
        id: "private-session-id",
        customer_email:
          "private@example.com",
      },
    ],
  });

  mocks.intents.mockResolvedValue({
    data: [],
  });

  mocks.charges.mockResolvedValue({
    data: [],
  });

  mocks.allow.mockResolvedValue(true);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Stripe production diagnostics", () => {
  it("SD01 - verifies all read permissions", async () => {
    const result =
      await runStripeDiagnostics();

    expect(result.connected).toBe(true);

    expect(result.checkoutSessions)
      .toBe("passed");

    expect(result.paymentIntents)
      .toBe("passed");

    expect(result.charges)
      .toBe("passed");

    expect(mocks.checkout)
      .toHaveBeenCalledWith({
        limit: 1,
      });
  });

  it("SD02 - does not expose credentials or customer data", async () => {
    const result =
      await runStripeDiagnostics();

    const json =
      JSON.stringify(result);

    expect(json).not.toContain(
      "synthetic123"
    );

    expect(json).not.toContain(
      "private-session-id"
    );

    expect(json).not.toContain(
      "private@example.com"
    );
  });

  it.each([
    ["VERCEL_ENV", "preview"],
    ["VERCEL_ENV", "development"],
    ["STRIPE_SECRET_KEY", ""],
    ["STRIPE_SECRET_KEY", "rk_live_"],
    ["STRIPE_SECRET_KEY", "sk_test_fake"],
    ["STRIPE_SECRET_KEY", "sk_live_fake"],
    [
      "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
      "pk_test_fake",
    ],
    [
      "STRIPE_WEBHOOK_SECRET",
      "invalid",
    ],
    ["STRIPE_LIVE_ENABLED", "true"],
    ["STRIPE_SANDBOX_ENABLED", "true"],
  ])(
    "SD03 - rejects unsafe configuration %s=%s",
    async (name, value) => {
      vi.stubEnv(name, value);

      const result =
        await runStripeDiagnostics();

      expect(result.connected)
        .toBe(false);

      expect(mocks.constructor)
        .not.toHaveBeenCalled();

      expect(mocks.checkout)
        .not.toHaveBeenCalled();

      expect(mocks.intents)
        .not.toHaveBeenCalled();

      expect(mocks.charges)
        .not.toHaveBeenCalled();
    }
  );

  it("SD04 - safely handles missing permissions", async () => {
    mocks.charges.mockRejectedValue(
      new Error(
        "Sensitive upstream error"
      )
    );

    const result =
      await runStripeDiagnostics();

    expect(result.connected)
      .toBe(false);

    expect(result.charges)
      .toBe("failed");

    expect(result.checkoutSessions)
      .toBe("passed");

    expect(JSON.stringify(result))
      .not.toContain(
        "Sensitive upstream error"
      );
  });

  it("SD05 - rejects unauthenticated requests", async () => {
    const response =
      await POST(request(false));

    expect(response.status)
      .toBe(401);

    expect(mocks.constructor)
      .not.toHaveBeenCalled();
  });

  it("SD06 - rejects cross-origin requests", async () => {
    const response = await POST(
      request(
        true,
        "https://example.com"
      )
    );

    expect(response.status)
      .toBe(403);

    expect(mocks.constructor)
      .not.toHaveBeenCalled();
  });

  it("SD07 - rejects preview requests", async () => {
    vi.stubEnv(
      "VERCEL_ENV",
      "preview"
    );

    const response =
      await POST(request());

    expect(response.status)
      .toBe(403);

    expect(mocks.constructor)
      .not.toHaveBeenCalled();
  });

  it("SD08 - respects rate limiting", async () => {
    mocks.allow.mockResolvedValue(
      false
    );

    const response =
      await POST(request());

    expect(response.status)
      .toBe(429);

    expect(mocks.constructor)
      .not.toHaveBeenCalled();
  });

  it("SD09 - protects diagnostic responses from caching", async () => {
    const response =
      await POST(request());

    expect(response.status)
      .toBe(200);

    expect(
      response.headers.get(
        "cache-control"
      )
    ).toContain("no-store");

    expect(
      response.headers.get(
        "x-robots-tag"
      )
    ).toContain("noindex");

    expect(mocks.allow)
      .toHaveBeenCalledWith(
        expect.any(Request),
        "admin-stripe-diagnostics",
        5,
        3600,
        {
          failClosed: true,
        }
      );
  });
});