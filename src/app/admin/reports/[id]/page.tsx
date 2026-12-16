
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { assertAdmin } from "@/lib/admin-guard";
import { db } from "@/lib/db";

import AdminReportActions from "@/components/AdminReportActions";
import AdminReportServiceActions from "@/components/AdminReportServiceActions";

import {
  isCountryCode,
  getCurrency,
  minorAmount,
} from "@/lib/pricing";

import {
  isPaymentOptionAvailable,
  isPaymentCheckoutAvailable,
} from "@/config/payment-availability";

import {
  createReportPresentation,
} from "@/lib/reports";

import type {
  ReportSource,
  ReportQualityModule,
  ReportRecommendation,
} from "@/lib/reports";

export const metadata: Metadata = {
  title: "Complete ATS report | Admin",

  robots: {
    index: false,
    follow: false,
  },

  referrer: "no-referrer",
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ReportRow = {
  report_id: string;
  customer_confirmed: boolean;
  existing_order_id: string | null;
  existing_service_id: string | null;
  existing_prepaid_amount: number | null;
  can_reuse_prepaid: boolean;
  id: string;
  public_reference: string;
  result: ReportSource;
  status: string;

  lead_id: string | null;
  billing_country: string | null;

  level: string | null;
  market: string | null;

  name: string | null;
  phone_number: string | null;
  notes: string | null;

  redirect_count: number;

  contacted_at: string | Date | null;
  report_sent_at: string | Date | null;

  created_at: string | Date;
  updated_at: string | Date;
  expires_at: string | Date;
};

// --------------------------------------------------
// Formatting helpers
// --------------------------------------------------

function formatDate(
  value: string | Date | null
): string {
  if (!value) {
    return "Not recorded";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unavailable";
  }

  return (
    new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(date) + " UTC"
  );
}

function serializeDate(
  value: string | Date | null
): string | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toISOString();
}

function countryLabel(
  value: string | null
): string {
  if (value === "IN") return "India";
  if (value === "AE") return "UAE";

  return "Not specified";
}

function levelLabel(
  value: string | null
): string {
  if (value === "fresher") {
    return "Fresher";
  }

  if (value === "experienced") {
    return "Experienced";
  }

  return "Not specified";
}

function humanize(
  value: string
): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) =>
      letter.toUpperCase()
    );
}

function formatNumber(
  value: number | null
): string {
  if (
    value === null ||
    !Number.isFinite(value)
  ) {
    return "Not assessed";
  }

  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 2,
  }).format(value);
}

function formatCoverage(
  value: number | null
): string {
  if (
    value === null ||
    !Number.isFinite(value)
  ) {
    return "Not assessed";
  }

  return `${formatNumber(value)}%`;
}

function formatScore(
  score: number | null,
  maximum: number
): string {
  if (
    score === null ||
    !Number.isFinite(score)
  ) {
    return "Not assessed";
  }

  return `${formatNumber(score)}/${formatNumber(
    maximum
  )}`;
}

// --------------------------------------------------
// Shared detail component
// --------------------------------------------------

function Detail({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-zinc-500">
        {label}
      </dt>

      <dd className="mt-1 break-words text-sm font-semibold text-zinc-900">
        {value}
      </dd>
    </div>
  );
}

// --------------------------------------------------
// Complete PDF download
// --------------------------------------------------

function DownloadReportButton({
  id,
}: {
  id: string;
}) {
  return (
    <div className="mt-6">
      <a
        href={`/api/admin/reports/${encodeURIComponent(
          id
        )}/pdf`}
        download
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />

          <path d="m7 10 5 5 5-5" />

          <path d="M12 15V3" />
        </svg>

        Download Complete PDF
      </a>

      <p className="mt-3 max-w-xl text-xs leading-relaxed text-zinc-500">
        Download the customer-ready resume
        assessment report to share manually
        through WhatsApp. Downloading does not
        mark the report as sent.
      </p>
    </div>
  );
}

// --------------------------------------------------
// Assessment text lists
// --------------------------------------------------

