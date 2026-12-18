import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { allow } from "@/lib/rate-limit";

import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

import {
  CustomerManagementError,
} from "@/lib/admin/customers";

import {
  saveServiceCustomer,
} from "@/lib/admin/service-customers";

const MAX_BODY_BYTES = 8192;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RouteContext = {
  params: Promise<{ id: string }>;
};

type StatusRow = {
  report_id: string | null;
  report_request_id: string | null;
  source: string;
  association_valid: boolean;
  id: string;
  status: string;
  lead_id: string | null;
  name: string | null;
  phone_number: string | null;
  contacted_at: Date | null;
  whatsapp_confirmed_at: Date | null;
  terms_accepted_at: Date | null;
  order_id: string | null;
  checkout_creation_status: string;
};

function respond(
  body: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(body, {
    status,
    headers: adminResponseHeaders(),
  });
}

function fail(
  error: string,
  status = 400,
  code = "SERVICE_REQUEST_ERROR"
) {
  return respond({ ok: false, error, code }, status);
}

async function readBody(req: Request) {
  const mediaType = (
    req.headers.get("content-type") ?? ""
  )
    .split(";")[0]
    .trim()
    .toLowerCase();

  if (mediaType !== "application/json") {
    throw new CustomerManagementError(
      "JSON request required.",
      415
    );
  }

  const length = req.headers.get("content-length");

  if (length !== null) {
    const size = Number(length);

    if (!Number.isSafeInteger(size) || size < 0) {
      throw new CustomerManagementError(
        "Invalid request size."
      );
    }

    if (size > MAX_BODY_BYTES) {
      throw new CustomerManagementError(
        "Request is too large.",
        413
      );
    }
  }

  if (!req.body) {
    throw new CustomerManagementError(
      "Request body is required."
    );
  }

  const reader = req.body.getReader();
  const decoder = new TextDecoder("utf-8", {
    fatal: true,
  });

  let total = 0;
  let raw = "";

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      total += value.byteLength;

      if (total > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);

        throw new CustomerManagementError(
          "Request is too large.",
          413
        );
      }

      raw += decoder.decode(value, { stream: true });
    }

    raw += decoder.decode();

    const parsed: unknown = JSON.parse(raw);

    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      throw new CustomerManagementError(
        "Invalid request body."
      );
    }

    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof CustomerManagementError) {
      throw error;
    }

    throw new CustomerManagementError(
      "Invalid request body."
    );
  } finally {
    reader.releaseLock();
  }
}

function validateFields(
  body: Record<string, unknown>,
  allowed: string[]
) {
  if (
    Object.keys(body).some(
      (key) => !allowed.includes(key)
    )
  ) {
    throw new CustomerManagementError(
      "Unsupported request field."
    );
  }
}

