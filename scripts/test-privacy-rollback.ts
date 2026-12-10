import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { db } from "../src/lib/db";

import {
  deleteCustomerData,
} from "../src/lib/privacy-delete";

const DEVELOPMENT_HOST =
  "ep-lingering-unit-bbs5kwi8-pooler.c-15.us-east-1.aws.neon.tech";

let passed = 0;

const runId = randomUUID();

const targetEmail =
  "privacy-target-" +
  runId +
  "@example.invalid";

const unrelatedEmail =
  "privacy-unrelated-" +
  runId +
  "@example.invalid";

const targetLeadId = randomUUID();
const unrelatedLeadId = randomUUID();

const targetOrderId = randomUUID();
const unrelatedOrderId = randomUUID();

const targetReportId = randomUUID();

const functionName =
  "privacy_test_" +
  runId.replace(/-/g, "");

const triggerName =
  "privacy_trigger_" +
  runId.replace(/-/g, "");

let functionCreated = false;
let triggerCreated = false;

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
}

function pass(message: string): void {
  passed++;

  console.log("PASS - " + message);
}

async function main(): Promise<void> {
  verifyDevelopmentDatabase();

  const sql = db();

  console.log(
    "\nPOSTING GLOBAL - PRIVACY ROLLBACK TEST"
  );

  console.log(
    "Development database safety check passed."
  );

  async function removeFailureTrigger() {
    if (triggerCreated) {
      await sql`
        drop trigger if exists
        ${sql(triggerName)}
        on orders
      `;

      triggerCreated = false;
    }

    if (functionCreated) {
      await sql`
        drop function if exists
        ${sql(functionName)}()
      `;

      functionCreated = false;
    }
  }

  async function snapshot() {
    const leads = await sql`
      select to_jsonb(l) as data
      from leads l
      where id in (
        ${targetLeadId},
        ${unrelatedLeadId}
      )
      order by id
    `;

    const orders = await sql`
      select to_jsonb(o) as data
      from orders o
      where id in (
        ${targetOrderId},
        ${unrelatedOrderId}
      )
      order by id
    `;

    const reports = await sql`
      select to_jsonb(r) as data
      from reports r
      where id = ${targetReportId}
    `;

    return {
      leads,
      orders,
      reports,
    };
  }

  try {
    await sql.begin(async (transaction) => {
      await transaction`
        insert into leads (
          id,
          email,
          country,
          level,
          consent_marketing
        )
        values
        (
          ${targetLeadId},
          ${targetEmail},
          'IN',
          'experienced',
          false
        ),
        (
          ${unrelatedLeadId},
          ${unrelatedEmail},
          'IN',
          'experienced',
          false
        )
      `;

      await transaction`
        insert into orders (
          id,
          token,
          name,
          email,
          country,
          currency,
          amount,
          provider,
          status,
          details,
          resume_name,
          resume_type,
          resume_data,
          delivery_name,
          delivery_type,
          delivery_data,
          delivery_token
        )
        values
        (
          ${targetOrderId},
          ${randomUUID()},
          'Synthetic Privacy Target',
          ${targetEmail},
          'IN',
          'INR',
          100,
          'razorpay',
          'delivered',
          ${transaction.json({
            synthetic: true,
          })},
          'synthetic-resume.pdf',
          'application/pdf',
          ${Buffer.from("synthetic resume")},
          'synthetic-delivery.pdf',
          'application/pdf',
          ${Buffer.from("synthetic delivery")},
          ${randomUUID()}
        ),
        (
          ${unrelatedOrderId},
          ${randomUUID()},
          'Synthetic Unrelated Customer',
          ${unrelatedEmail},
          'IN',
          'INR',
          100,
          'razorpay',
          'delivered',
          ${transaction.json({
            synthetic: true,
          })},
          'unrelated-resume.pdf',
          'application/pdf',
          ${Buffer.from("unrelated resume")},
          'unrelated-delivery.pdf',
          'application/pdf',
          ${Buffer.from("unrelated delivery")},
          ${randomUUID()}
        )
      `;

      await transaction`
        insert into reports (
          id,
          claim_id,
          token,
          lead_id,
          result,
          meta,
          expires_at
        )
        values (
          ${targetReportId},
          ${randomUUID()},
          ${randomUUID()},
          ${targetLeadId},
          ${transaction.json({
            synthetic: true,
          })},
          ${transaction.json({
            synthetic: true,
          })},
          now() + interval '1 day'
        )
      `;
    });

    const before = await snapshot();

    assert.equal(before.leads.length, 2);
    assert.equal(before.orders.length, 2);
    assert.equal(before.reports.length, 1);

    pass("PR01 - Synthetic records created");

    // All identifiers and the target UUID below
    // are generated locally by randomUUID().
    // No user input is included in this DDL.

    const createFunction =
      "create function " +
      functionName +
      "() returns trigger " +
      "language plpgsql as $$ " +
      "begin " +
      "if OLD.id = '" +
      targetOrderId +
      "'::uuid then " +
      "raise exception " +
      "'PRIVACY_TEST_INJECTED_FAILURE'; " +
      "end if; " +
      "return NEW; " +
      "end; $$";

    await sql.unsafe(createFunction);

    functionCreated = true;

    const createTrigger =
      "create trigger " +
      triggerName +
      " before update on orders " +
      "for each row execute function " +
      functionName +
      "()";

    await sql.unsafe(createTrigger);

    triggerCreated = true;

    pass("PR02 - Scoped failure trigger installed");

    await assert.rejects(
      () => deleteCustomerData(targetEmail),

      /PRIVACY_TEST_INJECTED_FAILURE/
    );

    pass("PR03 - Application transaction failed as intended");

    const afterFailure = await snapshot();

    assert.deepEqual(
      afterFailure.leads,
      before.leads
    );

    pass("PR04 - Lead deletion rolled back");

    assert.deepEqual(
      afterFailure.reports,
      before.reports
    );

    pass("PR05 - Report cascade deletion rolled back");

    assert.deepEqual(
      afterFailure.orders,
      before.orders
    );

    pass("PR06 - Order data preserved after failure");

    await removeFailureTrigger();

    pass("PR07 - Failure trigger removed");

    const result =
      await deleteCustomerData(targetEmail);

    assert.equal(result.leads, 1);
    assert.equal(result.orders, 1);

    pass("PR08 - Application deletion succeeds");

    const targetLeads = await sql`
      select id
      from leads
      where id = ${targetLeadId}
    `;

    assert.equal(targetLeads.length, 0);

    pass("PR09 - Target lead deleted");

    const targetReports = await sql`
      select id
      from reports
      where id = ${targetReportId}
    `;

    assert.equal(targetReports.length, 0);

    pass("PR10 - Associated report deleted");

    const targetOrders = await sql`
      select *
      from orders
      where id = ${targetOrderId}
    `;

    assert.equal(targetOrders.length, 1);

    const order = targetOrders[0];

    assert.equal(order.name, "Deleted");

    assert.equal(
      order.email,
      "deleted-" +
      targetOrderId +
      "@deleted.invalid"
    );

    pass("PR11 - Order identity anonymized");

    const clearedFields = [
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
        field + " was not cleared"
      );
    }

    pass("PR12 - Private order content cleared");

    const originalOrder =
      before.orders.find(
        (row) =>
          row.data.id === targetOrderId
      )?.data;

    assert.ok(originalOrder);

    const preservedFields = [
      "id",
      "amount",
      "currency",
      "provider",
      "provider_ref",
      "status",
    ];

    const currentOrder = await sql`
      select to_jsonb(o) as data
      from orders o
      where id = ${targetOrderId}
    `;

    for (const field of preservedFields) {
      assert.deepEqual(
        currentOrder[0].data[field],
        originalOrder[field]
      );
    }

    pass("PR13 - Financial records preserved");

    const afterSuccess = await snapshot();

    assert.deepEqual(
      afterSuccess.leads.find(
        (row) =>
          row.data.id === unrelatedLeadId
      ),
      before.leads.find(
        (row) =>
          row.data.id === unrelatedLeadId
      )
    );

    assert.deepEqual(
      afterSuccess.orders.find(
        (row) =>
          row.data.id === unrelatedOrderId
      ),
      before.orders.find(
        (row) =>
          row.data.id === unrelatedOrderId
      )
    );

    pass("PR14 - Unrelated records unaffected");

    const repeated =
      await deleteCustomerData(targetEmail);

    assert.equal(repeated.leads, 0);
    assert.equal(repeated.orders, 0);

    pass("PR15 - Repeated deletion is safe");

  } finally {
    try {
      await removeFailureTrigger();

      await sql`
        delete from reports
        where id = ${targetReportId}
      `;

      await sql`
        delete from orders
        where id in (
          ${targetOrderId},
          ${unrelatedOrderId}
        )
      `;

      await sql`
        delete from leads
        where id in (
          ${targetLeadId},
          ${unrelatedLeadId}
        )
      `;

      const remaining = await snapshot();

      assert.equal(remaining.leads.length, 0);
      assert.equal(remaining.orders.length, 0);
      assert.equal(remaining.reports.length, 0);

      pass("PR16 - Synthetic records cleaned up");

    } finally {
      await sql.end();
    }
  }

  console.log(
    "\n========================================"
  );

  console.log(
    "PRIVACY ROLLBACK TEST SUMMARY"
  );

  console.log("Total: 16");
  console.log("Passed: " + passed);
  console.log("Failed: 0");
  console.log("Status: SUCCESS");

  console.log(
    "========================================"
  );
}

main().catch((error) => {
  console.error(error);

  console.error(
    "Privacy rollback test failed."
  );

  process.exitCode = 1;
});