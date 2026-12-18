import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  allow: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/rate-limit", () => ({
  allow: mocks.allow,
}));

import {
  runRazorpayDiagnostics,
} from "@/lib/admin/razorpay-diagnostics";

import {
  POST,
} from "@/app/api/admin/system/razorpay/route";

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
    "https://www.postingglobal.com/api/admin/system/razorpay",
    {
      method: "POST",
      headers,
    }
  );
}

function collectionResponse(): Response {
  return Response.json({
    entity: "collection",
    count: 1,
    items: [
      {
        id: "private-payment-id",
        email: "private@example.com",
      },
    ],
  });
}

beforeEach(() => {
  vi.resetAllMocks();

  vi.stubGlobal(
    "fetch",
    mocks.fetch
  );

  vi.stubEnv(
    "VERCEL_ENV",
    "production"
  );

  vi.stubEnv(
    "PAYMENT_PROVIDER",
    "razorpay"
  );

  vi.stubEnv(
    "RAZORPAY_KEY_ID",
    "rzp_live_synthetic123"
  );

  vi.stubEnv(
    "RAZORPAY_KEY_SECRET",
    "synthetic-secret"
  );

  vi.stubEnv(
    "RAZORPAY_WEBHOOK_SECRET",
    "synthetic-webhook-secret"
  );

  vi.stubEnv(
    "RAZORPAY_LIVE_ENABLED",
    "false"
  );

  vi.stubEnv(
    "RAZORPAY_SANDBOX_ENABLED",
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

  mocks.fetch.mockImplementation(
    async () => collectionResponse()
  );

  mocks.allow.mockResolvedValue(true);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Razorpay production diagnostics", () => {
  it("RD01 - verifies read access using GET only", async () => {
    const result =
      await runRazorpayDiagnostics();

    expect(result.connected).toBe(true);

    expect(result.ordersRead)
      .toBe("passed");

    expect(result.paymentsRead)
      .toBe("passed");

    expect(mocks.fetch)
      .toHaveBeenCalledTimes(2);

    for (const resource of [
      "orders",
      "payments",
    ]) {
      expect(mocks.fetch)
        .toHaveBeenCalledWith(
          "https://api.razorpay.com/v1/" +
            resource +
            "?count=1",

          expect.objectContaining({
            method: "GET",
            cache: "no-store",
            redirect: "error",
          })
        );
    }
  });

  it("RD02 - uses correct authentication", async () => {
    await runRazorpayDiagnostics();

    const expected =
      "Basic " +
      Buffer.from(
        "rzp_live_synthetic123:synthetic-secret"
      ).toString("base64");

    for (
      const call of mocks.fetch.mock.calls
    ) {
      expect(
        call[1].headers.Authorization
      ).toBe(expected);
    }
  });

  it("RD03 - never exposes credentials or customer records", async () => {
    const result =
      await runRazorpayDiagnostics();

    const json = JSON.stringify(result);

    for (const value of [
      "rzp_live_synthetic123",
      "synthetic-secret",
      "synthetic-webhook-secret",
      "private-payment-id",
      "private@example.com",
    ]) {
      expect(json).not.toContain(value);
    }
  });

  it.each([
    ["VERCEL_ENV", "preview"],
    ["VERCEL_ENV", "development"],
    ["VERCEL_ENV", ""],
    ["PAYMENT_PROVIDER", "dev"],
    ["PAYMENT_PROVIDER", ""],
    ["RAZORPAY_KEY_ID", ""],
    ["RAZORPAY_KEY_ID", "rzp_live_"],
    ["RAZORPAY_KEY_ID", "rzp_test_fake"],
    ["RAZORPAY_KEY_SECRET", ""],
    ["RAZORPAY_WEBHOOK_SECRET", ""],
    ["RAZORPAY_LIVE_ENABLED", "true"],
    ["RAZORPAY_LIVE_ENABLED", ""],
    ["RAZORPAY_SANDBOX_ENABLED", "true"],
    ["RAZORPAY_SANDBOX_ENABLED", ""],
  ])(
    "RD04 - rejects unsafe configuration %s=%s",
    async (name, value) => {
      vi.stubEnv(name, value);

      const result =
        await runRazorpayDiagnostics();

      expect(result.connected)
        .toBe(false);

      expect(result.ordersRead)
        .toBe("not-run");

      expect(result.paymentsRead)
        .toBe("not-run");

      expect(mocks.fetch)
        .not.toHaveBeenCalled();
    }
  );

  it("RD05 - handles rejected API credentials", async () => {
    mocks.fetch.mockImplementation(
      async () =>
        new Response(
          "Sensitive upstream response",
          {
            status: 401,
          }
        )
    );

    const result =
      await runRazorpayDiagnostics();

    expect(result.connected)
      .toBe(false);

    expect(result.ordersRead)
      .toBe("failed");

    expect(result.paymentsRead)
      .toBe("failed");

    expect(JSON.stringify(result))
      .not.toContain(
        "Sensitive upstream response"
      );
  });

  it("RD06 - handles network failures", async () => {
    mocks.fetch.mockRejectedValue(
      new Error(
        "Sensitive network error"
      )
    );

    const result =
      await runRazorpayDiagnostics();

    expect(result.connected)
      .toBe(false);

    expect(JSON.stringify(result))
      .not.toContain(
        "Sensitive network error"
      );
  });

  it("RD07 - rejects invalid successful responses", async () => {
    mocks.fetch.mockImplementation(
      async () =>
        Response.json({
          unexpected: true,
        })
    );

    const result =
      await runRazorpayDiagnostics();

    expect(result.connected)
      .toBe(false);

    expect(result.ordersRead)
      .toBe("failed");

    expect(result.paymentsRead)
      .toBe("failed");
  });

  it("RD08 - detects partial read access", async () => {
    mocks.fetch.mockImplementation(
      async (url: string) =>
        url.includes("/orders")
          ? collectionResponse()
          : new Response(null, {
              status: 403,
            })
    );

    const result =
      await runRazorpayDiagnostics();

    expect(result.connected)
      .toBe(false);

    expect(result.ordersRead)
      .toBe("passed");

    expect(result.paymentsRead)
      .toBe("failed");
  });

  it("RD09 - rejects unauthenticated requests", async () => {
    const response =
      await POST(request(false));

    expect(response.status)
      .toBe(401);

    expect(mocks.fetch)
      .not.toHaveBeenCalled();
  });

  it("RD10 - rejects cross-origin requests", async () => {
    const response = await POST(
      request(
        true,
        "https://example.com"
      )
    );

    expect(response.status)
      .toBe(403);

    expect(mocks.fetch)
      .not.toHaveBeenCalled();
  });

  it("RD11 - rejects preview requests", async () => {
    vi.stubEnv(
      "VERCEL_ENV",
      "preview"
    );

    const response =
      await POST(request());

    expect(response.status)
      .toBe(403);

    expect(mocks.fetch)
      .not.toHaveBeenCalled();
  });

  it("RD12 - respects rate limiting", async () => {
    mocks.allow.mockResolvedValue(false);

    const response =
      await POST(request());

    expect(response.status)
      .toBe(429);

    expect(mocks.fetch)
      .not.toHaveBeenCalled();
  });

  it("RD13 - prevents diagnostic response caching", async () => {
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
        "admin-razorpay-diagnostics",
        5,
        3600,
        {
          failClosed: true,
        }
      );
  });
});