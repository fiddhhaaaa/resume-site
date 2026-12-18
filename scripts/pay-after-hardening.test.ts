
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const m = vi.hoisted(() => ({
  db: vi.fn(),
  tx: vi.fn(),
  begin: vi.fn(),
  guard: vi.fn(),
  allow: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db", () => ({
  db: m.db,
}));

vi.mock("@/lib/admin-auth", () => ({
  guardAdminApi: m.guard,
  adminResponseHeaders: () => ({
    "Cache-Control": "no-store",
  }),
}));

vi.mock("@/lib/rate-limit", () => ({
  allow: m.allow,
}));

import {
  saveServiceCustomer,
} from "@/lib/admin/service-customers";

import {
  POST as updateStatus,
} from "@/app/api/admin/service-requests/[id]/route";

import {
  POST as deliver,
} from "@/app/api/admin/orders/[id]/whatsapp-delivery/route";

const SITE = "https://example.test";

const REQUEST_ID =
  "11111111-1111-4111-8111-111111111111";

const CUSTOMER_ID =
  "22222222-2222-4222-8222-222222222222";

const ORDER_ID =
  "33333333-3333-4333-8333-333333333333";

const NAME = "Test Customer";
const PHONE = "+919876543210";
const EMAIL = "customer@example.test";

const NOW = new Date(
  "2026-12-16T10:00:00.000Z"
);

