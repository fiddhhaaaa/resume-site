
import type { ReactNode } from "react";

import AdminServiceAnalytics from "@/components/AdminServiceAnalytics";

import type {
  AdminAnalytics as Analytics,
} from "@/lib/admin/types";

import {
  formatMetric,
  percentage,
} from "@/lib/admin/metrics";

// --------------------------------------------------
// Reusable components
// --------------------------------------------------

function MetricCard({
  label,
  value,
  description,
}: {
  label: string;
  value: string;
  description?: string;
}) {
  return (
    <article className="rounded-xl border border-zinc-200 bg-white p-4 sm:p-5">

      <p className="text-sm font-medium text-zinc-500">
        {label}
      </p>

      <p className="mt-2 break-words text-2xl font-extrabold tracking-tight text-zinc-900 sm:text-3xl">
        {value}
      </p>

      {description && (
        <p className="mt-1 text-xs text-zinc-500">
          {description}
        </p>
      )}

    </article>
  );
}

function Panel({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <article className="min-w-0 rounded-xl border border-zinc-200 bg-white p-5">

      <header className="flex flex-wrap items-center justify-between gap-2">

        <h2 className="text-base font-bold text-zinc-900">
          {title}
        </h2>

        {action}

      </header>

      <div className="mt-4">
        {children}
      </div>

    </article>
  );
}

function MetricRow({
  label,
  value,
}: {
  label: string;
  value: number | string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-zinc-100 py-2.5 last:border-0">

      <span className="text-sm text-zinc-600">
        {label}
      </span>

      <span className="shrink-0 text-right text-sm font-semibold tabular-nums text-zinc-900">
        {typeof value === "number"
          ? formatMetric(value)
          : value}
      </span>

    </div>
  );
}

function DistributionRow({
  label,
  value,
  total,
  color = "bg-purple-500",
}: {
  label: string;
  value: number;
  total: number;
  color?: string;
}) {
  const share = percentage(value, total);

  return (
    <div className="space-y-1.5">

      <div className="flex items-center justify-between gap-3">

        <span className="text-sm text-zinc-600">
          {label}
        </span>

        <span className="shrink-0 text-sm font-semibold tabular-nums text-zinc-900">

          {formatMetric(value)}

          <span className="ml-2 text-xs font-normal text-zinc-500">
            {share === null
              ? "N/A"
              : formatMetric(share, "%")}
          </span>

        </span>

      </div>

      <div
        className="h-2 overflow-hidden rounded-full bg-zinc-100"
        aria-hidden="true"
      >

        <div
          className={
            "h-full rounded-full " + color
          }
          style={{
            width: `${share ?? 0}%`,
          }}
        />

      </div>

    </div>
  );
}

function RateCard({
  label,
  value,
}: {
  label: string;
  value: number | null;
}) {
  return (
    <div className="min-w-0 rounded-lg bg-zinc-50 p-3">

      <p className="text-xs text-zinc-500">
        {label}
      </p>

      <p className="mt-1 break-words text-lg font-bold text-zinc-900">
        {formatMetric(value, "%")}
      </p>

    </div>
  );
}

function PendingItem({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-zinc-100 p-3">

      <span className="text-sm font-medium text-zinc-700">
        {label}
      </span>

      <span
        className={
          "rounded-md px-3 py-1 text-sm font-bold tabular-nums " +
          (
            value > 0
              ? "bg-amber-50 text-amber-700"
              : "bg-zinc-100 text-zinc-600"
          )
        }
      >
        {formatMetric(value)}
      </span>

    </div>
  );
}

// --------------------------------------------------
// Currency formatting
// --------------------------------------------------

