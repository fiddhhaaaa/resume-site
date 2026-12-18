import "server-only";

import { db } from "@/lib/db";
import {
  normalizeCustomerPhone,
  CustomerManagementError,
} from "@/lib/admin/customers";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type CustomerInput = {
  requestId: string;
  name: unknown;
  phoneNumber: unknown;
  email: unknown;
  notes: unknown;
  confirmContact: unknown;
  confirmTerms: unknown;
  confirmExistingCustomer: unknown;
};

type RequestRow = {
  id: string;
  lead_id: string | null;
  report_request_id: string | null;
  report_id: string | null;
  order_id: string | null;
  name: string | null;
  phone_number: string | null;
  email: string | null;
  country: "IN" | "AE";
  status: string;
  source: string;
  checkout_creation_status: string;
};

type CustomerRow = {
  id: string;
  name: string | null;
  phone_number: string | null;
  email: string | null;
  lead_status: string | null;
};

function fail(
  message: string,
  status = 400,
  code = "SERVICE_CUSTOMER_ERROR"
): never {
  throw new CustomerManagementError(
    message,
    status,
    code
  );
}

function normalizeName(value: unknown) {
  if (typeof value !== "string") {
    fail("Customer name is required.");
  }

  if (/[\u0000-\u001F\u007F]/u.test(value)) {
    fail("Invalid customer name.");
  }

  const name = value
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ");

  if (!name || name.length > 100) {
    fail("Enter a valid customer name.");
  }

  return name;
}

function comparableName(value: string) {
  return value
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function normalizeEmail(value: unknown) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  if (typeof value !== "string") {
    fail("Invalid email address.");
  }

  const email = value.trim().toLowerCase();

  if (!email) return null;

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    /[\u0000-\u001F\u007F]/u.test(email) ||
    email.endsWith("@deleted.invalid")
  ) {
    fail("Enter a valid email address.");
  }

  return email;
}

function normalizeNotes(value: unknown) {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value !== "string") {
    fail("Invalid executive notes.");
  }

  const notes = value.normalize("NFC").trim();

  if (
    notes.length > 2000 ||
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(notes)
  ) {
    fail("Executive notes must not exceed 2000 characters.");
  }

  return notes || null;
}