function query(s: TemplateStringsArray) {
  return s
    .join("?")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function queries() {
  return m.tx.mock.calls.map(
    (call) => query(call[0])
  );
}

function writes() {
  return queries().filter(
    (q) =>
      q.startsWith("update ") ||
      q.startsWith("insert ")
  );
}

function isLock(q: string) {
  return (
    q.startsWith("set local") ||
    q.startsWith("lock table") ||
    q.startsWith(
      "select pg_advisory_xact_lock"
    )
  );
}

beforeEach(() => {
  vi.resetAllMocks();

  vi.stubEnv("SITE_URL", SITE);

  m.db.mockReturnValue({
    begin: m.begin,
  });

  m.begin.mockImplementation(
    async (
      callback: (
        tx: typeof m.tx
      ) => Promise<unknown>
    ) => callback(m.tx)
  );

  m.guard.mockReturnValue(null);
  m.allow.mockResolvedValue(true);
});

// ==================================================
// 1. CUSTOMER MANAGEMENT
// ==================================================

function customerInput(
  extra: Partial<
    Parameters<typeof saveServiceCustomer>[0]
  > = {}
) {
  return {
    requestId: REQUEST_ID,
    name: NAME,
    phoneNumber: PHONE,
    email: null,
    notes: null,
    confirmContact: true,
    confirmTerms: true,
    confirmExistingCustomer: true,
    ...extra,
  };
}

type CustomerOptions = {
  existing?: boolean;
  linked?: boolean;
  leadStatus?: string | null;
  email?: string | null;
  duplicate?: boolean;
  emailConflict?: boolean;
  orderId?: string | null;
};

function customerDatabase(
  options: CustomerOptions = {}
) {
  const customer = {
    id: CUSTOMER_ID,
    name: NAME,
    phone_number: PHONE,
    email: options.email ?? null,
    lead_status:
      options.leadStatus === undefined
        ? "contacted"
        : options.leadStatus,
  };

  m.tx.mockImplementation(
    async (
      s: TemplateStringsArray,
      ...values: unknown[]
    ) => {
      const q = query(s);

      if (isLock(q)) return [];

      if (
        q.startsWith("select ") &&
        q.includes(
          "from public.service_requests"
        )
      ) {
        return [{
          id: REQUEST_ID,
          lead_id: options.linked
            ? CUSTOMER_ID
            : null,
          report_id: null,
          report_request_id: null,
          order_id: options.orderId ?? null,
          name: null,
          phone_number: null,
          email: null,
          country: "IN",
          status: "requested",
          source: "direct",
          checkout_creation_status:
            "not_started",
        }];
      }

      if (
        q.startsWith("select ") &&
        q.includes("from public.leads")
      ) {
        // A separate email conflict lookup excludes
        // the currently selected customer.
        if (q.includes("and id <> ?::uuid")) {
          expect(q).toContain(
            "where lower(trim(email)) = ?"
          );

          expect(values[1]).toBe(CUSTOMER_ID);

          return options.emailConflict
            ? [{ id: ORDER_ID }]
            : [];
        }

        if (options.duplicate) {
          return [
            customer,
            {
              ...customer,
              id: ORDER_ID,
            },
          ];
        }

        return options.existing ||
          options.linked
          ? [customer]
          : [];
      }

      if (
        q.startsWith(
          "insert into public.leads"
        )
      ) {
        expect(q).toContain(
          "name, phone_number, email,"
        );

        // Direct pay-after requests must use a valid
        // customer source accepted by public.leads.
        expect(values[4]).toBe("direct_pay_after");

        return [{
          ...customer,
          email: values[2],
          lead_status: "contacted",
        }];
      }

      if (
        q.startsWith(
          "update public.leads"
        )
      ) {
        expect(q).toContain(
          "email = coalesce(email, ?)"
        );

        expect(q).toContain(
          "phone_number = coalesce( phone_number, ? )"
        );

        expect(values[1]).toBe(PHONE);

        expect(q).toContain(
          "lead_status <> 'do_not_contact'"
        );

        return [{
          ...customer,
          email:
            customer.email ?? values[2],
        }];
      }

      if (
        q.startsWith(
          "update public.service_requests"
        )
      ) {
        return [{
          id: REQUEST_ID,
          status: "contacted",
        }];
      }

      throw new Error(
        `Unexpected customer query: ${q}`
      );
    }
  );
}

function savedServiceEmail() {
  const call = m.tx.mock.calls.find(
    (c) =>
      query(c[0]).startsWith(
        "update public.service_requests"
      )
  );

  // SQL parameters:
  // lead ID, name, phone, email.

  return call?.[4];
}

describe("Pay-after customer hardening", () => {
  it("creates a customer without email", async () => {
    customerDatabase();

    const result =
      await saveServiceCustomer(
        customerInput()
      );

    expect(result.ok).toBe(true);
    expect(savedServiceEmail()).toBeNull();
  });

  it("stores a new customer email", async () => {
    customerDatabase();

    const result =
      await saveServiceCustomer(
        customerInput({
          email: EMAIL,
        })
      );

    expect(result.ok).toBe(true);
    expect(savedServiceEmail()).toBe(EMAIL);
  });

  it("normalizes a new email", async () => {
    customerDatabase();

    await saveServiceCustomer(
      customerInput({
        email: " CUSTOMER@EXAMPLE.TEST ",
      })
    );

    expect(savedServiceEmail()).toBe(EMAIL);
  });

  it("preserves an existing email when omitted", async () => {
    customerDatabase({
      existing: true,
      email: EMAIL,
    });

    await saveServiceCustomer(
      customerInput()
    );

    expect(savedServiceEmail()).toBe(EMAIL);
  });

  it("fills a missing existing customer email", async () => {
    customerDatabase({
      existing: true,
      email: null,
    });

    await saveServiceCustomer(
      customerInput({
        email: EMAIL,
      })
    );

    expect(savedServiceEmail()).toBe(EMAIL);
  });

  it("accepts the same existing email", async () => {
    customerDatabase({
      existing: true,
      email: EMAIL,
    });

    const result =
      await saveServiceCustomer(
        customerInput({
          email: EMAIL,
        })
      );

    expect(result.ok).toBe(true);
  });

  it("rejects email owned by another customer", async () => {
    customerDatabase({
      linked: true,
      email: null,
      emailConflict: true,
    });

    await expect(
      saveServiceCustomer(
        customerInput({
          email: EMAIL,
        })
      )
    ).rejects.toMatchObject({
      code: "CUSTOMER_EMAIL_CONFLICT",
    });

    expect(writes()).toHaveLength(0);
  });

  it("rejects conflicting customer email", async () => {
    customerDatabase({
      existing: true,
      email: EMAIL,
    });

    await expect(
      saveServiceCustomer(
        customerInput({
          email: "other@example.test",
        })
      )
    ).rejects.toMatchObject({
      code: "CUSTOMER_EMAIL_CONFLICT",
    });

    expect(writes()).toHaveLength(0);
  });

  it.each([
    "do_not_contact",
    null,
  ])(
    "rejects existing customer status %s",
    async (leadStatus) => {
      customerDatabase({
        existing: true,
        leadStatus,
      });

      await expect(
        saveServiceCustomer(
          customerInput()
        )
      ).rejects.toMatchObject({
        code: "CUSTOMER_NOT_ELIGIBLE",
      });

      expect(writes()).toHaveLength(0);
    }
  );

  it.each([
    "do_not_contact",
    null,
  ])(
    "rejects linked customer status %s",
    async (leadStatus) => {
      customerDatabase({
        linked: true,
        leadStatus,
      });

      await expect(
        saveServiceCustomer(
          customerInput()
        )
      ).rejects.toMatchObject({
        code: "CUSTOMER_NOT_ELIGIBLE",
      });

      expect(writes()).toHaveLength(0);
    }
  );

  it("rejects privacy-deleted customers", async () => {
    customerDatabase({
      existing: true,
      email: "removed@deleted.invalid",
    });

    await expect(
      saveServiceCustomer(
        customerInput()
      )
    ).rejects.toMatchObject({
      status: 409,
    });

    expect(writes()).toHaveLength(0);
  });

  it("rejects duplicate customers", async () => {
    customerDatabase({
      duplicate: true,
    });

    await expect(
      saveServiceCustomer(
        customerInput()
      )
    ).rejects.toMatchObject({
      status: 409,
    });

    expect(writes()).toHaveLength(0);
  });

  it("requires existing customer confirmation", async () => {
    customerDatabase({
      existing: true,
    });

    await expect(
      saveServiceCustomer(
        customerInput({
          confirmExistingCustomer: false,
        })
      )
    ).rejects.toMatchObject({
      code:
        "EXISTING_CUSTOMER_CONFIRMATION_REQUIRED",
    });

    expect(writes()).toHaveLength(0);
  });

  it("rejects changes after checkout", async () => {
    customerDatabase({
      orderId: ORDER_ID,
    });

    await expect(
      saveServiceCustomer(
        customerInput()
      )
    ).rejects.toMatchObject({
      status: 409,
    });

    expect(writes()).toHaveLength(0);
  });

  it("does not enable marketing consent", async () => {
    customerDatabase();

    await saveServiceCustomer(
      customerInput()
    );

    const insert = queries().find(
      (q) =>
        q.startsWith(
          "insert into public.leads"
        )
    );

    expect(insert).toContain(
      "consent_marketing, whatsapp_marketing_consent"
    );

    expect(insert).toContain(
      "'contacted', false, false,"
    );
  });
});

// ==================================================
// 2. STATUS TRANSITIONS
// ==================================================

function statusRequest(
  action: string,
  confirmed = true
) {
  return new Request(SITE, {
    method: "POST",
    headers: {
      origin: SITE,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      action,
      confirmed,
    }),
  });
}

