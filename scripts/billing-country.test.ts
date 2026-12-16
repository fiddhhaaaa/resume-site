import {
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { TransactionSql } from "postgres";

const m = vi.hoisted(() => ({
  db: vi.fn(),
  tx: vi.fn(),
  begin: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db", () => ({
  db: m.db,
}));

import {
  saveReportCustomer,
  type SaveReportCustomerInput,
} from "@/lib/admin/customers";

import {
  convertPaidReport,
} from "@/lib/payments/report-conversion";

const REQUEST_ID =
  "11111111-1111-4111-8111-111111111111";

const REPORT_ID =
  "22222222-2222-4222-8222-222222222222";

const CUSTOMER_ID =
  "33333333-3333-4333-8333-333333333333";

const ORDER_ID =
  "44444444-4444-4444-8444-444444444444";

const NAME = "Test Customer";

const PHONE = "+919876543210";

type Country = "IN" | "AE";

type Options = {
  country?: Country | null;
  historicalCountry?: Country | null;
  existingCustomer?: boolean;
  linkedCustomer?: boolean;
  workflow?: "order" | "service";
  status?: string;
  customerName?: string;
  customerPhone?: string;
};

function query(s: TemplateStringsArray) {
  return s
    .join("?")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function queries(): string[] {
  return m.tx.mock.calls.map(
    (call) => query(call[0])
  );
}

function input(
  extra: Partial<SaveReportCustomerInput> = {}
): SaveReportCustomerInput {
  return {
    requestId: REQUEST_ID,
    name: NAME,
    phoneNumber: PHONE,
    billingCountry: "AE",
    expectedBillingCountry: "AE",
    confirmBillingCountryChange: false,
    confirmExistingCustomer: false,
    ...extra,
  };
}

function customerDatabase(
  options: Options = {}
) {
  const country =
    options.country === undefined
      ? "AE"
      : options.country;

  const historicalCountry =
    options.historicalCountry === undefined
      ? "IN"
      : options.historicalCountry;

  const customer = {
    id: CUSTOMER_ID,
    name: options.customerName ?? NAME,
    phone_number:
      options.customerPhone ?? PHONE,
    billing_country: historicalCountry,
    lead_status: "contacted",
  };

  m.tx.mockImplementation(
    async (
      s: TemplateStringsArray,
      ...values: unknown[]
    ) => {
      const q = query(s);

      if (
        q.startsWith("set local") ||
        q.startsWith("lock table")
      ) {
        return [];
      }

      if (
        q.startsWith("select r.id") &&
        q.endsWith("for update of r")
      ) {
        return [{ id: REPORT_ID }];
      }

      if (
        q.includes("rr.billing_country") &&
        q.endsWith("for update of rr")
      ) {
        return [
          {
            id: REQUEST_ID,
            report_id: REPORT_ID,
            lead_id: options.linkedCustomer
              ? CUSTOMER_ID
              : null,
            status:
              options.status ?? "requested",
            billing_country: country,
            market: "IN",
            career_level: "experienced",
          },
        ];
      }

      if (
        q.startsWith("select o.id") &&
        q.includes("union all") &&
        q.includes(
          "from public.service_requests sr"
        )
      ) {
        return options.workflow
          ? [{ id: ORDER_ID }]
          : [];
      }

      if (
        q.startsWith(
          "select pg_advisory_xact_lock"
        )
      ) {
        return [];
      }

      if (
        q.startsWith("select") &&
        q.includes("from public.leads") &&
        q.endsWith("for update")
      ) {
        return options.existingCustomer ||
          options.linkedCustomer
          ? [customer]
          : [];
      }

      if (
        q.startsWith(
          "insert into public.leads"
        )
      ) {
        return [
          {
            ...customer,
            name: values[0],
            phone_number: values[1],
            billing_country: values[2],
          },
        ];
      }

      if (
        q.startsWith(
          "update public.leads"
        )
      ) {
        return [
          {
            ...customer,
            billing_country:
              historicalCountry ??
              values[1],
          },
        ];
      }

      if (
        q.startsWith(
          "update public.report_requests"
        )
      ) {
        return [
          {
            status:
              options.status === "report_sent"
                ? "report_sent"
                : "contacted",
          },
        ];
      }

      throw new Error(
        `Unexpected SQL: ${q}`
      );
    }
  );
}

function reportUpdate() {
  return m.tx.mock.calls.find(
    (call) =>
      query(call[0]).startsWith(
        "update public.report_requests"
      )
  );
}

function assertNoWrites() {
  expect(
    queries().some(
      (q) =>
        q.startsWith("insert ") ||
        q.startsWith("update ") ||
        q.startsWith("delete ")
    )
  ).toBe(false);
}

function conversionDatabase(
  convertedCount = 1
) {
  m.tx.mockImplementation(
    async (s: TemplateStringsArray) => {
      const q = query(s);

      if (
        q.startsWith(
          "select id, source, report_id"
        ) &&
        q.includes("from public.orders")
      ) {
        return [
          {
            id: ORDER_ID,
            source: "free_ats",
            report_id: REPORT_ID,
            report_request_id: REQUEST_ID,
          },
        ];
      }

      if (
        q.startsWith(
          "update public.report_requests rr"
        )
      ) {
        return Array.from(
          { length: convertedCount },
          () => ({ id: REQUEST_ID })
        );
      }

      throw new Error(
        `Unexpected conversion SQL: ${q}`
      );
    }
  );
}

function conversionQuery(): string {
  const q = queries().find(
    (value) =>
      value.startsWith(
        "update public.report_requests rr"
      )
  );

  expect(q).toBeDefined();

  return q!;
}

function convert() {
  return convertPaidReport(
    m.tx as unknown as TransactionSql,
    ORDER_ID
  );
}

beforeEach(() => {
  vi.resetAllMocks();

  vi.stubEnv("DATABASE_URL", "");

  vi.stubEnv(
    "PREPAID_ENABLED",
    "false"
  );

  vi.stubEnv(
    "PAY_AFTER_ENABLED",
    "false"
  );

  m.begin.mockImplementation(
    async (callback) =>
      callback(m.tx)
  );

  m.db.mockReturnValue({
    begin: m.begin,
  });

  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error(
        "Unexpected network request"
      );
    })
  );

  vi.spyOn(
    console,
    "warn"
  ).mockImplementation(() => {});

  customerDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// ============================================
// 1. Billing country protection
// ============================================

describe(
  "Billing country protection",
  () => {
    it.each([
      "AE",
      "IN",
    ] as const)(
      "BC01/02 - Saves unchanged country %s",
      async (country) => {
        customerDatabase({ country });

        const result =
          await saveReportCustomer(
            input({
              billingCountry: country,
              expectedBillingCountry: country,
            })
          );

        expect(result.ok).toBe(true);

        expect(
          result.billingCountry
        ).toBe(country);

        expect(
          reportUpdate()?.[2]
        ).toBe(country);
      }
    );

    it.each([
      ["AE", "IN"],
      ["IN", "AE"],
    ] as const)(
      "BC03/04 - Rejects unconfirmed change %s to %s",
      async (original, next) => {
        customerDatabase({
          country: original,
        });

        await expect(
          saveReportCustomer(
            input({
              billingCountry: next,
              expectedBillingCountry:
                original,
            })
          )
        ).rejects.toMatchObject({
          status: 409,
          code:
            "BILLING_COUNTRY_CHANGE_CONFIRMATION_REQUIRED",
        });

        assertNoWrites();
      }
    );

    it.each([
      ["AE", "IN"],
      ["IN", "AE"],
    ] as const)(
      "BC05 - Allows confirmed correction %s to %s",
      async (original, next) => {
        customerDatabase({
          country: original,
        });

        const result =
          await saveReportCustomer(
            input({
              billingCountry: next,
              expectedBillingCountry:
                original,
              confirmBillingCountryChange:
                true,
            })
          );

        expect(
          result.billingCountry
        ).toBe(next);

        expect(
          reportUpdate()?.[2]
        ).toBe(next);
      }
    );

    it(
      "BC06 - Rejects stale original country",
      async () => {
        customerDatabase({
          country: "IN",
        });

        await expect(
          saveReportCustomer(
            input({
              expectedBillingCountry:
                "AE",
              confirmBillingCountryChange:
                true,
            })
          )
        ).rejects.toMatchObject({
          status: 409,
          code: "BILLING_COUNTRY_STALE",
        });

        assertNoWrites();
      }
    );

    it.each([
      "AE",
      "IN",
    ] as const)(
      "BC07 - Allows initial country %s",
      async (country) => {
        customerDatabase({
          country: null,
        });

        const result =
          await saveReportCustomer(
            input({
              billingCountry: country,
              expectedBillingCountry: null,
            })
          );

        expect(
          result.billingCountry
        ).toBe(country);
      }
    );

    it.each([
      "order",
      "service",
    ] as const)(
      "BC08/09 - Rejects change with existing %s",
      async (workflow) => {
        customerDatabase({ workflow });

        await expect(
          saveReportCustomer(
            input({
              billingCountry: "IN",
              confirmBillingCountryChange:
                true,
            })
          )
        ).rejects.toMatchObject({
          status: 409,
          code:
            "CUSTOMER_ASSOCIATION_LOCKED",
        });

        assertNoWrites();
      }
    );

    it.each([
      "US",
      "",
      null,
      undefined,
      123,
    ])(
      "BC15 - Rejects invalid country %j",
      async (country) => {
        await expect(
          saveReportCustomer(
            input({
              billingCountry: country,
            })
          )
        ).rejects.toMatchObject({
          status: 400,
        });

        expect(
          m.db
        ).not.toHaveBeenCalled();
      }
    );

    it(
      "BC16 - Rejects invalid original country",
      async () => {
        await expect(
          saveReportCustomer(
            input({
              expectedBillingCountry:
                "US",
            })
          )
        ).rejects.toMatchObject({
          status: 400,
          code:
            "INVALID_EXPECTED_BILLING_COUNTRY",
        });

        assertNoWrites();
      }
    );

    it(
      "BC17 - Rejects non-boolean confirmation",
      async () => {
        await expect(
          saveReportCustomer(
            input({
              confirmBillingCountryChange:
                "true",
            })
          )
        ).rejects.toMatchObject({
          status: 400,
          code:
            "INVALID_BILLING_COUNTRY_CONFIRMATION",
        });

        assertNoWrites();
      }
    );

    it(
      "BC18 - Confirmation cannot bypass missing original country",
      async () => {
        await expect(
          saveReportCustomer(
            input({
              billingCountry: "IN",
              expectedBillingCountry:
                undefined,
              confirmBillingCountryChange:
                true,
            })
          )
        ).rejects.toMatchObject({
          status: 409,
          code:
            "BILLING_COUNTRY_CHANGE_CONFIRMATION_REQUIRED",
        });

        assertNoWrites();
      }
    );
  }
);

// ============================================
// 2. Cross-country customer association
// ============================================

describe(
  "Cross-country customer association",
  () => {
    it.each([
      ["IN", "AE"],
      ["AE", "IN"],
    ] as const)(
      "BC10/11 - Historical %s customer can select %s",
      async (historicalCountry, country) => {
        customerDatabase({
          country,
          historicalCountry,
          existingCustomer: true,
        });

        const result =
          await saveReportCustomer(
            input({
              billingCountry: country,
              expectedBillingCountry: country,
              confirmExistingCustomer: true,
            })
          );

        expect(
          result.customerId
        ).toBe(CUSTOMER_ID);

        expect(
          result.existingCustomer
        ).toBe(true);

        expect(
          result.billingCountry
        ).toBe(country);

        expect(
          reportUpdate()?.[2]
        ).toBe(country);

        expect(
          queries().some(
            (q) =>
              q.startsWith(
                "insert into public.leads"
              )
          )
        ).toBe(false);

        const update = queries().find(
          (q) =>
            q.startsWith(
              "update public.leads"
            )
        );

        expect(update).toContain(
          "billing_country = coalesce( billing_country, ? )"
        );
      }
    );

    it(
      "BC12 - Indian phone number does not override UAE billing",
      async () => {
        const result =
          await saveReportCustomer(
            input({
              phoneNumber: PHONE,
              billingCountry: "AE",
            })
          );

        expect(
          result.phoneNumber
        ).toBe(PHONE);

        expect(
          result.billingCountry
        ).toBe("AE");

        expect(
          reportUpdate()?.[2]
        ).toBe("AE");
      }
    );

    it(
      "BC19 - Existing customer requires confirmation",
      async () => {
        customerDatabase({
          existingCustomer: true,
        });

        await expect(
          saveReportCustomer(input())
        ).rejects.toMatchObject({
          status: 409,
          code:
            "EXISTING_CUSTOMER_CONFIRMATION_REQUIRED",
        });

        assertNoWrites();
      }
    );

    it(
      "BC20 - Conflicting customer name rejected",
      async () => {
        customerDatabase({
          existingCustomer: true,
          customerName:
            "Different Customer",
        });

        await expect(
          saveReportCustomer(
            input({
              confirmExistingCustomer:
                true,
            })
          )
        ).rejects.toMatchObject({
          status: 409,
          code: "CUSTOMER_NAME_CONFLICT",
        });

        assertNoWrites();
      }
    );

    it(
      "BC21 - Linked customer phone cannot be replaced",
      async () => {
        customerDatabase({
          linkedCustomer: true,
          customerPhone:
            "+919876543211",
        });

        await expect(
          saveReportCustomer(input())
        ).rejects.toMatchObject({
          status: 409,
          code: "CUSTOMER_PHONE_CONFLICT",
        });

        assertNoWrites();
      }
    );

    it.each([
      ["converted", "REQUEST_CONVERTED"],
      ["closed", "REQUEST_CLOSED"],
    ])(
      "BC22 - Rejects %s report",
      async (status, code) => {
        customerDatabase({ status });

        await expect(
          saveReportCustomer(input())
        ).rejects.toMatchObject({
          status: 409,
          code,
        });

        assertNoWrites();
      }
    );

    it(
      "BC23 - Preserves report delivery status",
      async () => {
        customerDatabase({
          status: "report_sent",
          linkedCustomer: true,
        });

        const result =
          await saveReportCustomer(input());

        expect(
          result.status
        ).toBe("report_sent");
      }
    );

    it(
      "BC24 - Locks report before checking workflow",
      async () => {
        await saveReportCustomer(input());

        const q = queries();

        const reportLock = q.findIndex(
          (value) =>
            value.endsWith(
              "for update of r"
            )
        );

        const requestLock = q.findIndex(
          (value) =>
            value.endsWith(
              "for update of rr"
            )
        );

        const workflowCheck = q.findIndex(
          (value) =>
            value.startsWith(
              "select o.id"
            )
        );

        const phoneLock = q.findIndex(
          (value) =>
            value.startsWith(
              "select pg_advisory_xact_lock"
            )
        );

        expect(
          reportLock
        ).toBeGreaterThanOrEqual(0);

        expect(
          requestLock
        ).toBeGreaterThan(reportLock);

        expect(
          workflowCheck
        ).toBeGreaterThan(requestLock);

        expect(
          phoneLock
        ).toBeGreaterThan(workflowCheck);
      }
    );
  }
);

// ============================================
// 3. Paid report conversion
// ============================================

describe(
  "Report conversion safeguards",
  () => {
    it(
      "BC13 - Requires report and order country equality",
      async () => {
        conversionDatabase(0);

        expect(
          await convert()
        ).toBe(false);

        expect(
          conversionQuery()
        ).toContain(
          "o.country = rr.billing_country"
        );
      }
    );

    it(
      "BC14 - Conversion does not require historical customer country equality",
      async () => {
        conversionDatabase(1);

        expect(
          await convert()
        ).toBe(true);

        expect(
          conversionQuery()
        ).not.toContain(
          "l.billing_country"
        );
      }
    );

    it(
      "BC25 - Preserves gateway and currency safeguards",
      async () => {
        conversionDatabase();

        await convert();

        const q = conversionQuery();

        expect(q).toContain(
          "o.provider = 'razorpay'"
        );

        expect(q).toContain(
          "o.country = 'in'"
        );

        expect(q).toContain(
          "o.currency = 'inr'"
        );

        expect(q).toContain(
          "o.provider = 'stripe'"
        );

        expect(q).toContain(
          "o.country = 'ae'"
        );

        expect(q).toContain(
          "o.currency = 'aed'"
        );
      }
    );

    it(
      "BC26 - Preserves service and order consistency",
      async () => {
        conversionDatabase();

        await convert();

        const q = conversionQuery();

        expect(q).toContain(
          "sr.country = o.country"
        );

        expect(q).toContain(
          "sr.currency = o.currency"
        );

        expect(q).toContain(
          "sr.amount = o.amount"
        );

        expect(q).toContain(
          "sr.lead_id = o.lead_id"
        );
      }
    );

    it(
      "BC27 - Preserves paid order and privacy requirements",
      async () => {
        conversionDatabase();

        await convert();

        const q = conversionQuery();

        expect(q).toContain(
          "o.status = 'paid'"
        );

        expect(q).toContain(
          "o.paid_at is not null"
        );

        expect(q).toContain(
          "o.provider_ref is not null"
        );

        expect(q).toContain(
          "o.terms_accepted_at is not null"
        );

        expect(q).toContain(
          "l.whatsapp_confirmed_at is not null"
        );

        expect(q).toContain(
          "not like '%@deleted.invalid'"
        );

        expect(q).toContain(
          "o.phone_number = l.phone_number"
        );
      }
    );

    it(
      "BC28 - Unexpected duplicate conversion rejected",
      async () => {
        conversionDatabase(2);

        await expect(
          convert()
        ).rejects.toThrow(
          "Unexpected report conversion count."
        );
      }
    );

    it(
      "BC29 - Invalid order ID rejected before SQL",
      async () => {
        await expect(
          convertPaidReport(
            m.tx as unknown as TransactionSql,
            "invalid"
          )
        ).rejects.toThrow(
          "Invalid order identifier."
        );

        expect(
          m.tx
        ).not.toHaveBeenCalled();
      }
    );
  }
);