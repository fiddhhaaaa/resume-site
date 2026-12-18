import type postgres from "postgres";

import {
  parsePhoneNumberFromString,
} from "libphonenumber-js/max";

import { db } from "@/lib/db";

import {
  createPrivacyReviewToken,
  hashPrivacySnapshot,
} from "./privacy-review-token";

import type {
  PrivacyIdentifier,
  PrivacyPreview,
  PrivacyPreviewRecord,
  PrivacyRecordType,
  PrivacyRecordReference,
  PrivacyPreviewCounts,
} from "./privacy-types";

// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const MAX_PREVIEW_RECORDS = 200;

const EMAIL_RE =
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const UUID_RE =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

// --------------------------------------------------
// PRIVACY PREVIEW ERRORS
// --------------------------------------------------

export class PrivacyPreviewError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number = 400
  ) {
    super(message);
    this.name = "PrivacyPreviewError";
  }
}

// --------------------------------------------------
// DATABASE TYPES
// --------------------------------------------------

type PreviewRow = {
  id: string;
  record_type: PrivacyRecordType;
  reference: string;

  name: string | null;
  email: string | null;
  phone_number: string | null;

  status: string | null;
  created_at: string;

  lead_id: string | null;
  report_id: string | null;
  report_request_id: string | null;
  order_id: string | null;

  direct_match: boolean;
  row_version: string;
};

type CacheAssociationRow = {
  cache_key: string;
  report_id: string;
  row_version: string;
};

export type PrivacySnapshot = {
  identifier: PrivacyIdentifier;
  records: PrivacyPreviewRecord[];
  counts: PrivacyPreviewCounts;
  snapshotHash: string;
  warnings: string[];
};

// --------------------------------------------------
// IDENTIFIER NORMALIZATION
// --------------------------------------------------

export function normalizePreviewIdentifier(
  input: unknown
): PrivacyIdentifier {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    throw new PrivacyPreviewError(
      "INVALID_IDENTIFIER",
      "Provide a valid customer identifier."
    );
  }

  const candidate = input as {
    type?: unknown;
    value?: unknown;
  };

  if (typeof candidate.value !== "string") {
    throw new PrivacyPreviewError(
      "INVALID_IDENTIFIER",
      "Provide a valid email or phone number."
    );
  }

  const value = candidate.value.trim();

  if (candidate.type === "email") {
    const email = value.toLowerCase();

    if (
      email.length > 254 ||
      !EMAIL_RE.test(email) ||
      email.endsWith("@deleted.invalid")
    ) {
      throw new PrivacyPreviewError(
        "INVALID_EMAIL",
        "Enter a valid customer email address."
      );
    }

    return {
      type: "email",
      value: email,
    };
  }

  if (candidate.type === "phone") {
    if (
      value.length > 40 ||
      !/^\+[0-9 ()-]+$/.test(value)
    ) {
      throw new PrivacyPreviewError(
        "INVALID_PHONE",
        "Enter an international phone number."
      );
    }

    const parsed =
      parsePhoneNumberFromString(value, {
        extract: false,
      });

    if (
      !parsed ||
      !parsed.isValid() ||
      parsed.ext
    ) {
      throw new PrivacyPreviewError(
        "INVALID_PHONE",
        "Enter a valid international phone number."
      );
    }

    return {
      type: "phone",
      value: parsed.number,
    };
  }

  throw new PrivacyPreviewError(
    "INVALID_IDENTIFIER_TYPE",
    "Choose email or phone."
  );
}

// --------------------------------------------------
// RECORD HELPERS
// --------------------------------------------------

function recordKey(
  type: PrivacyRecordType,
  id: string
): string {
  return `${type}:${id}`;
}

function compareStrings(
  first: string,
  second: string
): number {
  return first < second
    ? -1
    : first > second
      ? 1
      : 0;
}

function getReferences(
  row: PreviewRow
): PrivacyRecordReference[] {
  const references: PrivacyRecordReference[] = [];

  if (row.lead_id) {
    references.push({
      type: "lead",
      id: row.lead_id,
    });
  }

  if (row.report_id) {
    references.push({
      type: "report",
      id: row.report_id,
    });
  }

  if (row.report_request_id) {
    references.push({
      type: "report_request",
      id: row.report_request_id,
    });
  }

  if (row.order_id) {
    references.push({
      type: "order",
      id: row.order_id,
    });
  }

  return references;
}

// --------------------------------------------------
// RECORD WARNINGS
// --------------------------------------------------