function context(id = REQUEST_ID) {
  return {
    params: Promise.resolve({ id }),
  };
}

function statusDatabase(
  options: {
    eligible?: boolean;
    associationValid?: boolean;
    status?: string;
    orderId?: string | null;
    checkoutStatus?: string;
    leadId?: string | null;
    stale?: boolean;
  } = {}
) {
  m.tx.mockImplementation(
    async (
      s: TemplateStringsArray,
      ...values: unknown[]
    ) => {
      const q = query(s);

      if (isLock(q)) return [];

      if (
        q.startsWith("select r.id") ||
        q.startsWith("select rr.id")
      ) {
        return [];
      }

      if (
        q.startsWith("select l.id") &&
        q.includes("for update of l")
      ) {
        expect(q).toContain(
          "l.lead_status is not null"
        );

        expect(q).toContain(
          "l.lead_status <> 'do_not_contact'"
        );

        expect(q).toContain(
          "not like '%@deleted.invalid'"
        );

        expect(q).toContain(
          "sr.name = trim(l.name)"
        );

        expect(q).toContain(
          "sr.phone_number = l.phone_number"
        );

        expect(q).toContain(
          "sr.email is not distinct from lower(trim(l.email))"
        );

        expect(q).toContain(
          "l.whatsapp_confirmed_at is not null"
        );

        expect(q).toContain(
          "sr.terms_accepted_at is not null"
        );

        return options.eligible === false
          ? []
          : [{ id: CUSTOMER_ID }];
      }

      if (
        q.startsWith("select ") &&
        q.includes("as association_valid")
      ) {
        return [{
          id: REQUEST_ID,
          report_id: null,
          report_request_id: null,
          source: "direct",
          association_valid:
            options.associationValid ?? true,
          status:
            options.status ?? "contacted",
          lead_id:
            options.leadId === undefined
              ? CUSTOMER_ID
              : options.leadId,
          name: NAME,
          phone_number: PHONE,
          contacted_at: NOW,
          whatsapp_confirmed_at: NOW,
          terms_accepted_at: NOW,
          order_id: options.orderId ?? null,
          checkout_creation_status:
            options.checkoutStatus ??
            "not_started",
        }];
      }

      if (
        q.startsWith(
          "update public.service_requests"
        )
      ) {
        return options.stale
          ? []
          : [{
              id: REQUEST_ID,
              status: values[0],
            }];
      }

      throw new Error(
        `Unexpected status query: ${q}`
      );
    }
  );
}

