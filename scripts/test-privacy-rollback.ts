import assert from "node:assert/strict";

import {
  randomUUID,
  createHash,
} from "node:crypto";

import { db } from "../src/lib/db";

import {
  deleteCustomerData,
} from "../src/lib/privacy-delete";

import {
  previewCustomerData,
  PrivacyPreviewError,
} from "../src/lib/privacy-preview";

import {
  createPrivacyReviewToken,
} from "../src/lib/privacy-review-token";

import type {
  PrivacyIdentifier,
  PrivacySelection,
  PrivacyDeletionRequest,
} from "../src/lib/privacy-types";

// --------------------------------------------------
// DEVELOPMENT DATABASE SAFETY
// --------------------------------------------------

const DEVELOPMENT_HOST =
  "ep-odd-dew-bdalitxu-pooler.c-8.us-east-2.aws.neon.tech";

function verifyDevelopmentDatabase(): void {
  const value = process.env.DATABASE_URL;

  if (!value) {
    throw new Error(
      "DATABASE_URL is missing."
    );
  }

  const url = new URL(value);

  if (
    url.hostname !== DEVELOPMENT_HOST ||
    url.pathname !== "/neondb"
  ) {
    throw new Error(
      "Safety check failed. Only the development database is permitted."
    );
  }

  if (
    process.env.VERCEL_ENV === "production"
  ) {
    throw new Error(
      "Privacy tests cannot run in production."
    );
  }

  if (
    process.env.PRIVACY_DELETION_ENABLED !==
    "false"
  ) {
    throw new Error(
      "Set PRIVACY_DELETION_ENABLED=false before running this test."
    );
  }

  if (
    !/^[a-f0-9]{64}$/i.test(
      process.env.PRIVACY_REVIEW_SECRET ?? ""
    )
  ) {
    throw new Error(
      "A valid privacy review secret is required."
    );
  }
}

// --------------------------------------------------
// SYNTHETIC TEST IDENTIFIERS
// --------------------------------------------------

const runId = randomUUID();

const safeRunId =
  runId.replace(/-/g, "");

const targetEmail =
  `privacy-target-${runId}@example.invalid`;

const unrelatedEmail =
  `privacy-unrelated-${runId}@example.invalid`;

const targetPhone =
  "+12025550123";

const targetLeadId = randomUUID();
const manualCustomerId = randomUUID();
const manualPaymentRef = `pay_${safeRunId}`;
const unrelatedLeadId = randomUUID();

const targetOrderId = randomUUID();
const unrelatedOrderId = randomUUID();
const sharedEmailOrderId = randomUUID();

const targetReportId = randomUUID();
const unrelatedReportId = randomUUID();

const targetReportRequestId =
  randomUUID();

const targetServiceRequestId =
  randomUUID();

const targetOrderToken =
  randomUUID();

const targetDeliveryToken =
  randomUUID();

const exclusiveCacheKey =
  "quality:" +
  createHash("sha256")
    .update(`privacy-test-exclusive-${safeRunId}`)
    .digest("hex");

const sharedCacheKey =
  "relevance:" +
  createHash("sha256")
    .update(`privacy-test-shared-${safeRunId}`)
    .digest("hex");

const functionName =
  `privacy_test_${safeRunId}`;

const triggerName =
  `privacy_trigger_${safeRunId}`;

const emailIdentifier: PrivacyIdentifier = {
  type: "email",
  value: targetEmail,
};

const phoneIdentifier: PrivacyIdentifier = {
  type: "phone",
  value: targetPhone,
};

const completeSelection: PrivacySelection = {
  manualPaidCustomers: [manualCustomerId],
  leads: [targetLeadId],

  orders: [targetOrderId],

  reports: [targetReportId],

  reportRequests: [
    targetReportRequestId,
  ],

  serviceRequests: [
    targetServiceRequestId,
  ],
};

// --------------------------------------------------
// TEST REPORTING
// --------------------------------------------------

let passed = 0;

function pass(message: string): void {
  passed++;

  console.log(
    "PASS - " + message
  );
}

function emptySelection(): PrivacySelection {
  return {
    leads: [],
    orders: [],
    reports: [],
    reportRequests: [],
    serviceRequests: [],
    manualPaidCustomers: [],
  };
}

async function expectPrivacyRejection(
  operation: () => Promise<unknown>,
  expectedCode?: string
): Promise<void> {
  await assert.rejects(
    operation,

    (error: unknown) => {
      if (!(error instanceof PrivacyPreviewError)) {
  console.error(
    "\nUNEXPECTED PRIVACY BACKEND ERROR:"
  );

  console.error(error);

  throw error;
}

      if (expectedCode) {
        assert.equal(
          error.code,
          expectedCode
        );
      }

      return true;
    }
  );
}

