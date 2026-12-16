
import "server-only";

import {
  parsePhoneNumberFromString,
} from "libphonenumber-js/max";

import { db } from "@/lib/db";

import type {
  CountryCode,
} from "@/config/prices";

// --------------------------------------------------
// Validation
// --------------------------------------------------

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_NAME_LENGTH = 100;

const MAX_NOTES_LENGTH = 2000;

// --------------------------------------------------
// Types
// --------------------------------------------------

export type ReportRequestStatus =
  | "requested"
  | "contacted"
  | "report_sent"
  | "converted"
  | "closed";

type CareerLevel =
  | "fresher"
  | "experienced";

export type SaveReportCustomerInput = {
  requestId: string;
  name: unknown;
  phoneNumber: unknown;
  billingCountry: unknown;
  expectedBillingCountry?: unknown;
  confirmBillingCountryChange?: unknown;
  notes?: unknown;
  confirmExistingCustomer?: unknown;
};

type ReportRequestRow = {
  id: string;
  report_id: string;
  lead_id: string | null;
  status: ReportRequestStatus;
  billing_country: CountryCode | null;
  market: string | null;
  career_level: string | null;
};

type CustomerRow = {
  id: string;
  name: string | null;
  phone_number: string | null;
  billing_country: CountryCode | null;
  lead_status: string;
};

export type SaveReportCustomerResult = {
  ok: true;
  customerId: string;
  requestId: string;
  name: string;
  phoneNumber: string;
  billingCountry: CountryCode;
  existingCustomer: boolean;
  status: ReportRequestStatus;
};

// --------------------------------------------------
// Safe application errors
// --------------------------------------------------

export class CustomerManagementError
  extends Error {
  readonly status: number;
  readonly code: string;

  constructor(
    message: string,
    status = 400,
    code = "CUSTOMER_ERROR"
  ) {
    super(message);

    this.name =
      "CustomerManagementError";

    this.status = status;
    this.code = code;
  }
}

// --------------------------------------------------
// Customer name validation
// --------------------------------------------------

function normalizeName(
  value: unknown
): string {
  if (typeof value !== "string") {
    throw new CustomerManagementError(
      "Please enter the customer name."
    );
  }

  const name = value
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ");

  if (
    !name ||
    name.length > MAX_NAME_LENGTH ||
    /[\u0000-\u001F\u007F]/u.test(name)
  ) {
    throw new CustomerManagementError(
      "Please enter a valid customer name."
    );
  }

  return name;
}