function formatPaymentAmount(
  amountMinor: number,
  currency: "INR" | "AED"
): string {
  if (
    !Number.isSafeInteger(amountMinor) ||
    amountMinor < 0
  ) {
    return "Unavailable";
  }

  return new Intl.NumberFormat(
    currency === "INR"
      ? "en-IN"
      : "en-AE",
    {
      style: "currency",
      currency,
      currencyDisplay:
        currency === "INR"
          ? "symbol"
          : "code",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  ).format(amountMinor / 100);
}

// --------------------------------------------------
// Timestamp formatting
// --------------------------------------------------

function formatGeneratedAt(
  value: string
): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unavailable";
  }

  return new Intl.DateTimeFormat(
    "en-GB",
    {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "UTC",
      timeZoneName: "short",
    }
  ).format(date);
}

// --------------------------------------------------
// Main dashboard
// --------------------------------------------------

export default function AdminAnalytics({
  data,
}: {
  data: Analytics;
}) {
  const {
    reports,
    whatsapp,
    customers,
    payments,
    quality,
    career,
    market,
    occupational,
    integrity,
  } = data;

  const pendingReportActions =
    whatsapp.awaitingContact +
    whatsapp.awaitingReportDelivery;

  return (
    <section className="mt-6 space-y-5">

      {/* ==========================================
          1. Key business metrics
          ========================================== */}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">

        <MetricCard
          label="Active ATS reports"
          value={formatMetric(reports.active)}
          description={
            `${formatMetric(reports.last24Hours)} from last 24 hours`
          }
        />

        <MetricCard
          label="WhatsApp requests"
          value={formatMetric(
            whatsapp.requests
          )}
          description={
            `${formatMetric(whatsapp.requestRate, "%")} request rate`
          }
        />

        <MetricCard
          label="Reports sent"
          value={formatMetric(
            whatsapp.reportsSent
          )}
          description="Executive-confirmed delivery"
        />

        <MetricCard
          label="Recorded paid orders"
          value={formatMetric(
            payments.paidOrders
          )}
          description="Includes any test payments"
        />

      </div>

      {/* ==========================================
          2. Pending actions and conversion
          ========================================== */}

      <div className="grid gap-4 lg:grid-cols-2">

        <Panel
          title="Pending report actions"
          action={
            <a
              href="/admin/reports"
              className="text-xs font-semibold text-primary hover:underline"
            >
              Manage reports →
            </a>
          }
        >

          <div className="space-y-2">

            <PendingItem
              label="Awaiting customer contact"
              value={whatsapp.awaitingContact}
            />

            <PendingItem
              label="Awaiting report delivery"
              value={
                whatsapp.awaitingReportDelivery
              }
            />

          </div>

          {pendingReportActions === 0 ? (
            <p className="mt-4 text-xs font-medium text-green-700">
              No pending report actions.
            </p>
          ) : (
            <p className="mt-4 text-xs font-medium text-amber-700">
              {formatMetric(pendingReportActions)}
              {" "}report actions require attention.
            </p>
          )}

          <div className="mt-4 border-t border-zinc-100 pt-2">

            <MetricRow
              label="Unique linked customers"
              value={whatsapp.uniqueCustomers}
            />

            <MetricRow
              label="Closed requests"
              value={whatsapp.closedRequests}
            />

          </div>

        </Panel>

        <Panel title="Customer conversion">

          <div className="space-y-4">

            <DistributionRow
              label="WhatsApp requests"
              value={whatsapp.requests}
              total={whatsapp.requests}
            />

            <DistributionRow
              label="Confirmed contacts"
              value={whatsapp.confirmedContacts}
              total={whatsapp.requests}
              color="bg-indigo-500"
            />

            <DistributionRow
              label="Reports sent"
              value={whatsapp.reportsSent}
              total={whatsapp.requests}
              color="bg-blue-500"
            />

            <DistributionRow
              label="Paid conversions"
              value={whatsapp.paidConversions}
              total={whatsapp.requests}
              color="bg-green-500"
            />

          </div>

          <div className="mt-5 grid grid-cols-3 gap-2">

            <RateCard
              label="Contact rate"
              value={whatsapp.contactRate}
            />

            <RateCard
              label="Delivery rate"
              value={whatsapp.deliveryRate}
            />

            <RateCard
              label="Paid conversion"
              value={whatsapp.paidConversionRate}
            />

          </div>

          <p className="mt-3 text-xs leading-relaxed text-zinc-500">
            Bars show shares of report requests.
            Contact and delivery are manually
            confirmed. Paid conversions require
            linked paid orders and may occur
            before report delivery.
          </p>

        </Panel>

      </div>

      {/* ==========================================
          3. Payment and customer insights
          ========================================== */}

      <div className="grid gap-4 lg:grid-cols-2">

        <Panel
          title="Recorded payments"
          action={
            <a
              href="/admin/orders"
              className="text-xs font-semibold text-primary hover:underline"
            >
              Manage orders →
            </a>
          }
        >

          <div className="grid grid-cols-2 gap-3">

            <div className="min-w-0 rounded-lg bg-zinc-50 p-4">

              <p className="text-xs font-medium text-zinc-500">
                India · INR
              </p>

              <p className="mt-2 break-words text-xl font-extrabold text-zinc-900 sm:text-2xl">
                {formatPaymentAmount(
                  payments.india.amountMinor,
                  "INR"
                )}
              </p>

              <p className="mt-1 text-xs text-zinc-500">
                {formatMetric(
                  payments.india.paidOrders
                )}
                {" "}paid orders
              </p>

            </div>

            <div className="min-w-0 rounded-lg bg-zinc-50 p-4">

              <p className="text-xs font-medium text-zinc-500">
                UAE · AED
              </p>

              <p className="mt-2 break-words text-xl font-extrabold text-zinc-900 sm:text-2xl">
                {formatPaymentAmount(
                  payments.uae.amountMinor,
                  "AED"
                )}
              </p>

              <p className="mt-1 text-xs text-zinc-500">
                {formatMetric(
                  payments.uae.paidOrders
                )}
                {" "}paid orders
              </p>

            </div>

          </div>

          <p className="mt-4 text-xs leading-relaxed text-zinc-500">
            Gross recorded payments may include
            sandbox or development transactions.
            Refunds, fees and bank settlements
            are not reconciled.
          </p>

        </Panel>

        <Panel title="Customer insights">

          <MetricRow
            label="Total customer records"
            value={customers.total}
          />

          <MetricRow
            label="Confirmed WhatsApp contacts"
            value={customers.whatsappConfirmed}
          />

          <MetricRow
            label="India billing requests"
            value={whatsapp.billingIndia}
          />

          <MetricRow
            label="UAE billing requests"
            value={whatsapp.billingUae}
          />

          {whatsapp.billingUnknown > 0 && (
            <MetricRow
              label="Unknown billing country"
              value={whatsapp.billingUnknown}
            />
          )}

          <MetricRow
            label="Marketing consent"
            value={
              customers.whatsappMarketingConsent
            }
          />

          <p className="mt-3 text-xs leading-relaxed text-zinc-500">
            Customer records include legacy leads.
            Billing figures count active report
            requests, not unique customers.
          </p>

        </Panel>

      </div>

      {/* ==========================================
          4. Compact ATS overview
          ========================================== */}

      <AdminServiceAnalytics data={data.service} />

      <Panel title="ATS report overview">

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">

          <div>

            <p className="text-xs text-zinc-500">
              Average score
            </p>

            <p className="mt-1 text-xl font-bold text-zinc-900">
              {formatMetric(
                quality.averageScore,
                "/100"
              )}
            </p>

          </div>

          <div>

            <p className="text-xs text-zinc-500">
              Assessment coverage
            </p>

            <p className="mt-1 text-xl font-bold text-zinc-900">
              {formatMetric(
                quality.averageCoverage,
                "%"
              )}
            </p>

          </div>

          <div>

            <p className="text-xs text-zinc-500">
              Reports from last 7 days
            </p>

            <p className="mt-1 text-xl font-bold text-zinc-900">
              {formatMetric(reports.last7Days)}
            </p>

          </div>

          <div>

            <p className="text-xs text-zinc-500">
              Without WhatsApp request
            </p>

            <p className="mt-1 text-xl font-bold text-zinc-900">
              {formatMetric(
                reports.withoutWhatsAppRequest
              )}
            </p>

          </div>

        </div>

      </Panel>

      {/* ==========================================
          5. Advanced analytics
          Collapsed by default
          ========================================== */}

      <details className="group rounded-xl border border-zinc-200 bg-white">

        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 [&::-webkit-details-marker]:hidden">

          <div>

            <h2 className="text-base font-bold text-zinc-900">
              Advanced analytics
            </h2>

            <p className="mt-1 text-xs text-zinc-500">
              ATS quality, customer sources,
              career profiles and system assessments
            </p>

          </div>

          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="shrink-0 text-zinc-500 transition-transform group-open:rotate-180"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>

        </summary>

        <div className="space-y-4 border-t border-zinc-100 p-4 sm:p-5">

          {/* Quality and assessment */}

          <div className="grid gap-4 lg:grid-cols-2">

            <Panel title="Resume quality distribution">

              <div className="space-y-4">

                <DistributionRow
                  label="Strong (80–100)"
                  value={quality.strong}
                  total={quality.scored}
                  color="bg-green-500"
                />

                <DistributionRow
                  label="Needs work (60 to below 80)"
                  value={quality.fair}
                  total={quality.scored}
                  color="bg-amber-500"
                />

                <DistributionRow
                  label="Needs a lot of work (below 60)"
                  value={quality.poor}
                  total={quality.scored}
                  color="bg-red-500"
                />

              </div>

              <div className="mt-4">

                <MetricRow
                  label="Valid scores"
                  value={quality.scored}
                />

                <MetricRow
                  label="Unavailable scores"
                  value={quality.unavailable}
                />

              </div>

            </Panel>

            <Panel title="Quality assessment">

              <MetricRow
                label="Complete assessments"
                value={quality.complete}
              />

              <MetricRow
                label="Provisional assessments"
                value={quality.provisional}
              />

              <MetricRow
                label="Legacy reports"
                value={quality.legacy}
              />

              <MetricRow
                label="Structure passed"
                value={quality.structurePassed}
              />

              <MetricRow
                label="Structure failed"
                value={quality.structureFailed}
              />

              <MetricRow
                label="Structure unavailable"
                value={quality.structureUnavailable}
              />

            </Panel>

          </div>

          {/* Career and market */}

          <div className="grid gap-4 lg:grid-cols-2">

            <Panel title="Career level">

              <div className="space-y-4">

                <DistributionRow
                  label="Fresher"
                  value={career.fresher}
                  total={reports.active}
                />

                <DistributionRow
                  label="Experienced"
                  value={career.experienced}
                  total={reports.active}
                  color="bg-indigo-500"
                />

                <DistributionRow
                  label="Unknown"
                  value={career.unknown}
                  total={reports.active}
                  color="bg-zinc-400"
                />

              </div>

            </Panel>

            <Panel title="Target job market">

              <div className="space-y-4">

                <DistributionRow
                  label="India"
                  value={market.india}
                  total={reports.active}
                />

                <DistributionRow
                  label="UAE"
                  value={market.uae}
                  total={reports.active}
                  color="bg-indigo-500"
                />

                <DistributionRow
                  label="Unknown"
                  value={market.unknown}
                  total={reports.active}
                  color="bg-zinc-400"
                />

              </div>

              <p className="mt-3 text-xs text-zinc-500">
                Target job market is independent
                of billing country.
              </p>

            </Panel>

          </div>

          {/* Customer acquisition */}

          <div className="grid gap-4 lg:grid-cols-2">

            <Panel title="Customer acquisition">

              <div className="space-y-4">

                <DistributionRow
                  label="Free ATS checker"
                  value={customers.freeAtsCustomers}
                  total={customers.total}
                />

                <DistributionRow
                  label="Direct prepaid"
                  value={
                    customers.directPrepaidCustomers
                  }
                  total={customers.total}
                  color="bg-green-500"
                />

                <DistributionRow
                  label="Direct pay-after"
                  value={
                    customers.directPayAfterCustomers
                  }
                  total={customers.total}
                  color="bg-blue-500"
                />

                <DistributionRow
                  label="Legacy, manual and other"
                  value={customers.otherCustomers}
                  total={customers.total}
                  color="bg-zinc-400"
                />

              </div>

            </Panel>

            <Panel title="Customer contact coverage">

              <MetricRow
                label="With saved phone number"
                value={customers.withWhatsAppNumber}
              />

              <MetricRow
                label="Without saved phone number"
                value={
                  customers.total -
                  customers.withWhatsAppNumber
                }
              />

              <MetricRow
                label="WhatsApp contact confirmed"
                value={customers.whatsappConfirmed}
              />

              <MetricRow
                label="Marketing consent"
                value={
                  customers.whatsappMarketingConsent
                }
              />

              <MetricRow
                label="Without marketing consent"
                value={
                  customers.total -
                  customers.whatsappMarketingConsent
                }
              />

              <p className="mt-3 text-xs leading-relaxed text-zinc-500">
                Manual contact confirmation is not
                OTP verification. Report requests
                do not grant marketing consent.
              </p>

            </Panel>

          </div>

          {/* Occupational and integrity */}

          <div className="grid gap-4 lg:grid-cols-2">

            <Panel title="Occupational analysis">

              <MetricRow
                label="Completed"
                value={occupational.completed}
              />

              <MetricRow
                label="Role uncertain"
                value={occupational.uncertain}
              />

              <MetricRow
                label="Unavailable"
                value={occupational.unavailable}
              />

              <p className="mt-3 text-xs leading-relaxed text-zinc-500">
                Role uncertainty is a subset of
                completed analyses. Overall
                occupational relevance scoring
                remains unavailable until calibration.
              </p>

            </Panel>

            <Panel title="Integrity assessment">

              <MetricRow
                label="Complete"
                value={integrity.complete}
              />

              <MetricRow
                label="Partial"
                value={integrity.partial}
              />

              <MetricRow
                label="Unavailable"
                value={integrity.unavailable}
              />

              <p className="mt-3 text-xs leading-relaxed text-zinc-500">
                Assessment coverage does not
                establish whether candidate claims
                are genuine or fraudulent.
              </p>

            </Panel>

          </div>

          {/* Historical and operational details */}

          <Panel title="Additional report statistics">

            <MetricRow
              label="Active reports from last 24 hours"
              value={reports.last24Hours}
            />

            <MetricRow
              label="Active reports from last 7 days"
              value={reports.last7Days}
            />

            <MetricRow
              label="Expired reports awaiting cleanup"
              value={reports.expired}
            />

            <MetricRow
              label="Legacy emailed reports"
              value={reports.legacyEmailed}
            />

            <MetricRow
              label="WhatsApp redirect attempts"
              value={whatsapp.redirectAttempts}
            />

            <MetricRow
              label="WhatsApp request rate"
              value={formatMetric(
                whatsapp.requestRate,
                "%"
              )}
            />

            <p className="mt-3 text-xs leading-relaxed text-zinc-500">
              Redirect attempts are not confirmed
              messages. Legacy email activity is
              excluded from WhatsApp conversions.
            </p>

          </Panel>

        </div>

      </details>

      {/* ==========================================
          6. Dashboard footer
          ========================================== */}

      <footer className="space-y-1 border-t border-zinc-200 py-4 text-xs leading-relaxed text-zinc-500">

        <p>

          Last updated:{" "}

          <time dateTime={data.generatedAt}>
            {formatGeneratedAt(data.generatedAt)}
          </time>

        </p>

        <p>
          Report and conversion statistics cover
          active retained reports, not lifetime
          activity. Customer and payment records
          may cover different periods.
        </p>

      </footer>

    </section>
  );
}