function getRecordWarnings(
  row: PreviewRow,
  identifier: PrivacyIdentifier
): string[] {
  const warnings: string[] = [];

  if (!row.direct_match) {
    warnings.push(
      "Linked record. Independently verify customer ownership."
    );
  }

  if (
    identifier.type === "email" &&
    row.email &&
    row.email.toLowerCase() !== identifier.value
  ) {
    warnings.push(
      "This record contains a different email address."
    );
  }

  if (
    identifier.type === "phone" &&
    row.phone_number &&
    row.phone_number !== identifier.value
  ) {
    warnings.push(
      "This record contains a different phone number."
    );
  }

  if (
    row.record_type === "order" ||
    row.record_type === "manual_paid_customer"
  ) {
    warnings.push(
      "Financial transaction information will be retained."
    );

    if (row.status === "pending") {
      warnings.push(
        "Review any unresolved payment before anonymization."
      );
    }

    if (
      row.status === "paid" ||
      row.status === "submitted" ||
      row.status === "in_progress"
    ) {
      warnings.push(
        "Review outstanding customer service obligations."
      );
    }
  }

  if (
    row.record_type === "service_request" &&
    row.status !== "cancelled" &&
    row.status !== "converted"
  ) {
    warnings.push(
      "Review this service request before deletion."
    );
  }

  return warnings;
}

// --------------------------------------------------
// COLLECT PRIVACY SNAPSHOT
// --------------------------------------------------

// This function performs read-only queries.
//
// The caller must provide a transaction.
//
// Preview requests use a consistent read-only
// transaction. Future deletion requests must
// rebuild this snapshot inside a protected
// deletion transaction.