describe("Pay-after status hardening", () => {
  it("starts work for an eligible customer", async () => {
    statusDatabase();

    const response = await updateStatus(
      statusRequest("start_work"),
      context()
    );

    expect(response.status).toBe(200);

    expect(await response.json())
      .toMatchObject({
        ok: true,
        status: "in_progress",
      });
  });

  it("marks an eligible resume ready", async () => {
    statusDatabase({
      status: "in_progress",
    });

    const response = await updateStatus(
      statusRequest("mark_resume_ready"),
      context()
    );

    expect(response.status).toBe(200);

    expect(await response.json())
      .toMatchObject({
        status: "resume_ready",
      });
  });

  it.each([
    ["start_work", "contacted"],
    ["mark_resume_ready", "in_progress"],
  ])(
    "blocks %s when customer eligibility fails",
    async (action, status) => {
      statusDatabase({
        status,
        eligible: false,
      });

      const response = await updateStatus(
        statusRequest(action),
        context()
      );

      expect(response.status).toBe(409);

      expect(await response.json())
        .toMatchObject({
          code: "CUSTOMER_NOT_ELIGIBLE",
        });

      expect(writes()).toHaveLength(0);
    }
  );

  it("blocks missing customer association", async () => {
    statusDatabase({
      leadId: null,
    });

    const response = await updateStatus(
      statusRequest("start_work"),
      context()
    );

    expect(response.status).toBe(409);
    expect(writes()).toHaveLength(0);
  });

  it("blocks invalid report association", async () => {
    statusDatabase({
      associationValid: false,
    });

    const response = await updateStatus(
      statusRequest("start_work"),
      context()
    );

    expect(response.status).toBe(409);

    expect(await response.json())
      .toMatchObject({
        code: "REPORT_ASSOCIATION_INVALID",
      });
  });

  it("allows cancellation before checkout", async () => {
    statusDatabase({
      eligible: false,
      associationValid: false,
    });

    const response = await updateStatus(
      statusRequest("cancel_request"),
      context()
    );

    expect(response.status).toBe(200);

    expect(await response.json())
      .toMatchObject({
        status: "cancelled",
      });

    expect(
      queries().some(
        (q) => q.startsWith("select l.id")
      )
    ).toBe(false);
  });

  it("blocks cancellation after checkout", async () => {
    statusDatabase({
      orderId: ORDER_ID,
    });

    const response = await updateStatus(
      statusRequest("cancel_request"),
      context()
    );

    expect(response.status).toBe(409);
    expect(writes()).toHaveLength(0);
  });

  it("requires explicit confirmation", async () => {
    const response = await updateStatus(
      statusRequest("start_work", false),
      context()
    );

    expect(response.status).toBe(400);
    expect(m.db).not.toHaveBeenCalled();
  });

  it("rejects a stale status update", async () => {
    statusDatabase({
      stale: true,
    });

    const response = await updateStatus(
      statusRequest("start_work"),
      context()
    );

    expect(response.status).toBe(409);
  });

  it("rejects unauthorized status updates", async () => {
    m.guard.mockReturnValue(
      new Response(null, {
        status: 401,
      })
    );

    const response = await updateStatus(
      statusRequest("start_work"),
      context()
    );

    expect(response.status).toBe(401);
    expect(m.db).not.toHaveBeenCalled();
  });
});