async function updateStatus(
  id: string,
  action: unknown,
  confirmed: unknown
) {
  if (confirmed !== true) {
    throw new CustomerManagementError(
      "Explicit confirmation is required."
    );
  }

  if (
    action !== "start_work" &&
    action !== "mark_resume_ready" &&
    action !== "cancel_request"
  ) {
    throw new CustomerManagementError(
      "Unsupported status action."
    );
  }

  const sql = db();

  return await sql.begin(async (tx) => {
    await tx`SET LOCAL lock_timeout = '5s'`;
    await tx`SET LOCAL statement_timeout = '15s'`;

    await tx`
      LOCK TABLE
        public.reports,
        public.report_requests,
        public.leads,
        public.orders,
        public.service_requests
      IN ROW EXCLUSIVE MODE
    `;

    // Lock the parent report before the service request.
    // This matches report-linked service creation.

    await tx`
      SELECT r.id
      FROM public.reports r
      INNER JOIN public.service_requests sr
        ON sr.report_id = r.id
      WHERE sr.id = ${id}::uuid
      FOR UPDATE OF r
    `;

    await tx`
      SELECT rr.id
      FROM public.report_requests rr
      INNER JOIN public.service_requests sr
        ON sr.report_request_id = rr.id
      WHERE sr.id = ${id}::uuid
      FOR UPDATE OF rr
    `;

    const rows = await tx<StatusRow[]>`
      SELECT
        id,
        status,
        lead_id,
        name,
        phone_number,
        contacted_at,
        whatsapp_confirmed_at,
        terms_accepted_at,
        order_id,
        checkout_creation_status,
        report_id,
        report_request_id,
        source,

        (
          (
            report_id IS NULL
            AND report_request_id IS NULL
            AND source <> 'free_ats'
          )

          OR EXISTS (
            SELECT 1
            FROM public.report_requests rr

            INNER JOIN public.reports r
              ON r.id = rr.report_id

            INNER JOIN public.leads l
              ON l.id = rr.lead_id

            WHERE rr.id = sr.report_request_id

              AND rr.report_id = sr.report_id

              AND rr.lead_id = sr.lead_id

              AND rr.billing_country = sr.country

              AND rr.status = 'report_sent'

              AND rr.contacted_at IS NOT NULL

              AND rr.report_sent_at IS NOT NULL

              AND rr.converted_at IS NULL

              AND sr.source = 'free_ats'

              AND sr.name = trim(l.name)

              AND sr.phone_number = l.phone_number

              AND sr.email IS NOT DISTINCT FROM
                lower(trim(l.email))

              AND l.whatsapp_confirmed_at IS NOT NULL

              AND l.lead_status <> 'do_not_contact'

              AND lower(coalesce(l.email, ''))
                NOT LIKE '%@deleted.invalid'


              AND sr.contacted_at IS NOT NULL

              AND sr.whatsapp_confirmed_at IS NOT NULL

              AND sr.terms_accepted_at IS NOT NULL

              AND sr.amount > 0

              AND (
                (
                  sr.country = 'IN'
                  AND sr.currency = 'INR'
                )
                OR (
                  sr.country = 'AE'
                  AND sr.currency = 'AED'
                )
              )

              AND NOT EXISTS (
                SELECT 1
                FROM public.orders o

                WHERE o.report_request_id =
                  sr.report_request_id

                  OR o.report_id = sr.report_id
              )
          )
        ) IS TRUE AS association_valid

      FROM public.service_requests sr
      WHERE id = ${id}::uuid
        AND payment_option = 'pay_after'
        AND (
          email IS NULL
          OR lower(email) NOT LIKE '%@deleted.invalid'
        )
      FOR UPDATE
    `;

    const request = rows[0];

    if (!request) {
      throw new CustomerManagementError(
        "Service request not found.",
        404
      );
    }

    if (
      request.order_id !== null ||
      request.checkout_creation_status !== "not_started"
    ) {
      throw new CustomerManagementError(
        "This request has entered the payment workflow.",
        409
      );
    }

    // Invalid associations must not proceed
    // into resume preparation or payment.
    //
    // Cancellation remains available before
    // checkout creation.

    if (
      action !== "cancel_request" &&
      !request.association_valid
    ) {
      throw new CustomerManagementError(
        "The linked report or customer association requires administrative review.",
        409,
        "REPORT_ASSOCIATION_INVALID"
      );
    }

    // Recheck the linked customer before advancing work.
    // Customer eligibility may have changed since linking.
    // Cancellation remains available before checkout.

    if (action !== "cancel_request") {
      if (!request.lead_id) {
        throw new CustomerManagementError(
          "A confirmed customer is required.",
          409,
          "CUSTOMER_NOT_ELIGIBLE"
        );
      }

      const eligibleCustomers = await tx<
        { id: string }[]
      >`
        SELECT l.id
        FROM public.leads l

        INNER JOIN public.service_requests sr
          ON sr.lead_id = l.id

        WHERE sr.id = ${id}::uuid

          AND l.id = ${request.lead_id}::uuid

          AND l.lead_status IS NOT NULL

          AND l.lead_status <> 'do_not_contact'

          AND lower(coalesce(l.email, ''))
            NOT LIKE '%@deleted.invalid'

          AND sr.name = trim(l.name)

          AND sr.phone_number = l.phone_number

          AND sr.email IS NOT DISTINCT FROM
            lower(trim(l.email))

          AND l.whatsapp_confirmed_at IS NOT NULL

          AND sr.contacted_at IS NOT NULL

          AND sr.whatsapp_confirmed_at IS NOT NULL

          AND sr.terms_accepted_at IS NOT NULL

        FOR UPDATE OF l
      `;

      if (eligibleCustomers.length !== 1) {
        throw new CustomerManagementError(
          "The linked customer is no longer eligible. Review the customer details before continuing.",
          409,
          "CUSTOMER_NOT_ELIGIBLE"
        );
      }
    }

    let nextStatus: string;

    switch (action) {
      case "start_work":
        if (
          request.status !== "contacted" ||
          !request.lead_id ||
          !request.name ||
          !request.phone_number ||
          !request.contacted_at ||
          !request.whatsapp_confirmed_at ||
          !request.terms_accepted_at
        ) {
          throw new CustomerManagementError(
            "Confirm customer contact, identity and terms before starting work.",
            409
          );
        }

        nextStatus = "in_progress";
        break;

      case "mark_resume_ready":
        if (
          request.status !== "in_progress" ||
          !request.lead_id ||
          !request.terms_accepted_at
        ) {
          throw new CustomerManagementError(
            "The resume must be in progress first.",
            409
          );
        }

        nextStatus = "resume_ready";
        break;

      case "cancel_request":
        if (
          ![
            "requested",
            "contacted",
            "in_progress",
            "resume_ready",
          ].includes(request.status)
        ) {
          throw new CustomerManagementError(
            "This request cannot be cancelled.",
            409
          );
        }

        nextStatus = "cancelled";
        break;
    }

    const updated = await tx<
      { id: string; status: string }[]
    >`
      UPDATE public.service_requests
      SET
        status = ${nextStatus},
        updated_at = now()
      WHERE id = ${id}::uuid
        AND status = ${request.status}
        AND order_id IS NULL
        AND checkout_creation_status = 'not_started'
      RETURNING id, status
    `;

    if (updated.length !== 1) {
      throw new CustomerManagementError(
        "Request status changed. Refresh and try again.",
        409
      );
    }

    return {
      ok: true,
      requestId: updated[0].id,
      status: updated[0].status,
    };
  });
}