export async function saveServiceCustomer(
  input: CustomerInput
) {
  if (!UUID_RE.test(input.requestId)) {
    fail("Invalid service request.");
  }

  if (input.confirmContact !== true) {
    fail("Confirm actual WhatsApp contact first.");
  }

  if (
    typeof input.confirmTerms !== "boolean" ||
    typeof input.confirmExistingCustomer !== "boolean"
  ) {
    fail("Invalid confirmation fields.");
  }

  const name = normalizeName(input.name);
  const phone = normalizeCustomerPhone(input.phoneNumber);
  const email = normalizeEmail(input.email);
  const notes = normalizeNotes(input.notes);

  const sql = db();

  try {
    return await sql.begin(async (tx) => {
    await tx`SET LOCAL lock_timeout = '5s'`;
    await tx`SET LOCAL statement_timeout = '15s'`;

    await tx`
      LOCK TABLE public.leads
      IN ROW EXCLUSIVE MODE
    `;

    await tx`
      LOCK TABLE public.service_requests
      IN ROW EXCLUSIVE MODE
    `;

    const requests = await tx<RequestRow[]>`
      SELECT
        id,
        lead_id,
        report_request_id,
        report_id,
        order_id,
        name,
        phone_number,
        email,
        country,
        status,
        source,
        checkout_creation_status
      FROM public.service_requests
      WHERE id = ${input.requestId}::uuid
        AND payment_option = 'pay_after'
        AND (
          email IS NULL
          OR lower(email) NOT LIKE '%@deleted.invalid'
        )
      FOR UPDATE
    `;

    const request = requests[0];

    if (!request) {
      fail("Service request not found.", 404);
    }

    if (
      !["requested", "contacted", "in_progress", "resume_ready"]
        .includes(request.status) ||
      request.order_id !== null ||
      request.checkout_creation_status !== "not_started"
    ) {
      fail(
        "Customer details cannot be changed at this stage.",
        409
      );
    }

    if (
      request.country !== "IN" &&
      request.country !== "AE"
    ) {
      fail("Invalid billing country.", 409);
    }

    // Report-linked requests will be handled by
    // the dedicated linking workflow in Step 8.

    if (request.report_request_id || request.report_id) {
      fail(
        "This request requires linked-report customer management.",
        409
      );
    }

    if (
      request.phone_number &&
      request.phone_number !== phone
    ) {
      fail(
        "The existing WhatsApp number cannot be changed here.",
        409,
        "CUSTOMER_PHONE_CONFLICT"
      );
    }

    if (
      request.name &&
      comparableName(request.name) !== comparableName(name)
    ) {
      fail(
        "The existing customer name requires manual review.",
        409,
        "CUSTOMER_NAME_CONFLICT"
      );
    }

    await tx`
      SELECT pg_advisory_xact_lock(
        hashtextextended(
          ${"customer-phone:" + phone}::text,
          0
        )
      )
    `;

    if (email) {
      await tx`
        SELECT pg_advisory_xact_lock(
          hashtextextended(
            ${"customer-email:" + email}::text,
            0
          )
        )
      `;
    }

    let customer: CustomerRow | undefined;

    if (request.lead_id) {
      const linked = await tx<CustomerRow[]>`
        SELECT id, name, phone_number, email, lead_status
        FROM public.leads
        WHERE id = ${request.lead_id}::uuid
        FOR UPDATE
      `;

      customer = linked[0];

      if (!customer || customer.phone_number !== phone) {
        fail(
          "The linked customer identity conflicts.",
          409
        );
      }
    } else {
      const matches = await tx<CustomerRow[]>`
        SELECT id, name, phone_number, email, lead_status
        FROM public.leads
        WHERE phone_number = ${phone}
           OR (
             ${email}::text IS NOT NULL
             AND lower(trim(email)) = ${email}::text
           )
        ORDER BY id
        FOR UPDATE
      `;

      if (matches.length > 1) {
        fail(
          "The email and WhatsApp number match conflicting customer records. Manual review is required.",
          409,
          "CUSTOMER_IDENTITY_CONFLICT"
        );
      }

      customer = matches[0];

      if (
        customer &&
        (
          customer.lead_status === null ||
          customer.lead_status === "do_not_contact"
        )
      ) {
        fail(
          "The linked customer is not eligible.",
          409,
          "CUSTOMER_NOT_ELIGIBLE"
        );
      }

      if (
        customer &&
        input.confirmExistingCustomer !== true
      ) {
        fail(
          "An existing customer was found. Verify their identity before linking.",
          409,
          "EXISTING_CUSTOMER_CONFIRMATION_REQUIRED"
        );
      }
    }

    if (customer) {
      if (
        customer.phone_number &&
        customer.phone_number !== phone
      ) {
        fail(
          "This email is already associated with a different WhatsApp number.",
          409,
          "CUSTOMER_PHONE_CONFLICT"
        );
      }

      if (email) {
        const conflicts = await tx<{ id: string }[]>`
          SELECT id
          FROM public.leads
          WHERE lower(trim(email)) = ${email}
            AND id <> ${customer.id}::uuid
          ORDER BY id
          FOR UPDATE
        `;

        if (conflicts.length > 0) {
          fail(
            "The email belongs to another customer record.",
            409,
            "CUSTOMER_EMAIL_CONFLICT"
          );
        }
      }

      if (
        customer.lead_status === null ||
        customer.lead_status === "do_not_contact"
      ) {
        fail(
          "The linked customer is not eligible.",
          409,
          "CUSTOMER_NOT_ELIGIBLE"
        );
      }

      if (
        customer.email?.toLowerCase().endsWith("@deleted.invalid")
      ) {
        fail("Customer identity requires manual review.", 409);
      }

      if (
        customer.name &&
        comparableName(customer.name) !== comparableName(name)
      ) {
        fail(
          "The customer name conflicts with an existing record.",
          409,
          "CUSTOMER_NAME_CONFLICT"
        );
      }

      if (
        email &&
        customer.email &&
        customer.email.trim().toLowerCase() !== email
      ) {
        fail(
          "The email conflicts with an existing customer.",
          409,
          "CUSTOMER_EMAIL_CONFLICT"
        );
      }

      const updated = await tx<CustomerRow[]>`
        UPDATE public.leads
        SET
          name = COALESCE(name, ${name}),
          phone_number = COALESCE(
            phone_number,
            ${phone}
          ),
          email = COALESCE(email, ${email}),
          billing_country = COALESCE(
            billing_country,
            ${request.country}
          ),
          lead_status = CASE
            WHEN lead_status = 'new'
            THEN 'contacted'
            ELSE lead_status
          END,
          whatsapp_confirmed_at = COALESCE(
            whatsapp_confirmed_at,
            now()
          ),
          last_contacted_at = now(),
          updated_at = now()
        WHERE id = ${customer.id}::uuid
          AND lead_status <> 'do_not_contact'
        RETURNING id, name, phone_number, email, lead_status
      `;

      if (updated.length !== 1) {
        fail("Unable to update customer.", 409);
      }

      customer = updated[0];
    } else {
      const created = await tx<CustomerRow[]>`
        INSERT INTO public.leads (
          name,
          phone_number,
          email,
          billing_country,
          source,
          lead_status,
          consent_marketing,
          whatsapp_marketing_consent,
          whatsapp_confirmed_at,
          last_contacted_at,
          created_at,
          updated_at
        )
        VALUES (
          ${name},
          ${phone},
          ${email},
          ${request.country},
          ${request.source === "direct"
            ? "direct_pay_after"
            : request.source},
          'contacted',
          false,
          false,
          now(),
          now(),
          now(),
          now()
        )
        ON CONFLICT DO NOTHING
        RETURNING id, name, phone_number, email, lead_status
      `;

      if (created.length !== 1) {
        fail(
          "Customer records changed. Refresh and try again.",
          409
        );
      }

      customer = created[0];
    }

    const saved = await tx<{ id: string; status: string }[]>`
      UPDATE public.service_requests
      SET
        lead_id = ${customer.id}::uuid,
        name = ${customer.name ?? name},
        phone_number = ${phone},
        email = ${customer.email?.trim().toLowerCase() ?? null},
        notes = ${notes},
        status = CASE
          WHEN status = 'requested'
          THEN 'contacted'
          ELSE status
        END,
        contacted_at = COALESCE(contacted_at, now()),
        whatsapp_confirmed_at = COALESCE(
          whatsapp_confirmed_at,
          now()
        ),
        terms_accepted_at = CASE
          WHEN ${input.confirmTerms === true}::boolean
          THEN COALESCE(terms_accepted_at, now())
          ELSE terms_accepted_at
        END,
        updated_at = now()
      WHERE id = ${request.id}::uuid
        AND order_id IS NULL
        AND checkout_creation_status = 'not_started'
      RETURNING id, status
    `;

    if (saved.length !== 1) {
      fail("Unable to save service customer.", 409);
    }

    return {
      ok: true,
      requestId: saved[0].id,
      status: saved[0].status,
    };
    });
  } catch (error) {
    const diagnostic = error as {
      code?: string;
    };

    if (diagnostic?.code === "23505") {
      fail(
        "The email or WhatsApp number is already associated with another customer record. Refresh and verify the customer details.",
        409,
        "CUSTOMER_IDENTITY_CONFLICT"
      );
    }

    throw error;
  }
}