// ==================================================
// 3. WHATSAPP DELIVERY
// ==================================================

function deliveryRequest(
  origin = SITE,
  body?: string
) {
  return new Request(SITE, {
    method: "POST",
    headers: { origin },
    ...(body === undefined
      ? {}
      : { body }),
  });
}

function deliveryDatabase(
  options: {
    linkedRequests?: number;
    eligible?: boolean;
  } = {}
) {
  m.tx.mockImplementation(
    async (s: TemplateStringsArray) => {
      const q = query(s);

      if (isLock(q)) return [];

      if (
        q.startsWith(
          "select id from public.service_requests"
        )
      ) {
        return Array.from(
          {
            length:
              options.linkedRequests ?? 1,
          },
          (_, index) => ({
            id: `request-${index}`,
          })
        );
      }

      if (
        q.startsWith(
          "update public.orders o"
        )
      ) {
        return options.eligible === false
          ? []
          : [{
              id: ORDER_ID,
              status: "delivered",
              whatsapp_delivered_at: NOW,
            }];
      }

      throw new Error(
        `Unexpected delivery query: ${q}`
      );
    }
  );
}

function deliverySql() {
  return queries().find(
    (q) =>
      q.startsWith(
        "update public.orders o"
      )
  ) ?? "";
}

describe("Pay-after delivery hardening", () => {
  it("records eligible delivery", async () => {
    deliveryDatabase();

    const response = await deliver(
      deliveryRequest(),
      context(ORDER_ID)
    );

    expect(response.status).toBe(200);

    expect(await response.json())
      .toMatchObject({
        ok: true,
        status: "delivered",
      });
  });

  it("rejects an ineligible database update", async () => {
    deliveryDatabase({
      eligible: false,
    });

    const response = await deliver(
      deliveryRequest(),
      context(ORDER_ID)
    );

    expect(response.status).toBe(409);
  });

  it("rejects duplicate service associations", async () => {
    deliveryDatabase({
      linkedRequests: 2,
    });

    const response = await deliver(
      deliveryRequest(),
      context(ORDER_ID)
    );

    expect(response.status).toBe(500);
    expect(writes()).toHaveLength(0);
  });

  it("preserves the prepaid delivery branch", async () => {
    deliveryDatabase({
      linkedRequests: 0,
    });

    const response = await deliver(
      deliveryRequest(),
      context(ORDER_ID)
    );

    expect(response.status).toBe(200);

    expect(deliverySql()).toContain(
      "o.payment_option = 'prepaid'"
    );
  });

  it("rejects unauthorized delivery", async () => {
    m.guard.mockReturnValue(
      new Response(null, {
        status: 401,
      })
    );

    const response = await deliver(
      deliveryRequest(),
      context(ORDER_ID)
    );

    expect(response.status).toBe(401);
    expect(m.db).not.toHaveBeenCalled();
  });

  it("rejects invalid order IDs", async () => {
    const response = await deliver(
      deliveryRequest(),
      context("invalid")
    );

    expect(response.status).toBe(400);
    expect(m.db).not.toHaveBeenCalled();
  });

  it("rejects cross-origin requests", async () => {
    const response = await deliver(
      deliveryRequest(
        "https://other.example.test"
      ),
      context(ORDER_ID)
    );

    expect(response.status).toBe(403);
    expect(m.db).not.toHaveBeenCalled();
  });

  it("rejects missing site configuration", async () => {
    vi.stubEnv("SITE_URL", "");

    const response = await deliver(
      deliveryRequest(),
      context(ORDER_ID)
    );

    expect(response.status).toBe(503);
    expect(m.db).not.toHaveBeenCalled();
  });

  it("enforces rate limiting", async () => {
    m.allow.mockResolvedValue(false);

    const response = await deliver(
      deliveryRequest(),
      context(ORDER_ID)
    );

    expect(response.status).toBe(429);
    expect(m.db).not.toHaveBeenCalled();
  });

  it("rejects client-supplied payment information", async () => {
    const response = await deliver(
      deliveryRequest(
        SITE,
        JSON.stringify({
          paid: true,
        })
      ),
      context(ORDER_ID)
    );

    expect(response.status).toBe(400);
    expect(m.db).not.toHaveBeenCalled();
  });

  it.each([
    "o.status in ( 'paid', 'in_progress' )",
    "o.paid_at is not null",
    "o.amount > 0",
    "o.terms_accepted_at is not null",
    "o.delivered_at is null",
    "o.whatsapp_delivered_at is null",
    "o.delivery_data is null",
    "o.delivery_token is null",
    "o.provider = 'razorpay'",
    "o.provider = 'stripe'",
    "o.country = 'in'",
    "o.country = 'ae'",
    "o.currency = 'inr'",
    "o.currency = 'aed'",
    "o.provider_order_id ~",
    "o.provider_ref ~",
    "o.payment_option = 'pay_after'",
    "sr.lead_id is not null",
    "sr.lead_id = o.lead_id",
    "sr.phone_number = o.phone_number",
    "o.name = trim(sr.name)",
    "sr.email is not distinct from o.email",
    "sr.contacted_at is not null",
    "sr.whatsapp_confirmed_at is not null",
    "sr.source = o.source",
    "sr.report_id is not distinct from o.report_id",
    "sr.report_request_id is not distinct from o.report_request_id",
    "where linked_sr.order_id = o.id ) = 1",
    "sr.status = 'converted'",
    "sr.checkout_creation_status = 'created'",
    "sr.checkout_attempt_id is not null",
    "sr.checkout_started_at is not null",
    "sr.checkout_completed_at is not null",
    "sr.checkout_completed_at >= sr.checkout_started_at",
    "sr.country = o.country",
    "sr.currency = o.currency",
    "sr.amount = o.amount",
    "sr.terms_accepted_at = o.terms_accepted_at",
    "not like '%@deleted.invalid'",
  ])(
    "retains SQL delivery safeguard: %s",
    async (condition) => {
      deliveryDatabase();

      const response = await deliver(
        deliveryRequest(),
        context(ORDER_ID)
      );

      expect(response.status).toBe(200);

      expect(deliverySql()).toContain(
        condition
      );
    }
  );

  it("locks service association before delivery update", async () => {
    deliveryDatabase();

    await deliver(
      deliveryRequest(),
      context(ORDER_ID)
    );

    const sql = queries();

    const lockIndex = sql.findIndex(
      (q) =>
        q.startsWith(
          "select id from public.service_requests"
        ) &&
        q.endsWith("for update")
    );

    const updateIndex = sql.findIndex(
      (q) =>
        q.startsWith(
          "update public.orders o"
        )
    );

    expect(lockIndex).toBeGreaterThanOrEqual(0);
    expect(updateIndex).toBeGreaterThan(
      lockIndex
    );
  });
});