function TextList({
  title,
  items,
}: {
  title: string;
  items: string[];
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <div className="mt-4">
      <h4 className="text-sm font-semibold text-zinc-800">
        {title}
      </h4>

      <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-relaxed text-zinc-600">
        {items.map((item, index) => (
          <li
            key={index}
            className="break-words"
          >
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

// --------------------------------------------------
// ATS assessment module
// --------------------------------------------------

function ModuleCard({
  module,
}: {
  module: ReportQualityModule;
}) {
  return (
    <article className="rounded-2xl border border-zinc-200 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-zinc-900">
            {module.label}
          </h3>

          <p className="mt-1 text-xs text-zinc-500">
            {humanize(module.status)}
          </p>
        </div>

        <p className="text-lg font-extrabold text-primary">
          {formatScore(
            module.points,
            module.maximumPoints
          )}
        </p>
      </div>

      <dl className="mt-4 grid gap-3 sm:grid-cols-3">
        <Detail
          label="Assessed maximum"
          value={formatNumber(
            module.assessedPoints
          )}
        />

        <Detail
          label="Unassessed maximum"
          value={formatNumber(
            module.unassessedPoints
          )}
        />

        <Detail
          label="Assessment coverage"
          value={formatCoverage(
            module.coverage
          )}
        />
      </dl>

      {module.issues.length > 0 && (
        <div className="mt-5">
          <h4 className="text-sm font-semibold text-zinc-800">
            Identified issues
          </h4>

          <div className="mt-3 space-y-2">
            {module.issues.map(
              (issue, index) => (
                <div
                  key={index}
                  className="rounded-xl border border-amber-100 bg-amber-50 p-3"
                >
                  <p className="break-words text-sm leading-relaxed text-amber-900">
                    {issue.message}
                  </p>

                  {issue.lost > 0 && (
                    <p className="mt-2 text-xs font-semibold text-amber-700">
                      Points lost:{" "}
                      {formatNumber(
                        issue.lost
                      )}
                    </p>
                  )}
                </div>
              )
            )}
          </div>
        </div>
      )}

      <TextList
        title="Passed checks"
        items={module.passed}
      />

      <TextList
        title="Improvement tips"
        items={module.tips}
      />
    </article>
  );
}

// --------------------------------------------------
// Recommendation cards
// --------------------------------------------------

const PRIORITY_STYLES: Record<
  ReportRecommendation["priority"],
  string
> = {
  high: "bg-red-50 text-red-700",
  medium: "bg-amber-50 text-amber-700",
  low: "bg-zinc-100 text-zinc-600",
};

function RecommendationCard({
  item,
}: {
  item: ReportRecommendation;
}) {
  return (
    <article className="rounded-xl border border-zinc-200 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-primary">
          {humanize(item.category)}
        </p>

        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            PRIORITY_STYLES[item.priority]
          }`}
        >
          {humanize(item.priority)} priority
        </span>
      </div>

      <h3 className="mt-3 break-words font-bold text-zinc-900">
        {item.title}
      </h3>

      <p className="mt-2 break-words text-sm leading-relaxed text-zinc-600">
        {item.message}
      </p>
    </article>
  );
}

// --------------------------------------------------
// Retrieve complete report and customer details
// --------------------------------------------------

async function getReport(
  id: string
): Promise<ReportRow | null> {
  const sql = db();

  const rows = await sql<ReportRow[]>`
    SELECT
      rr.id,

      r.public_reference,
      r.result,

      rr.status,
      rr.lead_id,
      rr.billing_country,
      rr.notes,

      rr.redirect_count,

      rr.contacted_at,
      rr.report_sent_at,

      rr.created_at,
      rr.updated_at,

      r.expires_at,

      r.meta ->> 'level' AS level,

      r.meta ->> 'applyingTo' AS market,

      l.name,
      l.phone_number,
      rr.report_id,

      (
        rr.lead_id is not null
        and rr.contacted_at is not null
        and rr.report_sent_at is not null
        and rr.converted_at is null
        and l.name is not null
        and length(trim(l.name)) > 0
        and l.phone_number is not null
        and l.whatsapp_confirmed_at is not null
        and l.lead_status <> 'do_not_contact'
        and lower(coalesce(l.email, ''))
          not like '%@deleted.invalid'
      ) is true as customer_confirmed,

      linked_order.id as existing_order_id,

      linked_service.id as existing_service_id,

      case
        when linked_order.payment_option = 'prepaid'
        then linked_order.amount
        else null
      end as existing_prepaid_amount,

      (
        linked_order.id is not null
        and linked_service.id is null
        and linked_order.association_count = 1
        and linked_order.payment_option = 'prepaid'
        and linked_order.source = 'free_ats'
        and linked_order.status = 'pending'
        and linked_order.paid_at is null
        and linked_order.provider_ref is null
        and linked_order.terms_accepted_at is not null
        and linked_order.lead_id = rr.lead_id
        and linked_order.report_id = rr.report_id
        and linked_order.report_request_id = rr.id
        and linked_order.country = rr.billing_country
        and linked_order.phone_number = l.phone_number
        and linked_order.name = trim(l.name)
        and linked_order.email is not distinct from
          lower(trim(l.email))
        and linked_order.amount > 0
        and linked_order.token ~ '^[A-Za-z0-9_-]{20,64}$'
        and (
          (
            linked_order.provider = 'razorpay'
            and linked_order.country = 'IN'
            and linked_order.currency = 'INR'
            and (
        linked_order.payment_mode in ('test', 'live')
        and linked_order.provider_order_id ~
          '^order_[A-Za-z0-9]{1,64}$'
      )
          )
          or
          (
            linked_order.provider = 'stripe'
            and linked_order.country = 'AE'
            and linked_order.currency = 'AED'
            and (
        (
          linked_order.payment_mode = 'test'
          and linked_order.provider_order_id ~
            '^cs_test_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
        )
        or (
          linked_order.payment_mode = 'live'
          and linked_order.provider_order_id ~
            '^cs_live_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
        )
      )
          )
        )
      ) is true as can_reuse_prepaid

    FROM public.report_requests rr

    JOIN public.reports r
      ON r.id = rr.report_id

    LEFT JOIN public.leads l
      ON l.id = rr.lead_id

    LEFT JOIN LATERAL (
      select
        o.*,
        count(*) over () as association_count

      from public.orders o

      where o.report_request_id = rr.id
        or o.report_id = rr.report_id

      order by o.created_at desc, o.id

      limit 1
    ) linked_order on true

    LEFT JOIN LATERAL (
      select sr.id

      from public.service_requests sr

      where (
        sr.report_request_id = rr.id
        or sr.report_id = rr.report_id
      )

      and (
        sr.status <> 'cancelled'
        or sr.order_id is not null
        or sr.checkout_creation_status <> 'not_started'
      )

      order by sr.created_at desc, sr.id

      limit 1
    ) linked_service on true

    WHERE rr.id = ${id}::uuid

      AND r.expires_at > now()

    LIMIT 1
  `;

  return rows[0] ?? null;
}

// --------------------------------------------------
// Complete report content
// --------------------------------------------------

async function ReportContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  // Verify administrator access before
  // retrieving any complete report data.

  await assertAdmin();

  const { id } = await params;

  if (!UUID_RE.test(id)) {
    notFound();
  }

  const row = await getReport(id);

  if (!row) {
    notFound();
  }

  const report =
    createReportPresentation(
      row.result
    );

  const quality = report.quality;

  const occupation = report.occupation;

  const integrity = report.integrity;

  // Changing the component key after a
  // successful database update ensures
  // the form loads fresh server values.

  const actionsKey = JSON.stringify([
    row.id,
    serializeDate(row.updated_at),
    row.status,
    row.lead_id,
    row.name,
    row.phone_number,
    row.billing_country,
    row.notes,
    serializeDate(row.contacted_at),
    serializeDate(row.report_sent_at),
  ]);

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-10 sm:px-6">
      <Link
        href="/admin/reports"
        className="text-sm font-medium text-primary"
      >
        &larr; Report management
      </Link>

      <header className="mt-6">
        <p className="section-label">
          POSTING GLOBAL · ADMINISTRATION
        </p>

        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-zinc-900">
          Complete ATS resume report
        </h1>

        <p className="mt-3 break-all font-mono text-xs text-zinc-500">
          {row.public_reference}
        </p>

        <p className="mt-3 text-sm text-zinc-500">
          Internal report viewer for authorized
          Posting Global executives.
        </p>

        <DownloadReportButton
          id={row.id}
        />
      </header>

      {/* Customer and request summary */}

      <section className="premium-card mt-6 p-6">
        <h2 className="text-lg font-bold text-zinc-900">
          Customer and request information
        </h2>

        <dl className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Detail
            label="Customer name"
            value={
              row.name ||
              "Anonymous customer"
            }
          />

          <Detail
            label="WhatsApp number"
            value={
              row.phone_number ||
              "Not collected"
            }
          />

          <Detail
            label="Request status"
            value={
              row.status === "requested"
                ? "Awaiting contact"
                : humanize(row.status)
            }
          />

          <Detail
            label="Career profile"
            value={levelLabel(row.level)}
          />

          <Detail
            label="Target job market"
            value={countryLabel(
              row.market
            )}
          />

          <Detail
            label="Billing country"
            value={countryLabel(
              row.billing_country
            )}
          />

          <Detail
            label="Redirect attempts"
            value={row.redirect_count}
          />

          <Detail
            label="Requested at"
            value={formatDate(
              row.created_at
            )}
          />

          <Detail
            label="Report expires"
            value={formatDate(
              row.expires_at
            )}
          />

          <Detail
            label="Contact confirmed"
            value={formatDate(
              row.contacted_at
            )}
          />

          <Detail
            label="Report sent"
            value={formatDate(
              row.report_sent_at
            )}
          />

          <Detail
            label="Customer record"
            value={
              row.lead_id
                ? "Linked customer"
                : "Not linked"
            }
          />
        </dl>
      </section>

      {/* Customer management and delivery */}

      <AdminReportActions
        key={actionsKey}
        requestId={row.id}
        status={row.status}
        customerId={row.lead_id}
        customerName={row.name}
        phoneNumber={row.phone_number}
        billingCountry={row.billing_country}
        notes={row.notes}
        contactedAt={serializeDate(
          row.contacted_at
        )}
        reportSentAt={serializeDate(
          row.report_sent_at
        )}
      />

      {/* Paid resume service management */}

      {isCountryCode(row.billing_country) ? (
        <AdminReportServiceActions
          key={JSON.stringify([
            actionsKey,
            row.customer_confirmed,
            row.existing_order_id,
            row.existing_service_id,
            row.existing_prepaid_amount,
            row.can_reuse_prepaid,
          ])}
          requestId={row.id}
          reportStatus={row.status}
          customerConfirmed={row.customer_confirmed}
          phoneNumber={row.phone_number}
          country={row.billing_country}
          currency={getCurrency(row.billing_country)}
          prepaid={{
            amount: minorAmount(
              row.billing_country,
              "prepaid"
            ),
            available:
              isPaymentCheckoutAvailable(
                row.billing_country,
                "prepaid"
              ) &&
              !(
                row.billing_country === "IN" &&
                process.env.PAYMENT_PROVIDER === "dev"
              ),
          }}
          payAfter={{
            amount: minorAmount(
              row.billing_country,
              "pay_after"
            ),
            available: isPaymentOptionAvailable(
              row.billing_country,
              "pay_after"
            ),
          }}
          existingOrderId={row.existing_order_id}
          existingServiceId={row.existing_service_id}
          existingPrepaidAmount={
            row.existing_prepaid_amount
          }
          canReusePrepaid={row.can_reuse_prepaid}
        />
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold">
            Paid Resume Service
          </h2>

          <p className="mt-2 text-sm text-slate-600">
            Confirm the customer's billing country
            before creating a paid service.
          </p>

          {row.existing_order_id && (
            <Link
              href={`/admin/orders/${row.existing_order_id}`}
              className="mt-3 block text-sm text-blue-700"
            >
              View existing payment order
            </Link>
          )}

          {row.existing_service_id && (
            <Link
              href={`/admin/service-requests/${row.existing_service_id}`}
              className="mt-3 block text-sm text-blue-700"
            >
              View existing service request
            </Link>
          )}
        </section>
      )}

      {/* Overall ATS assessment */}

      <section className="premium-card mt-6 p-6">
        <p className="section-label">
          ATS ASSESSMENT
        </p>

        <h2 className="mt-2 text-xl font-bold text-zinc-900">
          {quality.name}
        </h2>

        <div className="mt-5 rounded-2xl border border-zinc-100 bg-zinc-50 p-6">
          <p className="text-sm font-medium text-zinc-500">
            Overall assessment score
          </p>

          <p className="mt-3 text-5xl font-extrabold tracking-tight text-primary">
            {formatScore(
              quality.score,
              quality.maximumScore
            )}
          </p>

          <p className="mt-3 text-sm font-semibold text-zinc-700">
            {quality.band
              ? humanize(quality.band)
              : "Assessment band unavailable"}
          </p>
        </div>

        <dl className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Detail
            label="Assessment status"
            value={humanize(
              quality.status
            )}
          />

          <Detail
            label="Coverage"
            value={formatCoverage(
              quality.coverage
            )}
          />

          <Detail
            label="Structure status"
            value={humanize(
              quality.structureStatus
            )}
          />

          <Detail
            label="Eligible maximum"
            value={formatNumber(
              quality.eligibleMaximum
            )}
          />
        </dl>

        <p className="mt-5 text-sm leading-relaxed text-zinc-600">
          {quality.description}
        </p>
      </section>

      {/* Detailed assessment modules */}

      <section className="premium-card mt-6 p-6">
        <h2 className="text-xl font-bold text-zinc-900">
          Detailed assessment breakdown
        </h2>

        {report.modules.length === 0 ? (
          <p className="mt-4 text-sm text-zinc-500">
            Module-level assessment is unavailable
            for this report.
          </p>
        ) : (
          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            {report.modules.map(
              (module) => (
                <ModuleCard
                  key={module.id}
                  module={module}
                />
              )
            )}
          </div>
        )}
      </section>

      {/* Occupational analysis */}

      <section className="premium-card mt-6 p-6">
        <h2 className="text-xl font-bold text-zinc-900">
          Occupational analysis
        </h2>

        <dl className="mt-5 grid gap-4 sm:grid-cols-3">
          <Detail
            label="Occupation status"
            value={humanize(
              occupation.status
            )}
          />

          <Detail
            label="Identified occupation"
            value={
              occupation.title ||
              "Not identified"
            }
          />

          <Detail
            label="Relevance score"
            value={formatNumber(
              occupation.relevanceScore
            )}
          />
        </dl>

        <p className="mt-5 text-sm leading-relaxed text-zinc-600">
          {occupation.description}
        </p>
      </section>

      {/* Resume integrity */}

      <section className="premium-card mt-6 p-6">
        <h2 className="text-xl font-bold text-zinc-900">
          Resume integrity assessment
        </h2>

        <dl className="mt-5 grid gap-4 sm:grid-cols-2">
          <Detail
            label="Assessment status"
            value={humanize(
              integrity.status
            )}
          />

          <Detail
            label="Finding count"
            value={formatNumber(
              integrity.findingCount
            )}
          />
        </dl>

        <p className="mt-4 text-sm leading-relaxed text-zinc-600">
          {integrity.description}
        </p>

        {integrity.findings.length > 0 && (
          <div className="mt-5 space-y-3">
            {integrity.findings.map(
              (finding) => (
                <article
                  key={finding.id}
                  className="rounded-xl border border-zinc-200 p-4"
                >
                  <h3 className="font-semibold text-zinc-900">
                    {humanize(
                      finding.category
                    )}
                  </h3>

                  <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Detail
                      label="Severity"
                      value={humanize(
                        finding.severity
                      )}
                    />

                    <Detail
                      label="Evidence status"
                      value={humanize(
                        finding.evidenceStatus
                      )}
                    />
                  </dl>

                  <p className="mt-3 break-words text-sm leading-relaxed text-zinc-600">
                    {finding.message}
                  </p>

                  <p className="mt-3 break-words text-sm leading-relaxed text-zinc-700">
                    <strong>
                      Recommendation:{" "}
                    </strong>

                    {finding.recommendation}
                  </p>
                </article>
              )
            )}
          </div>
        )}

        <TextList
          title="Assessment warnings"
          items={integrity.warnings}
        />
      </section>

      {/* Personalized recommendations */}

      <section className="premium-card mt-6 p-6">
        <h2 className="text-xl font-bold text-zinc-900">
          Complete personalized recommendations
        </h2>

        <p className="mt-2 text-sm text-zinc-500">
          {report.recommendations.length}{" "}
          recommendations available.
        </p>

        {report.recommendations.length ===
        0 ? (
          <p className="mt-5 text-sm text-zinc-500">
            No additional recommendations
            are available for this report.
          </p>
        ) : (
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {report.recommendations.map(
              (item) => (
                <RecommendationCard
                  key={item.id}
                  item={item}
                />
              )
            )}
          </div>
        )}
      </section>

      {/* Assessment limitations */}

      <section className="premium-card mt-6 p-6">
        <h2 className="text-lg font-bold text-zinc-900">
          Assessment limitations
        </h2>

        <TextList
          title="Important considerations"
          items={report.limitations}
        />

        <p className="mt-4 text-sm leading-relaxed text-zinc-600">
          This report provides automated resume
          assessment and improvement guidance.
          It does not guarantee acceptance by
          an employer or recruitment system.
        </p>

        <p className="mt-4 text-xs text-zinc-500">
          Report presentation version:{" "}
          {report.version}
        </p>
      </section>

      {/* Confidentiality footer */}

      <footer className="mt-8 border-t border-zinc-200 pt-5">
        <p className="text-xs leading-relaxed text-zinc-500">
          Confidential administrative information.
          Do not share this admin page or its
          URL with customers.
        </p>

        <Link
          href="/admin/reports"
          className="btn-secondary mt-4 inline-flex"
        >
          Back to report management
        </Link>
      </footer>
    </main>
  );
}

// --------------------------------------------------
// Page entry point
// --------------------------------------------------

export default function AdminReportDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <p className="p-10 text-center text-sm text-zinc-500">
          Loading complete ATS report...
        </p>
      }
    >
      <ReportContent params={params} />
    </Suspense>
  );
}