export async function collectPrivacySnapshot(
  tx: postgres.TransactionSql,
  input: PrivacyIdentifier
): Promise<PrivacySnapshot> {
  const identifier =
    normalizePreviewIdentifier(input);

  const rows = await tx<PreviewRow[]>`
    WITH RECURSIVE

    records AS MATERIALIZED (
      SELECT
        l.id,
        'lead'::text AS record_type,
        l.id::text AS reference,

        l.name,
        l.email,
        l.phone_number,

        l.lead_status AS status,
        l.created_at::text AS created_at,

        NULL::uuid AS lead_id,
        NULL::uuid AS report_id,
        NULL::uuid AS report_request_id,
        NULL::uuid AS order_id,

        l.xmin::text AS row_version

      FROM public.leads l

      UNION ALL

      SELECT
        o.id,
        'order'::text,
        o.public_reference,

        o.name,
        o.email,
        o.phone_number,

        o.status,
        o.created_at::text,

        o.lead_id,
        o.report_id,
        o.report_request_id,
        NULL::uuid,

        o.xmin::text

      FROM public.orders o

      WHERE lower(coalesce(o.email, ''))
        NOT LIKE '%@deleted.invalid'

      UNION ALL

      SELECT
        r.id,
        'report'::text,
        r.public_reference,

        NULL::text,
        NULL::text,
        NULL::text,

        NULL::text,
        r.created_at::text,

        r.lead_id,
        NULL::uuid,
        NULL::uuid,
        NULL::uuid,

        r.xmin::text

      FROM public.reports r

      UNION ALL

      SELECT
        rr.id,
        'report_request'::text,
        r.public_reference,

        NULL::text,
        NULL::text,
        NULL::text,

        rr.status,
        rr.created_at::text,

        rr.lead_id,
        rr.report_id,
        NULL::uuid,
        NULL::uuid,

        rr.xmin::text

      FROM public.report_requests rr

      JOIN public.reports r
        ON r.id = rr.report_id

      UNION ALL

      SELECT
        sr.id,
        'service_request'::text,
        sr.public_reference,

        sr.name,
        sr.email,
        sr.phone_number,

        sr.status,
        sr.created_at::text,

        sr.lead_id,
        sr.report_id,
        sr.report_request_id,
        sr.order_id,

        sr.xmin::text

      FROM public.service_requests sr

      UNION ALL

      SELECT
        m.id,
        'manual_paid_customer'::text,
        m.id::text,

        m.name,
        m.email,
        m.phone_number,

        CASE
          WHEN m.delivered_at IS NOT NULL
            THEN 'delivered'
          ELSE 'paid'
        END,

        m.created_at::text,

        NULL::uuid,
        NULL::uuid,
        NULL::uuid,
        NULL::uuid,

        m.xmin::text

      FROM public.manual_paid_customers m

      WHERE m.anonymized_at IS NULL
    ),

    direct_matches AS (
      SELECT
        record_type,
        id

      FROM records

      WHERE (
        ${identifier.type} = 'email'
        AND lower(email) = ${identifier.value}
      )
      OR (
        ${identifier.type} = 'phone'
        AND phone_number = ${identifier.value}
      )
    ),

    forward_edges AS (
      SELECT
        r.record_type AS from_type,
        r.id AS from_id,
        edge.to_type,
        edge.to_id

      FROM records r

      CROSS JOIN LATERAL (
        VALUES
          ('lead'::text, r.lead_id),
          ('report'::text, r.report_id),
          (
            'report_request'::text,
            r.report_request_id
          ),
          ('order'::text, r.order_id)
      ) AS edge(to_type, to_id)

      WHERE edge.to_id IS NOT NULL
    ),

    edges AS (
      SELECT
        from_type,
        from_id,
        to_type,
        to_id

      FROM forward_edges

      UNION

      SELECT
        to_type,
        to_id,
        from_type,
        from_id

      FROM forward_edges
    ),

    matched(record_type, id) AS (
      SELECT
        record_type,
        id

      FROM direct_matches

      UNION

      SELECT
        e.to_type,
        e.to_id

      FROM matched m

      JOIN edges e
        ON e.from_type = m.record_type
        AND e.from_id = m.id
    )

    SELECT
      r.*,

      EXISTS (
        SELECT 1

        FROM direct_matches d

        WHERE d.record_type = r.record_type
          AND d.id = r.id
      ) AS direct_match

    FROM matched m

    JOIN records r
      ON r.record_type = m.record_type
      AND r.id = m.id

    ORDER BY
      r.record_type,
      r.id

    LIMIT ${MAX_PREVIEW_RECORDS + 1}
  `;

  if (rows.length > MAX_PREVIEW_RECORDS) {
    throw new PrivacyPreviewError(
      "PREVIEW_TOO_LARGE",
      "Too many related records. Manual investigation is required.",
      409
    );
  }

  for (const row of rows) {
    if (!UUID_RE.test(row.id)) {
      throw new PrivacyPreviewError(
        "INVALID_RECORD",
        "An invalid record was found.",
        409
      );
    }
  }

  // ------------------------------------------------
  // CACHE ASSOCIATIONS
  // ------------------------------------------------

  const reportIds = rows
    .filter(
      (row) => row.record_type === "report"
    )
    .map((row) => row.id);

  let cacheAssociations: CacheAssociationRow[] = [];

  if (reportIds.length > 0) {
    cacheAssociations =
      await tx<CacheAssociationRow[]>`
        SELECT
          scr.cache_key,
          scr.report_id,
          sc.xmin::text AS row_version

        FROM public.scoring_cache_reports scr

        JOIN public.scoring_cache sc
          ON sc.cache_key = scr.cache_key

        WHERE scr.cache_key IN (
          SELECT DISTINCT target.cache_key

          FROM public.scoring_cache_reports target

          WHERE target.report_id = ANY(
            ${reportIds}::uuid[]
          )
        )

        ORDER BY
          scr.cache_key,
          scr.report_id
      `;
  }

  const reportIdSet = new Set(reportIds);

  const cacheKeys = new Set(
    cacheAssociations.map(
      (association) => association.cache_key
    )
  );

  const sharedCacheKeys = new Set(
    cacheAssociations
      .filter(
        (association) =>
          !reportIdSet.has(
            association.report_id
          )
      )
      .map(
        (association) =>
          association.cache_key
      )
  );

  // ------------------------------------------------
  // BUILD REVIEWABLE RECORDS
  // ------------------------------------------------

  const relationshipMap = new Map<
    string,
    Map<string, PrivacyRecordReference>
  >();

  const availableRecords = new Set(
    rows.map((row) =>
      recordKey(row.record_type, row.id)
    )
  );

  function addRelationship(
    from: PrivacyRecordReference,
    to: PrivacyRecordReference
  ): void {
    const fromKey =
      recordKey(from.type, from.id);

    const toKey =
      recordKey(to.type, to.id);

    if (
      !availableRecords.has(fromKey) ||
      !availableRecords.has(toKey)
    ) {
      return;
    }

    let relationships =
      relationshipMap.get(fromKey);

    if (!relationships) {
      relationships = new Map();

      relationshipMap.set(
        fromKey,
        relationships
      );
    }

    relationships.set(toKey, to);
  }

  for (const row of rows) {
    const current: PrivacyRecordReference = {
      type: row.record_type,
      id: row.id,
    };

    for (const reference of getReferences(row)) {
      addRelationship(current, reference);
      addRelationship(reference, current);
    }
  }

  const records: PrivacyPreviewRecord[] =
    rows.map((row) => {
      const key = recordKey(
        row.record_type,
        row.id
      );

      const relatedRecords = Array.from(
        relationshipMap.get(key)?.values() ?? []
      ).sort((first, second) =>
        compareStrings(
          recordKey(first.type, first.id),
          recordKey(second.type, second.id)
        )
      );

      return {
        id: row.id,
        type: row.record_type,
        reference: row.reference,

        name: row.name,
        email: row.email,
        phoneNumber: row.phone_number,

        status: row.status,
        createdAt: row.created_at,

        matchType: row.direct_match
          ? "direct"
          : "linked",

        action:
          (row.record_type === "order" ||
           row.record_type === "manual_paid_customer")
            ? "anonymize"
            : "delete",

        relatedRecords,

        warnings: getRecordWarnings(
          row,
          identifier
        ),
      };
    });

  // ------------------------------------------------
  // SUMMARY COUNTS
  // ------------------------------------------------

  const counts: PrivacyPreviewCounts = {
    leads: 0,
    orders: 0,
    reports: 0,
    reportRequests: 0,
    serviceRequests: 0,
    manualPaidCustomers: 0,

    cacheEntries: cacheKeys.size,
    sharedCacheEntries: sharedCacheKeys.size,
  };

  for (const record of records) {
    switch (record.type) {
      case "lead":
        counts.leads++;
        break;

      case "order":
        counts.orders++;
        break;

      case "report":
        counts.reports++;
        break;

      case "report_request":
        counts.reportRequests++;
        break;

      case "service_request":
        counts.serviceRequests++;
        break;

      case "manual_paid_customer":
        counts.manualPaidCustomers++;
        break;
    }
  }

  // ------------------------------------------------
  // PREVIEW WARNINGS
  // ------------------------------------------------

  const warnings: string[] = [];

  if (records.length === 0) {
    warnings.push(
      "No matching customer records were found."
    );
  } else {
    warnings.push(
      "A matching email or phone number does not establish customer ownership."
    );

    warnings.push(
      "Independently verify authorization for every selected record."
    );

    warnings.push(
      "Linked records may belong to different customers."
    );
  }

  if (counts.orders > 0 || counts.manualPaidCustomers > 0) {
    warnings.push(
      "Orders and manual paid customers are anonymized to preserve financial records."
    );
  }

  if (counts.cacheEntries > 0) {
    warnings.push(
      "Cache counts represent all candidate reports, not the final deletion selection."
    );

    warnings.push(
      "Deleting selected reports will invalidate their associated scoring cache entries."
    );
  }

  if (counts.sharedCacheEntries > 0) {
    warnings.push(
      "Some cache entries are shared with reports outside this preview. Those reports will be preserved."
    );
  }

  // ------------------------------------------------
  // DETERMINISTIC SNAPSHOT
  // --------------------------------------------------

  const canonicalSnapshot = JSON.stringify({
    version: 1,

    identifierType: identifier.type,

    records: rows.map((row) => ({
      type: row.record_type,
      id: row.id,
      version: row.row_version,

      leadId: row.lead_id,
      reportId: row.report_id,
      reportRequestId: row.report_request_id,
      orderId: row.order_id,

      directMatch: row.direct_match,
    })),

    cacheAssociations:
      cacheAssociations.map((association) => ({
        key: association.cache_key,
        reportId: association.report_id,
        version: association.row_version,
      })),
  });

  return {
    identifier,
    records,
    counts,

    snapshotHash:
      hashPrivacySnapshot(
        canonicalSnapshot
      ),

    warnings,
  };
}

// --------------------------------------------------
// PUBLIC PREVIEW SERVICE
// --------------------------------------------------

export async function previewCustomerData(
  input: unknown
): Promise<PrivacyPreview> {
  const identifier =
    normalizePreviewIdentifier(input);

  const sql = db();

  return await sql.begin(
    "isolation level repeatable read read only",

    async (tx) => {
      await tx`
        SET LOCAL statement_timeout = '10s'
      `;

      await tx`
        SET LOCAL lock_timeout = '5s'
      `;

      const snapshot =
        await collectPrivacySnapshot(
          tx,
          identifier
        );

      const token =
        createPrivacyReviewToken(
          snapshot.identifier,
          snapshot.snapshotHash
        );

      return {
        records: snapshot.records,
        counts: snapshot.counts,

        reviewToken: token.reviewToken,
        expiresAt: token.expiresAt,

        warnings: snapshot.warnings,
      };
    }
  );
}