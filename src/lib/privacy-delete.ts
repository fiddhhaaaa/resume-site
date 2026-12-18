import type postgres from "postgres";

import { db } from "@/lib/db";
import { randomToken } from "@/lib/tokens";

import {
  collectPrivacySnapshot,
  normalizePreviewIdentifier,
  PrivacyPreviewError,
} from "./privacy-preview";

import {
  verifyPrivacyReviewToken,
} from "./privacy-review-token";

import {
  normalizePrivacySelection,
  validatePrivacySelection,
} from "./privacy-selection";

import type {
  PrivacySelection,
  PrivacyDeletionRequest,
  PrivacyDeletionResult,
} from "./privacy-types";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const MAX_REVIEW_TOKEN_LENGTH = 2048;

// --------------------------------------------------
// DATABASE TYPES
// --------------------------------------------------

type DependencyRow = {
  record_type: string;
  id: string;
};

type CacheKeyRow = {
  cache_key: string;
};

// --------------------------------------------------
// NORMALIZE DELETION REQUEST
// --------------------------------------------------

function normalizeDeletionRequest(
  input: unknown
): PrivacyDeletionRequest {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    throw new PrivacyPreviewError(
      "INVALID_DELETION_REQUEST",
      "A reviewed deletion request is required."
    );
  }

  const candidate =
    input as Record<string, unknown>;

  const allowedFields = new Set([
    "identifier",
    "selection",
    "reviewToken",
    "confirmed",
  ]);

  for (const key of Object.keys(candidate)) {
    if (!allowedFields.has(key)) {
      throw new PrivacyPreviewError(
        "UNKNOWN_REQUEST_FIELD",
        "An unsupported request field was supplied."
      );
    }
  }

  if (candidate.confirmed !== true) {
    throw new PrivacyPreviewError(
      "CONFIRMATION_REQUIRED",
      "Administrator confirmation is required."
    );
  }

  if (
    typeof candidate.reviewToken !== "string" ||
    candidate.reviewToken.length === 0 ||
    candidate.reviewToken.length >
      MAX_REVIEW_TOKEN_LENGTH
  ) {
    throw new PrivacyPreviewError(
      "INVALID_REVIEW_TOKEN",
      "A valid privacy review token is required."
    );
  }

  return {
    identifier:
      normalizePreviewIdentifier(
        candidate.identifier
      ),

    selection:
      normalizePrivacySelection(
        candidate.selection
      ),

    reviewToken:
      candidate.reviewToken,

    confirmed: true,
  };
}

// --------------------------------------------------
// TRANSACTION CONCURRENCY PROTECTION
// --------------------------------------------------

async function lockPrivacyTables(
  tx: postgres.TransactionSql
): Promise<void> {
  await tx`
    SET LOCAL lock_timeout = '5s'
  `;

  await tx`
    SET LOCAL statement_timeout = '15s'
  `;

  // Prevent concurrent writes from changing
  // relationships after snapshot validation.
  //
  // Ordinary SELECT queries remain permitted.
  //
  // These locks are released automatically
  // when the transaction commits or rolls back.

  await tx`
    LOCK TABLE
      public.scoring_cache,
      public.reports,
      public.report_requests,
      public.leads,
      public.orders,
      public.service_requests,
      public.manual_paid_customers,
      public.scoring_cache_reports

    IN SHARE ROW EXCLUSIVE MODE
  `;
}

// --------------------------------------------------
// FOREIGN KEY DEPENDENCY VALIDATION
// --------------------------------------------------