function comparableName(
  value: string
): string {
  return value
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

// --------------------------------------------------
// International WhatsApp number validation
// --------------------------------------------------

export function normalizeCustomerPhone(
  value: unknown
): string {
  if (typeof value !== "string") {
    throw new CustomerManagementError(
      "Please enter a WhatsApp number."
    );
  }

  const raw = value.trim();

  if (
    !raw ||
    raw.length > 40 ||
    !raw.startsWith("+") ||
    !/^\+[0-9 ()-]+$/.test(raw)
  ) {
    throw new CustomerManagementError(
      "Enter the WhatsApp number with its international country code."
    );
  }

  const parsed =
    parsePhoneNumberFromString(
      raw,
      { extract: false }
    );

  if (
    !parsed ||
    !parsed.isValid() ||
    parsed.ext
  ) {
    throw new CustomerManagementError(
      "Please enter a valid international WhatsApp number."
    );
  }

  return parsed.number;
}

// --------------------------------------------------
// Billing country validation
// --------------------------------------------------

function normalizeBillingCountry(
  value: unknown
): CountryCode {
  if (
    value !== "IN" &&
    value !== "AE"
  ) {
    throw new CustomerManagementError(
      "Please select India or UAE as the billing country."
    );
  }

  return value;
}

// --------------------------------------------------
// Executive notes validation
// --------------------------------------------------

function normalizeNotes(
  value: unknown
): string | null {
  if (
    value === undefined ||
    value === null
  ) {
    return null;
  }

  if (typeof value !== "string") {
    throw new CustomerManagementError(
      "Invalid executive notes."
    );
  }

  const notes = value
    .normalize("NFC")
    .trim();

  if (
    notes.length > MAX_NOTES_LENGTH ||
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u
      .test(notes)
  ) {
    throw new CustomerManagementError(
      "Executive notes must contain no more than 2000 characters and no invalid control characters."
    );
  }

  return notes || null;
}

// --------------------------------------------------
// Report metadata validation
// --------------------------------------------------

function validMarket(
  value: string | null
): CountryCode | null {
  return value === "IN" ||
    value === "AE"
    ? value
    : null;
}

function validCareerLevel(
  value: string | null
): CareerLevel | null {
  return value === "fresher" ||
    value === "experienced"
    ? value
    : null;
}

// --------------------------------------------------
// Save customer and confirm WhatsApp contact
// --------------------------------------------------

export async function saveReportCustomer(
  input: SaveReportCustomerInput
): Promise<SaveReportCustomerResult> {
  if (
    typeof input.requestId !== "string" ||
    !UUID_RE.test(input.requestId)
  ) {
    throw new CustomerManagementError(
      "Invalid report request.",
      400,
      "INVALID_REQUEST_ID"
    );
  }

  const name = normalizeName(
    input.name
  );

  const phoneNumber =
    normalizeCustomerPhone(
      input.phoneNumber
    );

  const billingCountry =
    normalizeBillingCountry(
      input.billingCountry
    );

  const notes = normalizeNotes(
    input.notes
  );

  const confirmExistingCustomer =
    input.confirmExistingCustomer === true;

  const sql = db();

  return await sql.begin(
    async (tx) => {
      await tx`
        SET LOCAL lock_timeout = '5s'
      `;

      await tx`
        SET LOCAL statement_timeout = '15s'
      `;

      await tx`
        LOCK TABLE
          public.reports,
          public.report_requests,
          public.leads,
          public.orders,
          public.service_requests
        IN ROW EXCLUSIVE MODE
      `;

      // Lock the parent report first.
      //
      // This follows the lock order used
      // by the public report request API.

      const reports = await tx<
        { id: string }[]
      >`
        SELECT r.id
        FROM public.reports AS r
        INNER JOIN public.report_requests AS rr
          ON rr.report_id = r.id
        WHERE rr.id = ${input.requestId}::uuid
          AND r.expires_at > now()
        FOR UPDATE OF r
      `;

      if (!reports[0]) {
        throw new CustomerManagementError(
          "The report request was not found or has expired.",
          404,
          "REPORT_NOT_FOUND"
        );
      }

      // Lock the report request.

      const requests = await tx<
        ReportRequestRow[]
      >`
        SELECT
          rr.id,
          rr.report_id,
          rr.lead_id,
          rr.status,
          rr.billing_country,
          r.meta ->> 'applyingTo'
            AS market,
          r.meta ->> 'level'
            AS career_level
        FROM public.report_requests AS rr
        INNER JOIN public.reports AS r
          ON r.id = rr.report_id
        WHERE rr.id = ${input.requestId}::uuid
          AND r.expires_at > now()
        FOR UPDATE OF rr
      `;

      const request = requests[0];

      if (!request) {
        throw new CustomerManagementError(
          "The report request was not found or has expired.",
          404,
          "REPORT_NOT_FOUND"
        );
      }

      // Validate billing country against the locked
      // report request, not the customer's phone number
      // or historical billing country.

      const expectedCountry =
        input.expectedBillingCountry;

      const countryChangeConfirmed =
        input.confirmBillingCountryChange;

      if (
        expectedCountry !== undefined &&
        expectedCountry !== null &&
        expectedCountry !== "IN" &&
        expectedCountry !== "AE"
      ) {
        throw new CustomerManagementError(
          "Invalid original billing country.",
          400,
          "INVALID_EXPECTED_BILLING_COUNTRY"
        );
      }

      if (
        countryChangeConfirmed !== undefined &&
        typeof countryChangeConfirmed !== "boolean"
      ) {
        throw new CustomerManagementError(
          "Invalid billing country confirmation.",
          400,
          "INVALID_BILLING_COUNTRY_CONFIRMATION"
        );
      }

      if (
        expectedCountry !== undefined &&
        expectedCountry !== request.billing_country
      ) {
        throw new CustomerManagementError(
          "The billing country has changed. Refresh the page before saving.",
          409,
          "BILLING_COUNTRY_STALE"
        );
      }

      if (
        request.billing_country !== null &&
        request.billing_country !== billingCountry
      ) {
        if (
          expectedCountry !== request.billing_country ||
          countryChangeConfirmed !== true
        ) {
          throw new CustomerManagementError(
            "Confirm the billing country change before saving customer details.",
            409,
            "BILLING_COUNTRY_CHANGE_CONFIRMATION_REQUIRED"
          );
        }
      }

      // Do not modify converted requests.

      if (request.status === "converted") {
        throw new CustomerManagementError(
          "This report has already been converted into a paid service.",
          409,
          "REQUEST_CONVERTED"
        );
      }

      // Do not modify closed requests.

      if (request.status === "closed") {
        throw new CustomerManagementError(
          "This report request is closed.",
          409,
          "REQUEST_CLOSED"
        );
      }

      // Prevent changes to customer information
      // while a payment or service workflow exists.
      //
      // The parent report and request are already
      // locked, preventing concurrent creation
      // through the report service backend.

      const existingWorkflows = await tx<
        { id: string }[]
      >`
        select o.id

        from public.orders o

        where (
          o.report_request_id =
            ${request.id}::uuid

          or o.report_id =
            ${request.report_id}::uuid
        )

        union all

        select sr.id

        from public.service_requests sr

        where (
          sr.report_request_id =
            ${request.id}::uuid

          or sr.report_id =
            ${request.report_id}::uuid
        )

        and (
          sr.status <> 'cancelled'

          or sr.order_id is not null

          or sr.checkout_creation_status <>
            'not_started'
        )

        limit 1
      `;

      if (existingWorkflows.length !== 0) {
        throw new CustomerManagementError(
          "Customer details and billing country are locked because a paid service workflow already exists.",
          409,
          "CUSTOMER_ASSOCIATION_LOCKED"
        );
      }

      // Serialize customer operations
      // using the normalized phone number.
      //
      // The database unique index provides
      // additional duplicate protection.

      await tx`
        SELECT pg_advisory_xact_lock(
          hashtextextended(
            ${"customer-phone:" + phoneNumber}::text,
            0
          )
        )
      `;

      let customer: CustomerRow;

      let existingCustomer = false;

      // --------------------------------------------
      // Case 1: Report already linked to a customer
      // --------------------------------------------

      if (request.lead_id) {
        const linked = await tx<
          CustomerRow[]
        >`
          SELECT
            id,
            name,
            phone_number,
            billing_country,
            lead_status
          FROM public.leads
          WHERE id = ${request.lead_id}::uuid
          FOR UPDATE
        `;

        const current = linked[0];

        if (!current) {
          throw new CustomerManagementError(
            "The linked customer could not be found.",
            409,
            "LINKED_CUSTOMER_NOT_FOUND"
          );
        }

        // Prevent accidental reassignment
        // of a report to another customer.

        if (
          current.phone_number !== phoneNumber
        ) {
          throw new CustomerManagementError(
            "This report is already linked to another phone number. Manual review is required.",
            409,
            "CUSTOMER_PHONE_CONFLICT"
          );
        }

        if (
          current.name &&
          comparableName(current.name) !==
            comparableName(name)
        ) {
          throw new CustomerManagementError(
            "The customer name conflicts with the existing record. Manual review is required.",
            409,
            "CUSTOMER_NAME_CONFLICT"
          );
        }

        customer = current;

        existingCustomer = true;
      } else {
        // ------------------------------------------
        // Case 2: Search for an existing customer
        // ------------------------------------------

        const matches = await tx<
          CustomerRow[]
        >`
          SELECT
            id,
            name,
            phone_number,
            billing_country,
            lead_status
          FROM public.leads
          WHERE phone_number = ${phoneNumber}
          FOR UPDATE
        `;

        const match = matches[0];

        if (match) {
          if (
            match.name &&
            comparableName(match.name) !==
              comparableName(name)
          ) {
            throw new CustomerManagementError(
              "This WhatsApp number belongs to an existing customer with a different name. Manual review is required.",
              409,
              "CUSTOMER_NAME_CONFLICT"
            );
          }

          // Require the executive to confirm
          // that the matching customer is correct.

          if (!confirmExistingCustomer) {
            throw new CustomerManagementError(
              "A customer with this WhatsApp number already exists. Confirm the existing customer before linking this report.",
              409,
              "EXISTING_CUSTOMER_CONFIRMATION_REQUIRED"
            );
          }

          customer = match;

          existingCustomer = true;
        } else {
          // ----------------------------------------
          // Case 3: Create a new customer
          // ----------------------------------------

          const created = await tx<
            CustomerRow[]
          >`
            INSERT INTO public.leads (
              name,
              phone_number,
              billing_country,
              country,
              level,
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
              ${phoneNumber},
              ${billingCountry},
              ${validMarket(request.market)},
              ${validCareerLevel(
                request.career_level
              )},
              'free_ats',
              'contacted',
              false,
              false,
              now(),
              now(),
              now(),
              now()
            )
            ON CONFLICT (phone_number)
              WHERE phone_number IS NOT NULL
            DO NOTHING
            RETURNING
              id,
              name,
              phone_number,
              billing_country,
              lead_status
          `;

          if (!created[0]) {
            throw new CustomerManagementError(
              "A matching customer was created by another request. Please refresh and try again.",
              409,
              "CUSTOMER_CONCURRENT_UPDATE"
            );
          }

          customer = created[0];
        }
      }

      // Update existing customer information
      // without overwriting established identity,
      // original source or marketing preferences.

      if (existingCustomer) {
        const updated = await tx<
          CustomerRow[]
        >`
          UPDATE public.leads
          SET
            name = COALESCE(
              name,
              ${name}
            ),

            billing_country = COALESCE(
              billing_country,
              ${billingCountry}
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

          RETURNING
            id,
            name,
            phone_number,
            billing_country,
            lead_status
        `;

        if (!updated[0]) {
          throw new CustomerManagementError(
            "Unable to update the customer.",
            409,
            "CUSTOMER_UPDATE_FAILED"
          );
        }

        customer = updated[0];
      }

      // Link the customer to the report request.
      //
      // Do not populate reports.lead_id because
      // that field belongs to the legacy email flow.
      //
      // Never reset report_sent or converted status.

      const saved = await tx<
        { status: ReportRequestStatus }[]
      >`
        UPDATE public.report_requests
        SET
          lead_id = ${customer.id}::uuid,

          billing_country = ${billingCountry},

          notes = CASE
            WHEN ${input.notes !== undefined}
            THEN ${notes}::text
            ELSE notes
          END,

          status = CASE
            WHEN status = 'requested'
            THEN 'contacted'
            ELSE status
          END,

          contacted_at = COALESCE(
            contacted_at,
            now()
          ),

          updated_at = now()

        WHERE id = ${request.id}::uuid

        RETURNING status
      `;

      if (!saved[0]) {
        throw new CustomerManagementError(
          "Unable to link the customer to the report.",
          409,
          "REPORT_UPDATE_FAILED"
        );
      }

      return {
        ok: true,
        customerId: customer.id,
        requestId: request.id,
        name: customer.name ?? name,
        phoneNumber,
        billingCountry,
        existingCustomer,
        status: saved[0].status,
      };
    }
  );
}