// --------------------------------------------------
// MAIN TEST
// --------------------------------------------------

async function main(): Promise<void> {
  verifyDevelopmentDatabase();

  pass(
    "PR01 - Development database safety configuration verified"
  );

  const sql = db();

  let functionCreated = false;
  let triggerCreated = false;
  let fixturesCreated = false;

  console.log(
    "\nPOSTING GLOBAL - PRIVACY SECURITY AND ROLLBACK TEST\n"
  );

  // ------------------------------------------------
  // REMOVE SCOPED FAILURE TRIGGER
  // ------------------------------------------------

  async function removeFailureTrigger() {
    if (triggerCreated) {
      await sql`
        DROP TRIGGER IF EXISTS
        ${sql(triggerName)}
        ON public.leads
      `;

      triggerCreated = false;
    }

    if (functionCreated) {
      await sql`
        DROP FUNCTION IF EXISTS
        public.${sql(functionName)}()
      `;

      functionCreated = false;
    }
  }

  // ------------------------------------------------
  // CAPTURE SYNTHETIC DATABASE STATE
  // ------------------------------------------------

  async function snapshot() {
    const leads = await sql`
      SELECT to_jsonb(l) AS data
      FROM public.leads l

      WHERE id IN (
        ${targetLeadId},
        ${unrelatedLeadId}
      )

      ORDER BY id
    `;

    const orders = await sql`
      SELECT to_jsonb(o) AS data
      FROM public.orders o

      WHERE id IN (
        ${targetOrderId},
        ${unrelatedOrderId},
        ${sharedEmailOrderId}
      )

      ORDER BY id
    `;

    const reports = await sql`
      SELECT to_jsonb(r) AS data
      FROM public.reports r

      WHERE id IN (
        ${targetReportId},
        ${unrelatedReportId}
      )

      ORDER BY id
    `;

    const reportRequests = await sql`
      SELECT to_jsonb(rr) AS data
      FROM public.report_requests rr

      WHERE id =
        ${targetReportRequestId}
    `;

    const serviceRequests = await sql`
      SELECT to_jsonb(sr) AS data
      FROM public.service_requests sr

      WHERE id =
        ${targetServiceRequestId}
    `;

    const manualPaidCustomers = await sql`
      SELECT to_jsonb(m) AS data
      FROM public.manual_paid_customers m
      WHERE id = ${manualCustomerId}
    `;

    const cacheEntries = await sql`
      SELECT to_jsonb(sc) AS data
      FROM public.scoring_cache sc

      WHERE cache_key IN (
        ${exclusiveCacheKey},
        ${sharedCacheKey}
      )

      ORDER BY cache_key
    `;

    const cacheAssociations = await sql`
      SELECT to_jsonb(scr) AS data
      FROM public.scoring_cache_reports scr

      WHERE cache_key IN (
        ${exclusiveCacheKey},
        ${sharedCacheKey}
      )

      ORDER BY cache_key, report_id
    `;

    return {
      leads,
      orders,
      reports,
      reportRequests,
      serviceRequests,
      manualPaidCustomers,
      cacheEntries,
      cacheAssociations,
    };
  }

  // ------------------------------------------------
  // BUILD VALID REVIEWED DELETION REQUEST
  // ------------------------------------------------

  async function createRequest(
    selection: PrivacySelection =
      completeSelection
  ): Promise<PrivacyDeletionRequest> {
    const preview =
      await previewCustomerData(
        emailIdentifier
      );

    const allowedKeys = new Set([
      `lead:${targetLeadId}`,
      `order:${targetOrderId}`,
      `order:${sharedEmailOrderId}`,
      `report:${targetReportId}`,
      `report_request:${targetReportRequestId}`,
      `service_request:${targetServiceRequestId}`,
      `manual_paid_customer:${manualCustomerId}`,
    ]);

    // Abort if the preview contains
    // any unexpected customer records.

    for (const record of preview.records) {
      assert.ok(
        allowedKeys.has(
          `${record.type}:${record.id}`
        ),

        "Unexpected record in synthetic customer preview."
      );
    }

    return {
      identifier: emailIdentifier,

      selection,

      reviewToken:
        preview.reviewToken,

      confirmed: true,
    };
  }

  // ------------------------------------------------
  // TEST EXECUTION
  // ------------------------------------------------

  try {
    // ----------------------------------------------
    // VERIFY IDENTIFIERS ARE UNUSED
    // ----------------------------------------------

    const emailPreview =
      await previewCustomerData(
        emailIdentifier
      );

    const phonePreview =
      await previewCustomerData(
        phoneIdentifier
      );

    assert.equal(
      emailPreview.records.length,
      0,

      "Synthetic email is already associated with records."
    );

    assert.equal(
      phonePreview.records.length,
      0,

      "Synthetic phone is already associated with records. Test aborted."
    );

    // ----------------------------------------------
    // CREATE SYNTHETIC FIXTURES
    // ----------------------------------------------

    await sql.begin(async (tx) => {
      await tx`
        INSERT INTO public.leads (
          id,
          name,
          email,
          phone_number,
          country,
          level,
          consent_marketing
        )

        VALUES (
          ${targetLeadId},
          'Synthetic Privacy Target',
          ${targetEmail},
          ${targetPhone},
          'IN',
          'experienced',
          false
        ),
        (
          ${unrelatedLeadId},
          'Synthetic Unrelated Customer',
          ${unrelatedEmail},
          NULL,
          'IN',
          'experienced',
          false
        )
      `;

      await tx`
        INSERT INTO public.reports (
          id,
          claim_id,
          token,
          lead_id,
          result,
          meta,
          expires_at
        )

        VALUES (
          ${targetReportId},
          ${randomUUID()},
          ${randomUUID()},
          ${targetLeadId},
          ${tx.json({ synthetic: true })},
          ${tx.json({ synthetic: true })},
          now() + interval '1 day'
        ),
        (
          ${unrelatedReportId},
          ${randomUUID()},
          ${randomUUID()},
          ${unrelatedLeadId},
          ${tx.json({ synthetic: true })},
          ${tx.json({ synthetic: true })},
          now() + interval '1 day'
        )
      `;

      await tx`
        INSERT INTO public.report_requests (
          id,
          report_id,
          lead_id,
          billing_country,
          status
        )

        VALUES (
          ${targetReportRequestId},
          ${targetReportId},
          ${targetLeadId},
          'IN',
          'report_sent'
        )
      `;

      await tx`
        INSERT INTO public.orders (
          id,
          token,
          name,
          email,
          phone_number,
          lead_id,
          report_id,
          report_request_id,
          country,
          currency,
          amount,
          provider,
          payment_mode,
          provider_order_id,
          provider_ref,
          status,
          paid_at,
          submitted_at,
          delivered_at,
          terms_accepted_at,
          phone_verified_at,
          whatsapp_contacted_at,
          whatsapp_delivered_at,
          details,
          resume_name,
          resume_type,
          resume_data,
          delivery_name,
          delivery_type,
          delivery_data,
          delivery_token
        )

        VALUES (
          ${targetOrderId},
          ${targetOrderToken},
          'Synthetic Privacy Target',
          ${targetEmail},
          ${targetPhone},
          ${targetLeadId},
          ${targetReportId},
          ${targetReportRequestId},
          'IN',
          'INR',
          60000,
          'razorpay',
          'test',
          ${`order_test_${safeRunId}`},
          ${`pay_test_${safeRunId}`},
          'delivered',
          now(),
          now(),
          now(),
          now(),
          now(),
          now(),
          now(),
          ${tx.json({
            synthetic: true,
            jobTitle: "Synthetic test",
          })},
          'synthetic-resume.pdf',
          'application/pdf',
          ${Buffer.from("%PDF-synthetic resume")},
          'synthetic-delivery.pdf',
          'application/pdf',
          ${Buffer.from("%PDF-synthetic delivery")},
          ${targetDeliveryToken}
        )
      `;

      // Independent order belonging to
      // a different synthetic customer.

      await tx`
        INSERT INTO public.orders (
          id,
          token,
          name,
          email,
          lead_id,
          country,
          currency,
          amount,
          provider,
          payment_mode,
          status
        )

        VALUES (
          ${unrelatedOrderId},
          ${randomUUID()},
          'Synthetic Unrelated Customer',
          ${unrelatedEmail},
          ${unrelatedLeadId},
          'IN',
          'INR',
          60000,
          'razorpay',
          'test',
          'pending'
        )
      `;

      // Same email, different independent
      // record. It must remain untouched
      // unless explicitly selected.

      await tx`
        INSERT INTO public.orders (
          id,
          token,
          name,
          email,
          country,
          currency,
          amount,
          provider,
          payment_mode,
          status
        )

        VALUES (
          ${sharedEmailOrderId},
          ${randomUUID()},
          'Synthetic Shared Email Customer',
          ${targetEmail},
          'IN',
          'INR',
          60000,
          'razorpay',
          'test',
          'pending'
        )
      `;

      await tx`
        INSERT INTO public.service_requests (
          id,
          lead_id,
          report_id,
          report_request_id,
          name,
          email,
          phone_number,
          country,
          currency,
          amount,
          payment_option,
          status,
          source
        )

        VALUES (
          ${targetServiceRequestId},
          ${targetLeadId},
          ${targetReportId},
          ${targetReportRequestId},
          'Synthetic Privacy Target',
          ${targetEmail},
          ${targetPhone},
          'IN',
          'INR',
          70000,
          'pay_after',
          'requested',
          'free_ats'
        )
      `;

      await tx`
        INSERT INTO public.manual_paid_customers (
          id,
          name,
          email,
          phone_number,
          country,
          currency,
          amount,
          provider,
          provider_ref,
          paid_at
        )
        VALUES (
          ${manualCustomerId},
          'Synthetic Manual Privacy Customer',
          ${targetEmail},
          ${targetPhone},
          'IN',
          'INR',
          70000,
          'razorpay',
          ${manualPaymentRef},
          now()
        )
      `;

      // Synthetic cache fixtures.
      // The privacy operation only needs
      // their keys and report associations.

      await tx`
        INSERT INTO public.scoring_cache (
          cache_key,
          cache_kind,
          payload,
          expires_at
        )

        VALUES (
          ${exclusiveCacheKey},
          'quality',
          ${tx.json({ synthetic: true })},
          now() + interval '1 day'
        ),
        (
          ${sharedCacheKey},
          'relevance',
          ${tx.json({ synthetic: true })},
          now() + interval '1 day'
        )
      `;

      await tx`
        INSERT INTO public.scoring_cache_reports (
          report_id,
          cache_key
        )

        VALUES (
          ${targetReportId},
          ${exclusiveCacheKey}
        ),
        (
          ${targetReportId},
          ${sharedCacheKey}
        ),
        (
          ${unrelatedReportId},
          ${sharedCacheKey}
        )
      `;
    });

    fixturesCreated = true;

    const before = await snapshot();

    assert.equal(before.leads.length, 2);
    assert.equal(before.orders.length, 3);
    assert.equal(before.reports.length, 2);
    assert.equal(before.reportRequests.length, 1);
    assert.equal(before.serviceRequests.length, 1);
    assert.equal(before.manualPaidCustomers.length, 1);
    assert.equal(before.cacheEntries.length, 2);
    assert.equal(before.cacheAssociations.length, 3);

    pass(
      "PR02 - Synthetic customer records and cache fixtures created"
    );

    // ----------------------------------------------
    // EMAIL PREVIEW
    // ----------------------------------------------

    const preview =
      await previewCustomerData(
        emailIdentifier
      );

    assert.equal(
      preview.records.length,
      7
    );

    assert.equal(preview.counts.leads, 1);
    assert.equal(preview.counts.orders, 2);
    assert.equal(preview.counts.reports, 1);
    assert.equal(preview.counts.reportRequests, 1);
    assert.equal(preview.counts.serviceRequests, 1);
    assert.equal(preview.counts.manualPaidCustomers, 1);

    assert.ok(
      preview.records.some(
        (record) =>
          record.id === manualCustomerId &&
          record.type === "manual_paid_customer" &&
          record.matchType === "direct" &&
          record.action === "anonymize"
      )
    );
    assert.equal(preview.counts.cacheEntries, 2);
    assert.equal(preview.counts.sharedCacheEntries, 1);

    assert.ok(
      preview.records.some(
        (record) =>
          record.id === targetLeadId &&
          record.matchType === "direct"
      )
    );

    assert.ok(
      preview.records.some(
        (record) =>
          record.id === targetReportId &&
          record.matchType === "linked"
      )
    );

    assert.ok(
      !preview.records.some(
        (record) =>
          record.id === unrelatedLeadId ||
          record.id === unrelatedOrderId ||
          record.id === unrelatedReportId
      )
    );

    pass(
      "PR03 - Email preview returns correct direct and linked records"
    );

    // ----------------------------------------------
    // PHONE PREVIEW
    // ----------------------------------------------

    const phoneReview =
      await previewCustomerData(
        phoneIdentifier
      );

    assert.equal(
      phoneReview.records.length,
      6
    );

    assert.ok(
      phoneReview.records.some(
        (record) =>
          record.id === targetLeadId &&
          record.matchType === "direct"
      )
    );

    assert.ok(
      !phoneReview.records.some(
        (record) =>
          record.id === sharedEmailOrderId
      )
    );

    pass(
      "PR04 - Phone preview identifies the correct records"
    );

    // ----------------------------------------------
    // PREVIEW MUST NOT MODIFY CUSTOMER DATA
    // ----------------------------------------------

    assert.deepEqual(
      await snapshot(),
      before
    );

    pass(
      "PR05 - Preview leaves customer records unchanged"
    );

    const request =
      await createRequest();

    // ----------------------------------------------
    // IDENTIFIER-ONLY DELETION
    // ----------------------------------------------

    await expectPrivacyRejection(
      () => deleteCustomerData(targetEmail)
    );

    pass(
      "PR06 - Identifier-only deletion rejected"
    );

    // ----------------------------------------------
    // MISSING CONFIRMATION
    // ----------------------------------------------

    await expectPrivacyRejection(
      () =>
        deleteCustomerData({
          ...request,
          confirmed: false,
        })
    );

    pass(
      "PR07 - Missing confirmation rejected"
    );

    // ----------------------------------------------
    // INVALID REVIEW TOKEN
    // ----------------------------------------------

    await expectPrivacyRejection(
      () =>
        deleteCustomerData({
          ...request,
          reviewToken: "invalid-review-token",
        }),

      "STALE_OR_INVALID_PREVIEW"
    );

    pass(
      "PR08 - Invalid review token rejected"
    );

    // ----------------------------------------------
    // EXPIRED REVIEW TOKEN
    // ----------------------------------------------

    const originalNow = Date.now;

    let expiredToken: string;

    // Reuse the actual snapshot hash from
    // the signed review token.
    //
    // This is test-only token generation.
    // No production verification is bypassed.

    const encodedPayload =
      request.reviewToken.split(".")[0];

    const tokenPayload = JSON.parse(
      Buffer.from(
        encodedPayload,
        "base64url"
      ).toString("utf8")
    ) as {
      snapshotHash: string;
    };

    assert.match(
      tokenPayload.snapshotHash,
      /^[a-f0-9]{64}$/
    );

    try {
      Date.now = () =>
        originalNow() -
        11 * 60 * 1000;

      expiredToken =
        createPrivacyReviewToken(
          emailIdentifier,
          tokenPayload.snapshotHash
        ).reviewToken;
    } finally {
      Date.now = originalNow;
    }

    await expectPrivacyRejection(
      () =>
        deleteCustomerData({
          ...request,
          reviewToken: expiredToken,
        }),

      "STALE_OR_INVALID_PREVIEW"
    );

    pass(
      "PR09 - Expired signed review token rejected"
    );

    // ----------------------------------------------
    // EMPTY SELECTION
    // ----------------------------------------------

    await expectPrivacyRejection(
      () =>
        deleteCustomerData({
          ...request,
          selection: emptySelection(),
        })
    );

    pass(
      "PR10 - Empty selection rejected"
    );

    // ----------------------------------------------
    // DUPLICATE RECORD IDS
    // ----------------------------------------------

    await expectPrivacyRejection(
      () =>
        deleteCustomerData({
          ...request,

          selection: {
            ...completeSelection,

            leads: [
              targetLeadId,
              targetLeadId,
            ],
          },
        })
    );

    pass(
      "PR11 - Duplicate record IDs rejected"
    );

    // ----------------------------------------------
    // RECORD OUTSIDE PREVIEW
    // ----------------------------------------------

    await expectPrivacyRejection(
      () =>
        deleteCustomerData({
          ...request,

          selection: {
            ...completeSelection,

            orders: [
              targetOrderId,
              unrelatedOrderId,
            ],
          },
        })
    );

    pass(
      "PR12 - Record outside preview rejected"
    );

    // ----------------------------------------------
    // UNSELECTED DEPENDENT RECORDS
    // ----------------------------------------------

    await expectPrivacyRejection(
      () =>
        deleteCustomerData({
          ...request,

          selection: {
            ...emptySelection(),

            leads: [
              targetLeadId,
            ],
          },
        }),

      "UNSELECTED_DEPENDENCIES"
    );

    pass(
      "PR13 - Unselected dependent records protected"
    );

    // All rejected operations must leave
    // every synthetic record unchanged.

    assert.deepEqual(
      await snapshot(),
      before
    );

    // ----------------------------------------------
    // STALE DATABASE SNAPSHOT
    // ----------------------------------------------

    await sql`
      UPDATE public.leads

      SET name =
        'Synthetic Privacy Target Updated'

      WHERE id = ${targetLeadId}
    `;

    const changedSnapshot =
      await snapshot();

    await expectPrivacyRejection(
      () =>
        deleteCustomerData(request),

      "STALE_OR_INVALID_PREVIEW"
    );

    assert.deepEqual(
      await snapshot(),
      changedSnapshot
    );

    pass(
      "PR14 - Changed database snapshot rejected"
    );

    // ----------------------------------------------
    // SHARED CONTACT INFORMATION
    // ----------------------------------------------

    const freshPreview =
      await previewCustomerData(
        emailIdentifier
      );

    assert.ok(
      freshPreview.records.some(
        (record) =>
          record.id === sharedEmailOrderId &&
          record.matchType === "direct"
      )
    );

    assert.ok(
      !completeSelection.orders.includes(
        sharedEmailOrderId
      )
    );

    pass(
      "PR15 - Shared-email record identified but excluded from selection"
    );

    // ----------------------------------------------
    // INJECT A LATE TRANSACTION FAILURE
    // ----------------------------------------------

    const beforeFailure =
      await snapshot();

    // The trigger executes immediately
    // before deleting the target lead.
    //
    // By this stage, earlier mutations
    // must already have taken place.
    //
    // All interpolated DDL identifiers
    // and values are locally generated
    // synthetic UUIDs or cache keys.

    await sql.unsafe(`
      CREATE FUNCTION
        public.${functionName}()

      RETURNS trigger

      LANGUAGE plpgsql

      AS $$
      BEGIN

        IF OLD.id =
          '${targetLeadId}'::uuid
        THEN

          IF EXISTS (
            SELECT 1
            FROM public.reports

            WHERE id =
              '${targetReportId}'::uuid
          ) THEN
            RAISE EXCEPTION
              'PRIVACY_TEST_REPORT_NOT_DELETED';
          END IF;

          IF EXISTS (
            SELECT 1
            FROM public.report_requests

            WHERE id =
              '${targetReportRequestId}'::uuid
          ) THEN
            RAISE EXCEPTION
              'PRIVACY_TEST_REPORT_REQUEST_NOT_DELETED';
          END IF;

          IF EXISTS (
            SELECT 1
            FROM public.service_requests

            WHERE id =
              '${targetServiceRequestId}'::uuid
          ) THEN
            RAISE EXCEPTION
              'PRIVACY_TEST_SERVICE_REQUEST_NOT_DELETED';
          END IF;

          IF EXISTS (
            SELECT 1
            FROM public.scoring_cache

            WHERE cache_key IN (
              '${exclusiveCacheKey}',
              '${sharedCacheKey}'
            )
          ) THEN
            RAISE EXCEPTION
              'PRIVACY_TEST_CACHE_NOT_INVALIDATED';
          END IF;

          IF NOT EXISTS (
            SELECT 1
            FROM public.orders

            WHERE id =
              '${targetOrderId}'::uuid

            AND email =
              'deleted-${targetOrderId}@deleted.invalid'

            AND resume_data IS NULL

            AND delivery_data IS NULL

            AND delivery_token IS NULL
          ) THEN
            RAISE EXCEPTION
              'PRIVACY_TEST_ORDER_NOT_ANONYMIZED';
          END IF;

          IF NOT EXISTS (
            SELECT 1
            FROM public.manual_paid_customers
            WHERE id = '${manualCustomerId}'::uuid
              AND anonymized_at IS NOT NULL
              AND phone_number IS NULL
          ) THEN
            RAISE EXCEPTION
              'PRIVACY_TEST_MANUAL_CUSTOMER_NOT_ANONYMIZED';
          END IF;

          RAISE EXCEPTION
            'PRIVACY_TEST_INJECTED_LATE_FAILURE';

        END IF;

        RETURN OLD;

      END;
      $$;
    `);

    functionCreated = true;

    await sql.unsafe(`
      CREATE TRIGGER ${triggerName}

      BEFORE DELETE

      ON public.leads

      FOR EACH ROW

      EXECUTE FUNCTION
        public.${functionName}();
    `);

    triggerCreated = true;

    const rollbackRequest =
      await createRequest();

    await assert.rejects(
      () =>
        deleteCustomerData(
          rollbackRequest
        ),

      /PRIVACY_TEST_INJECTED_LATE_FAILURE/
    );

    pass(
      "PR16 - Late transaction failure injected after earlier mutations"
    );

    // ----------------------------------------------
    // VERIFY COMPLETE TRANSACTION ROLLBACK
    // ----------------------------------------------

    assert.deepEqual(
      await snapshot(),
      beforeFailure
    );

    pass(
      "PR17 - Orders, leads, reports, requests and cache fully restored"
    );

    await removeFailureTrigger();

    // ----------------------------------------------
    // SUCCESSFUL CONFIRMED DELETION
    // ----------------------------------------------

    const successRequest =
      await createRequest();

    const result =
      await deleteCustomerData(
        successRequest
      );

    assert.deepEqual(result, {
      leads: 1,
      orders: 1,
      reports: 1,
      reportRequests: 1,
      serviceRequests: 1,
      manualPaidCustomers: 1,
      cacheEntries: 2,
    });

    const afterSuccess =
      await snapshot();

    assert.equal(afterSuccess.manualPaidCustomers.length, 1);

    const manualBefore =
      beforeFailure.manualPaidCustomers[0].data;

    const manualAfter =
      afterSuccess.manualPaidCustomers[0].data;

    assert.equal(manualAfter.name, "Deleted customer");
    assert.equal(
      manualAfter.email,
      `${manualCustomerId}@deleted.invalid`
    );
    assert.equal(manualAfter.phone_number, null);
    assert.ok(manualAfter.anonymized_at);

    for (const field of [
      "id",
      "country",
      "currency",
      "amount",
      "provider",
      "provider_ref",
      "paid_at",
      "verified_at",
      "created_at"
    ]) {
      assert.deepEqual(
        manualAfter[field],
        manualBefore[field],
        "Manual financial field changed: " + field
      );
    }

    assert.ok(
      !afterSuccess.leads.some(
        (row) =>
          row.data.id === targetLeadId
      )
    );

    assert.ok(
      !afterSuccess.reports.some(
        (row) =>
          row.data.id === targetReportId
      )
    );

    pass(
      "PR18 - Confirmed selected deletion succeeds"
    );

    // ----------------------------------------------
    // VERIFY ORDER PERSONAL INFORMATION
    // ----------------------------------------------

    const originalOrder =
      beforeFailure.orders.find(
        (row) =>
          row.data.id === targetOrderId
      )?.data;

    const order =
      afterSuccess.orders.find(
        (row) =>
          row.data.id === targetOrderId
      )?.data;

    assert.ok(originalOrder);
    assert.ok(order);

    assert.equal(
      order.name,
      "Deleted"
    );

    assert.equal(
      order.email,
      `deleted-${targetOrderId}@deleted.invalid`
    );

    const clearedFields = [
      "phone_number",
      "phone_verified_at",
      "whatsapp_contacted_at",
      "whatsapp_delivered_at",
      "lead_id",
      "report_id",
      "report_request_id",
      "details",
      "resume_name",
      "resume_type",
      "resume_data",
      "delivery_name",
      "delivery_type",
      "delivery_data",
      "delivery_token",
    ];

    for (const field of clearedFields) {
      assert.equal(
        order[field],
        null,

        field + " was not cleared."
      );
    }

    pass(
      "PR19 - Order personal information and files removed"
    );

    // ----------------------------------------------
    // VERIFY FINANCIAL INFORMATION
    // ----------------------------------------------

    const preservedFields = [
      "id",
      "public_reference",
      "country",
      "currency",
      "amount",
      "provider",
      "provider_order_id",
      "provider_ref",
      "status",
      "paid_at",
      "submitted_at",
      "delivered_at",
      "created_at",
      "terms_accepted_at",
      "payment_option",
      "source",
    ];

    for (const field of preservedFields) {
      assert.deepEqual(
        order[field],
        originalOrder[field],

        field + " changed unexpectedly."
      );
    }

    pass(
      "PR20 - Financial transaction information preserved"
    );

    // ----------------------------------------------
    // VERIFY ACCESS TOKEN REVOCATION
    // ----------------------------------------------

    assert.notEqual(
      order.token,
      targetOrderToken
    );

    assert.match(
      order.token,
      /^[A-Za-z0-9_-]{32}$/
    );

    assert.equal(
      order.delivery_token,
      null
    );

    const oldTokens = await sql`
      SELECT id

      FROM public.orders

      WHERE token =
        ${targetOrderToken}

      OR delivery_token =
        ${targetDeliveryToken}
    `;

    assert.equal(
      oldTokens.length,
      0
    );

    pass(
      "PR21 - Previous private order and delivery tokens revoked"
    );

    // ----------------------------------------------
    // VERIFY REPORT REQUEST DELETION
    // ----------------------------------------------

    assert.equal(
      afterSuccess.reportRequests.length,
      0
    );

    pass(
      "PR22 - Selected report request deleted"
    );

    // ----------------------------------------------
    // VERIFY SERVICE REQUEST DELETION
    // ----------------------------------------------

    assert.equal(
      afterSuccess.serviceRequests.length,
      0
    );

    pass(
      "PR23 - Selected service request deleted"
    );

    // ----------------------------------------------
    // VERIFY CACHE INVALIDATION
    // ----------------------------------------------

    assert.equal(
      afterSuccess.cacheEntries.length,
      0
    );

    assert.equal(
      afterSuccess.cacheAssociations.length,
      0
    );

    pass(
      "PR24 - Exclusive and shared scoring cache entries invalidated"
    );

    // ----------------------------------------------
    // VERIFY UNRELATED RECORD PRESERVATION
    // ----------------------------------------------

    assert.deepEqual(
      afterSuccess.leads.find(
        (row) =>
          row.data.id === unrelatedLeadId
      ),

      beforeFailure.leads.find(
        (row) =>
          row.data.id === unrelatedLeadId
      )
    );

    assert.deepEqual(
      afterSuccess.reports.find(
        (row) =>
          row.data.id === unrelatedReportId
      ),

      beforeFailure.reports.find(
        (row) =>
          row.data.id === unrelatedReportId
      )
    );

    for (const id of [
      unrelatedOrderId,
      sharedEmailOrderId,
    ]) {
      assert.deepEqual(
        afterSuccess.orders.find(
          (row) =>
            row.data.id === id
        ),

        beforeFailure.orders.find(
          (row) =>
            row.data.id === id
        )
      );
    }

    const remainingPreview =
      await previewCustomerData(
        emailIdentifier
      );

    assert.equal(
      remainingPreview.records.length,
      1
    );

    assert.equal(
      remainingPreview.records[0].id,
      sharedEmailOrderId
    );

    pass(
      "PR25 - Unrelated reports and unselected shared-email orders preserved"
    );

    // ----------------------------------------------
    // VERIFY REVIEW TOKEN REUSE REJECTION
    // ----------------------------------------------

    await expectPrivacyRejection(
      () =>
        deleteCustomerData(
          successRequest
        ),

      "STALE_OR_INVALID_PREVIEW"
    );

    assert.deepEqual(
      await snapshot(),
      afterSuccess
    );

    pass(
      "PR26 - Reused review token rejected without additional changes"
    );

  } finally {
    // ----------------------------------------------
    // CLEANUP SYNTHETIC TEST DATA
    // ----------------------------------------------

    try {
      await removeFailureTrigger();

      if (fixturesCreated) {
        await sql.begin(async (tx) => {
          await tx`
            DELETE FROM public.manual_paid_customers
            WHERE id = ${manualCustomerId}
              AND provider_ref = ${manualPaymentRef}
          `;
          await tx`
            DELETE FROM
              public.scoring_cache_reports

            WHERE cache_key IN (
              ${exclusiveCacheKey},
              ${sharedCacheKey}
            )
          `;

          await tx`
            DELETE FROM public.scoring_cache

            WHERE cache_key IN (
              ${exclusiveCacheKey},
              ${sharedCacheKey}
            )
          `;

          await tx`
            DELETE FROM public.service_requests

            WHERE id =
              ${targetServiceRequestId}
          `;

          await tx`
            DELETE FROM public.orders

            WHERE id IN (
              ${targetOrderId},
              ${unrelatedOrderId},
              ${sharedEmailOrderId}
            )
          `;

          await tx`
            DELETE FROM public.report_requests

            WHERE id =
              ${targetReportRequestId}
          `;

          await tx`
            DELETE FROM public.reports

            WHERE id IN (
              ${targetReportId},
              ${unrelatedReportId}
            )
          `;

          await tx`
            DELETE FROM public.leads

            WHERE id IN (
              ${targetLeadId},
              ${unrelatedLeadId}
            )
          `;
        });

        const remaining =
          await snapshot();

        assert.equal(
          remaining.manualPaidCustomers.length,
          0
        );

        assert.equal(
          remaining.leads.length,
          0
        );

        assert.equal(
          remaining.orders.length,
          0
        );

        assert.equal(
          remaining.reports.length,
          0
        );

        assert.equal(
          remaining.reportRequests.length,
          0
        );

        assert.equal(
          remaining.serviceRequests.length,
          0
        );

        assert.equal(
          remaining.cacheEntries.length,
          0
        );

        assert.equal(
          remaining.cacheAssociations.length,
          0
        );

        pass(
          "PR27 - Synthetic test records cleaned up"
        );
      }
    } finally {
      await sql.end();
    }
  }

  // ------------------------------------------------
  // FINAL TEST SUMMARY
  // ------------------------------------------------

  assert.equal(passed, 27);

  console.log(
    "\n========================================"
  );

  console.log(
    "PRIVACY SECURITY AND ROLLBACK SUMMARY"
  );

  console.log("Total: 27");
  console.log("Passed: " + passed);
  console.log("Failed: 0");
  console.log("Status: SUCCESS");

  console.log(
    "========================================\n"
  );
}

// --------------------------------------------------
// ENTRY POINT
// --------------------------------------------------

main().catch((error: unknown) => {
  const message =
    error instanceof Error
      ? error.message
      : "Unknown test failure.";

  console.error(
    "\nPrivacy security test failed."
  );

  console.error(message);

  console.error(
    "Completed checks: " + passed + "/27"
  );

  console.error(
    "Do not enable privacy deletion."
  );

  process.exitCode = 1;
});