async function validateDependencies(
  tx: postgres.TransactionSql,
  selection: PrivacySelection
): Promise<void> {
  // Postgres.js v4 accepts arrays directly.
  //
  // Explicit PostgreSQL uuid[] casts are retained
  // to ensure correct parameter typing, including
  // empty selection arrays.

  const leadIds =
    selection.leads;

  const orderIds =
    selection.orders;

  const reportIds =
    selection.reports;

  const reportRequestIds =
    selection.reportRequests;

  const serviceRequestIds =
    selection.serviceRequests;

  // Check actual database dependencies,
  // including records that may have been
  // excluded from the customer preview.
  //
  // Do not allow CASCADE or SET NULL to
  // silently modify unselected records.

  const dependencies =
    await tx<DependencyRow[]>`
      SELECT
        'report'::text AS record_type,
        r.id

      FROM public.reports r

      WHERE r.lead_id = ANY(
        ${leadIds}::uuid[]
      )

      AND NOT (
        r.id = ANY(
          ${reportIds}::uuid[]
        )
      )

      UNION ALL

      SELECT
        'report_request'::text,
        rr.id

      FROM public.report_requests rr

      WHERE (
        rr.lead_id = ANY(
          ${leadIds}::uuid[]
        )

        OR rr.report_id = ANY(
          ${reportIds}::uuid[]
        )
      )

      AND NOT (
        rr.id = ANY(
          ${reportRequestIds}::uuid[]
        )
      )

      UNION ALL

      SELECT
        'order'::text,
        o.id

      FROM public.orders o

      WHERE (
        o.lead_id = ANY(
          ${leadIds}::uuid[]
        )

        OR o.report_id = ANY(
          ${reportIds}::uuid[]
        )

        OR o.report_request_id = ANY(
          ${reportRequestIds}::uuid[]
        )
      )

      AND NOT (
        o.id = ANY(
          ${orderIds}::uuid[]
        )
      )

      UNION ALL

      SELECT
        'service_request'::text,
        sr.id

      FROM public.service_requests sr

      WHERE (
        sr.lead_id = ANY(
          ${leadIds}::uuid[]
        )

        OR sr.report_id = ANY(
          ${reportIds}::uuid[]
        )

        OR sr.report_request_id = ANY(
          ${reportRequestIds}::uuid[]
        )

        OR sr.order_id = ANY(
          ${orderIds}::uuid[]
        )
      )

      AND NOT (
        sr.id = ANY(
          ${serviceRequestIds}::uuid[]
        )
      )

      LIMIT 1
    `;

  if (dependencies.length > 0) {
    throw new PrivacyPreviewError(
      "UNSELECTED_DEPENDENCIES",
      "The selection would affect an unselected related record. Review the relationships before continuing.",
      409
    );
  }
}

// --------------------------------------------------
// AFFECTED RECORD COUNT VALIDATION
// --------------------------------------------------

function assertAffectedCount(
  actual: number,
  expected: number,
  recordType: string
): void {
  if (actual !== expected) {
    throw new PrivacyPreviewError(
      "RECORD_COUNT_MISMATCH",
      `The ${recordType} records changed unexpectedly. No changes were committed.`,
      409
    );
  }
}

// --------------------------------------------------
// TRANSACTIONAL CACHE INVALIDATION
// --------------------------------------------------

async function invalidateSelectedReportCache(
  tx: postgres.TransactionSql,
  reportIds: string[]
): Promise<number> {
  if (reportIds.length === 0) {
    return 0;
  }

  // Identify cache entries before deleting
  // reports and their associated cache links.

  const rows = await tx<CacheKeyRow[]>`
    SELECT DISTINCT cache_key

    FROM public.scoring_cache_reports

    WHERE report_id = ANY(
      ${reportIds}::uuid[]
    )

    ORDER BY cache_key
  `;

  if (rows.length === 0) {
    return 0;
  }

  const cacheKeys = rows.map(
    (row) => row.cache_key
  );

  // Invalidate both exclusive and shared
  // cache entries associated with selected
  // reports.
  //
  // Other customers' saved reports remain
  // intact. Only cache entries and their
  // associations are removed.

  const result = await tx`
    DELETE FROM public.scoring_cache

    WHERE cache_key = ANY(
      ${cacheKeys}::text[]
    )
  `;

  assertAffectedCount(
    result.count,
    cacheKeys.length,
    "scoring cache"
  );

  return result.count;
}

