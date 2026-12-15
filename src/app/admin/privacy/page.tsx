import { Suspense } from "react";

import type {
  Metadata,
} from "next";

import PrivacyTool from "@/components/PrivacyTool";

import {
  assertAdmin,
} from "@/lib/admin-guard";

// --------------------------------------------------
// PAGE METADATA
// --------------------------------------------------

export const metadata: Metadata = {
  title: "Privacy tools",

  robots: {
    index: false,
    follow: false,
  },

  referrer: "no-referrer",
};

// --------------------------------------------------
// PROTECTED PRIVACY PAGE
// --------------------------------------------------

async function Guarded() {
  await assertAdmin();

  const deletionEnabled =
    process.env.PRIVACY_DELETION_ENABLED ===
    "true";

  return (
    <main className="mx-auto max-w-4xl px-6 py-10">

      {/* NAVIGATION */}

      <a
        href="/admin"
        className="text-sm font-medium text-indigo-600"
      >
        &larr; Admin dashboard
      </a>

      {/* PAGE HEADER */}

      <h1 className="mt-4 text-2xl font-bold text-gray-900">
        Customer privacy management
      </h1>

      <p className="mt-3 text-sm leading-relaxed text-gray-600">
        Use this tool when a customer
        submits a verified request to
        delete their personal information.
        Search using their email address
        or international WhatsApp number,
        review the matching records and
        explicitly select the records
        authorized for processing.
      </p>

      {/* PRIVACY WORKFLOW */}

      <section className="mt-6 rounded-xl border border-gray-200 bg-white p-4">
        <h2 className="text-sm font-bold text-gray-900">
          Privacy request workflow
        </h2>

        <ol className="mt-3 list-decimal space-y-2 pl-4 text-xs leading-relaxed text-gray-600">
          <li>
            Verify the customer&apos;s
            identity and authorization.
          </li>

          <li>
            Generate a read-only privacy
            preview using their email
            address or WhatsApp number.
          </li>

          <li>
            Review direct matches and
            linked records individually.
          </li>

          <li>
            Select only the records
            authorized for deletion or
            anonymization.
          </li>

          <li>
            Review related records,
            financial obligations and
            scoring cache implications.
          </li>

          <li>
            Confirm the selected privacy
            operation before the review
            token expires.
          </li>
        </ol>
      </section>

      {/* DATA REMOVAL AND RETENTION */}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">

        <section className="rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="text-sm font-bold text-gray-900">
            Information removed
          </h2>

          <p className="mt-2 text-xs leading-relaxed text-gray-500">
            Applies to explicitly selected
            records and the approved
            scoring cache invalidation.
          </p>

          <ul className="mt-3 list-disc space-y-2 pl-4 text-xs leading-relaxed text-gray-600">
            <li>
              Selected customer leads
              and contact information
            </li>

            <li>
              Selected ATS reports
              and report requests
            </li>

            <li>
              Selected service requests
            </li>

            <li>
              Personal information
              from selected orders
            </li>

            <li>
              Resume files and job
              requirements from selected
              orders
            </li>

            <li>
              Completed resume files
              from selected orders
            </li>

            <li>
              Previous private order
              access and download links
            </li>

            <li>
              Scoring cache entries
              associated with selected
              reports
            </li>
          </ul>
        </section>

        <section className="rounded-xl border border-gray-200 bg-white p-4">
          <h2 className="text-sm font-bold text-gray-900">
            Information retained
          </h2>

          <ul className="mt-3 list-disc space-y-2 pl-4 text-xs leading-relaxed text-gray-600">
            <li>
              Financial order records
            </li>

            <li>
              Payment amount and currency
            </li>

            <li>
              Payment provider references
            </li>

            <li>
              Payment confirmation date
            </li>

            <li>
              Public order reference
            </li>

            <li>
              Unselected customer records
            </li>

            <li>
              Other saved reports that
              share invalidated scoring
              cache entries
            </li>
          </ul>

          <p className="mt-3 text-xs leading-relaxed text-gray-500">
            Retained financial references
            may still constitute personal
            information and must be
            handled according to applicable
            retention requirements.
          </p>
        </section>
      </div>

      {/* ADMINISTRATOR RESPONSIBILITIES */}

      <section className="mt-6 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
        <h2 className="text-sm font-bold text-indigo-900">
          Administrator responsibilities
        </h2>

        <p className="mt-2 text-xs leading-relaxed text-indigo-800">
          Verify the customer&apos;s identity
          and authorization before performing
          deletion. A matching email address,
          phone number or customer name does
          not independently establish record
          ownership.
        </p>

        <p className="mt-2 text-xs leading-relaxed text-indigo-800">
          Linked records may belong to
          different customers. Review each
          record individually and do not
          select records solely because
          they are connected to a matching
          customer record.
        </p>

        <p className="mt-2 text-xs leading-relaxed text-indigo-800">
          Review any unresolved payments,
          refund requirements or active
          service obligations before
          proceeding.
        </p>

        <p className="mt-2 text-xs leading-relaxed text-indigo-800">
          The system will reject a selection
          if it would unexpectedly modify
          or delete unselected related
          customer records.
        </p>

        <p className="mt-2 text-xs leading-relaxed text-indigo-800">
          Privacy previews expire after
          ten minutes. Changes to reviewed
          database records may invalidate
          a preview before that time.
        </p>
      </section>

      {/* CACHE PRIVACY INFORMATION */}

      <section className="mt-4 rounded-xl border border-gray-200 bg-white p-4">
        <h2 className="text-sm font-bold text-gray-900">
          Scoring cache handling
        </h2>

        <p className="mt-2 text-xs leading-relaxed text-gray-600">
          Deleting selected ATS reports
          invalidates their associated
          scoring cache entries, including
          entries shared with other reports.
          Other saved reports are preserved.
          Future scoring requests may need
          to recalculate their results.
        </p>

        <p className="mt-2 text-xs leading-relaxed text-gray-600">
          Cache entries that can no longer
          be associated with a customer
          report are handled through the
          configured cache expiration and
          cleanup process.
        </p>
      </section>

      {/* EXTERNAL DATA LIMITATIONS */}

      <section className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
        <h2 className="text-sm font-bold text-amber-900">
          External information
        </h2>

        <p className="mt-2 text-xs leading-relaxed text-amber-800">
          This tool operates on the website
          database. Information stored in
          WhatsApp, email, payment providers,
          backups, external services or
          separately downloaded files may
          require additional privacy
          handling.
        </p>

        <p className="mt-2 text-xs leading-relaxed text-amber-800">
          Completing a website privacy
          operation does not automatically
          remove information from these
          external systems.
        </p>
      </section>

      {/* PRIVACY TOOL */}

      <PrivacyTool
        deletionEnabled={deletionEnabled}
      />
    </main>
  );
}

// --------------------------------------------------
// PAGE ENTRY POINT
// --------------------------------------------------

export default function AdminPrivacyPage() {
  return (
    <Suspense
      fallback={
        <p className="mt-10 text-center text-gray-500">
          Loading privacy tools...
        </p>
      }
    >
      <Guarded />
    </Suspense>
  );
}