export async function POST(
  req: Request,
  context: RouteContext
) {
  const denied = guardAdminApi(req);

  if (denied) return denied;

  try {
    const { id } = await context.params;

    if (!UUID_RE.test(id)) {
      return fail("Invalid service request.");
    }

    const permitted = await allow(
      req,
      "admin-service-request-update",
      60,
      3600,
      { failClosed: true }
    );

    if (!permitted) {
      return fail(
        "Too many requests. Try again later.",
        429
      );
    }

    const body = await readBody(req);

    if (body.action === "save_customer") {
      validateFields(body, [
        "action",
        "name",
        "phoneNumber",
        "email",
        "notes",
        "confirmContact",
        "confirmTerms",
        "confirmExistingCustomer",
      ]);

      const result = await saveServiceCustomer({
        requestId: id,
        name: body.name,
        phoneNumber: body.phoneNumber,
        email: body.email,
        notes: body.notes,
        confirmContact: body.confirmContact,
        confirmTerms: body.confirmTerms,
        confirmExistingCustomer:
          body.confirmExistingCustomer,
      });

      return respond(result);
    }

    validateFields(body, [
      "action",
      "confirmed",
    ]);

    const result = await updateStatus(
      id,
      body.action,
      body.confirmed
    );

    return respond(result);
  } catch (error) {
    if (error instanceof CustomerManagementError) {
      return fail(
        error.message,
        error.status,
        error.code
      );
    }

    console.error(
      "Admin service request update failed."
    );

    if (process.env.NODE_ENV === "development") {
      const diagnostic = error as {
        code?: string;
        constraint_name?: string;
        column_name?: string;
        table_name?: string;
        name?: string;
      };

      console.error("Service request diagnostic:", {
        code: diagnostic?.code,
        constraint: diagnostic?.constraint_name,
        column: diagnostic?.column_name,
        table: diagnostic?.table_name,
        errorType: diagnostic?.name,
      });
    }

    return fail(
      "Unable to update service request.",
      503,
      "SERVICE_REQUEST_UNAVAILABLE"
    );
  }
}