// --------------------------------------------------
// ORDER ANONYMIZATION
// --------------------------------------------------

async function anonymizeSelectedOrders(
  tx: postgres.TransactionSql,
  orderIds: string[]
): Promise<number> {
  let affected = 0;

  for (const orderId of orderIds) {
    const replacementToken =
      randomToken();

    const replacementEmail =
      `deleted-${orderId}@deleted.invalid`;

    const result = await tx`
      UPDATE public.orders

      SET
        name = 'Deleted',

        email = ${replacementEmail},

        token = ${replacementToken},

        phone_number = NULL,

        phone_verified_at = NULL,

        whatsapp_contacted_at = NULL,

        whatsapp_delivered_at = NULL,

        lead_id = NULL,

        report_id = NULL,

        report_request_id = NULL,

        details = NULL,

        resume_name = NULL,

        resume_type = NULL,

        resume_data = NULL,

        delivery_name = NULL,

        delivery_type = NULL,

        delivery_data = NULL,

        delivery_token = NULL

      WHERE id = ${orderId}::uuid

      AND lower(coalesce(email, ''))
        NOT LIKE '%@deleted.invalid'
    `;

    assertAffectedCount(
      result.count,
      1,
      "order"
    );

    affected += result.count;
  }

  assertAffectedCount(
    affected,
    orderIds.length,
    "order"
  );

  return affected;
}

// --------------------------------------------------
// DELETE SELECTED SERVICE REQUESTS
// --------------------------------------------------

async function deleteSelectedServiceRequests(
  tx: postgres.TransactionSql,
  ids: string[]
): Promise<number> {
  if (ids.length === 0) {
    return 0;
  }

  const result = await tx`
    DELETE FROM public.service_requests

    WHERE id = ANY(
      ${ids}::uuid[]
    )
  `;

  assertAffectedCount(
    result.count,
    ids.length,
    "service request"
  );

  return result.count;
}

// --------------------------------------------------
// DELETE SELECTED REPORT REQUESTS
// --------------------------------------------------

async function deleteSelectedReportRequests(
  tx: postgres.TransactionSql,
  ids: string[]
): Promise<number> {
  if (ids.length === 0) {
    return 0;
  }

  const result = await tx`
    DELETE FROM public.report_requests

    WHERE id = ANY(
      ${ids}::uuid[]
    )
  `;

  assertAffectedCount(
    result.count,
    ids.length,
    "report request"
  );

  return result.count;
}

// --------------------------------------------------
// DELETE SELECTED REPORTS
// --------------------------------------------------

async function deleteSelectedReports(
  tx: postgres.TransactionSql,
  ids: string[]
): Promise<number> {
  if (ids.length === 0) {
    return 0;
  }

  const result = await tx`
    DELETE FROM public.reports

    WHERE id = ANY(
      ${ids}::uuid[]
    )
  `;

  assertAffectedCount(
    result.count,
    ids.length,
    "report"
  );

  return result.count;
}

// --------------------------------------------------
// DELETE SELECTED LEADS
// --------------------------------------------------

async function deleteSelectedLeads(
  tx: postgres.TransactionSql,
  ids: string[]
): Promise<number> {
  if (ids.length === 0) {
    return 0;
  }

  const result = await tx`
    DELETE FROM public.leads

    WHERE id = ANY(
      ${ids}::uuid[]
    )
  `;

  assertAffectedCount(
    result.count,
    ids.length,
    "lead"
  );

  return result.count;
}

// --------------------------------------------------
// PUBLIC PRIVACY DELETION SERVICE
// --------------------------------------------------

// This function no longer accepts an email
// address or phone number by itself.
//
// A signed review token, explicit record
// selection and confirmation are mandatory.
//
// Authentication and request-origin checks
// must be enforced by the calling API.

export async function deleteCustomerData(
  input: unknown
): Promise<PrivacyDeletionResult> {
  const request =
    normalizeDeletionRequest(input);

  const sql = db();

  return await sql.begin(
    "isolation level read committed",

    async (tx) => {
      // --------------------------------------------
      // STEP 1: PROTECT DATABASE RELATIONSHIPS
      // --------------------------------------------

      await lockPrivacyTables(tx);

      // --------------------------------------------
      // STEP 2: REBUILD CURRENT SNAPSHOT
      // --------------------------------------------

      const snapshot =
        await collectPrivacySnapshot(
          tx,
          request.identifier
        );

      // --------------------------------------------
      // STEP 3: VERIFY REVIEW TOKEN
      // --------------------------------------------

      const validReview =
        verifyPrivacyReviewToken(
          request.reviewToken,
          snapshot.identifier,
          snapshot.snapshotHash
        );

      if (!validReview) {
        throw new PrivacyPreviewError(
          "STALE_OR_INVALID_PREVIEW",
          "The privacy preview has expired or changed. Generate a fresh preview before continuing.",
          409
        );
      }

      // --------------------------------------------
      // STEP 4: VALIDATE EXPLICIT SELECTION
      // --------------------------------------------

      const selection =
        validatePrivacySelection(
          request.selection,
          snapshot.records
        );

      // --------------------------------------------
      // STEP 5: VALIDATE DATABASE DEPENDENCIES
      // --------------------------------------------

      await validateDependencies(
        tx,
        selection
      );

      // --------------------------------------------
      // STEP 6: INVALIDATE SCORING CACHE
      // --------------------------------------------

      const cacheEntries =
        await invalidateSelectedReportCache(
          tx,
          selection.reports
        );

      // --------------------------------------------
      // STEP 7: ANONYMIZE ORDERS
      // --------------------------------------------

      const orders =
        await anonymizeSelectedOrders(
          tx,
          selection.orders
        );

      // --------------------------------------------
      // STEP 8: DELETE SERVICE REQUESTS
      // --------------------------------------------

      let manualPaidCustomers = 0;

      if (selection.manualPaidCustomers.length > 0) {
        const updated = await tx<{ id: string }[]>`
          UPDATE public.manual_paid_customers
          SET
            name = 'Deleted customer',
            email = id::text || '@deleted.invalid',
            phone_number = NULL,
            anonymized_at = now(),
            updated_at = now()

          WHERE id = ANY(
            ${selection.manualPaidCustomers}::uuid[]
          )
          AND anonymized_at IS NULL

          RETURNING id
        `;

        if (
          updated.length !==
          selection.manualPaidCustomers.length
        ) {
          throw new PrivacyPreviewError(
            "RECORD_COUNT_MISMATCH",
            "Manual customer records changed. Review again.",
            409
          );
        }

        manualPaidCustomers = updated.length;
      }

      const serviceRequests =
        await deleteSelectedServiceRequests(
          tx,
          selection.serviceRequests
        );

      // --------------------------------------------
      // STEP 9: DELETE REPORT REQUESTS
      // --------------------------------------------

      const reportRequests =
        await deleteSelectedReportRequests(
          tx,
          selection.reportRequests
        );

      // --------------------------------------------
      // STEP 10: DELETE REPORTS
      // --------------------------------------------

      const reports =
        await deleteSelectedReports(
          tx,
          selection.reports
        );

      // --------------------------------------------
      // STEP 11: DELETE LEADS
      // --------------------------------------------

      const leads =
        await deleteSelectedLeads(
          tx,
          selection.leads
        );

      // --------------------------------------------
      // STEP 12: RETURN TRANSACTION RESULT
      // --------------------------------------------

      return {
        leads,
        orders,
        reports,
        reportRequests,
        serviceRequests,
        manualPaidCustomers,
        cacheEntries,
      };
    }
  );
}