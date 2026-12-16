import type { ReactNode } from "react";

import type {
  ServiceAnalytics,
  MarketPaymentAnalytics,
} from "@/lib/admin/service-analytics";

import { formatMetric } from "@/lib/admin/metrics";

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
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-bold text-zinc-900">
          {title}
        </h3>

        {action}
      </header>

      <div className="mt-4">
        {children}
      </div>
    </article>
  );
}

function Metric({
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

      <span className="text-right text-sm font-semibold tabular-nums text-zinc-900">
        {typeof value === "number"
          ? formatMetric(value)
          : value}
      </span>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  description,
}: {
  label: string;
  value: number | string;
  description?: string;
}) {
  return (
    <article className="min-w-0 rounded-xl border border-zinc-200 bg-white p-4">
      <p className="text-sm font-medium text-zinc-500">
        {label}
      </p>

      <p className="mt-2 break-words text-2xl font-extrabold text-zinc-900">
        {typeof value === "number"
          ? formatMetric(value)
          : value}
      </p>

      {description && (
        <p className="mt-2 text-xs leading-relaxed text-zinc-500">
          {description}
        </p>
      )}
    </article>
  );
}

function ReviewItem({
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
          (value > 0
            ? "bg-amber-50 text-amber-800"
            : "bg-zinc-100 text-zinc-600")
        }
      >
        {formatMetric(value)}
      </span>
    </div>
  );
}

function money(
  amount: number,
  currency: "INR" | "AED"
): string {
  if (
    !Number.isSafeInteger(amount) ||
    amount < 0
  ) {
    return "Unavailable";
  }

  return new Intl.NumberFormat(
    currency === "INR" ? "en-IN" : "en-AE",
    {
      style: "currency",
      currency,
      currencyDisplay:
        currency === "INR" ? "symbol" : "code",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  ).format(amount / 100);
}

function PaymentMarket({
  title,
  currency,
  data,
}: {
  title: string;
  currency: "INR" | "AED";
  data: MarketPaymentAnalytics;
}) {
  return (
    <Panel title={title}>
      <div className="rounded-lg bg-zinc-50 p-4">
        <p className="text-xs font-medium text-zinc-500">
          Gross recorded live payments
        </p>

        <p className="mt-2 break-words text-2xl font-extrabold text-zinc-900">
          {money(
            data.liveAmountMinor,
            currency
          )}
        </p>

        <p className="mt-1 text-xs text-zinc-500">
          {formatMetric(data.liveOrders)}
          {" "}recorded live paid orders
        </p>
      </div>

      <div className="mt-4">
        <p className="text-xs font-bold uppercase tracking-wide text-zinc-500">
          Payment options · all environments
        </p>

        <Metric
          label="All recorded paid orders"
          value={data.paidOrders}
        />

        <Metric
          label="All recorded payments"
          value={money(
            data.recordedAmountMinor,
            currency
          )}
        />

        <Metric
          label="Prepaid orders"
          value={data.prepaidOrders}
        />

        <Metric
          label="Prepaid payments"
          value={money(
            data.prepaidAmountMinor,
            currency
          )}
        />

        <Metric
          label="Pay-after orders"
          value={data.payAfterOrders}
        />

        <Metric
          label="Pay-after payments"
          value={money(
            data.payAfterAmountMinor,
            currency
          )}
        />
      </div>

      <div className="mt-5 border-t border-zinc-200 pt-4">
        <p className="text-xs font-bold uppercase tracking-wide text-zinc-500">
          Pending payments
        </p>

        <Metric
          label="Unpaid pending orders"
          value={data.pendingOrders}
        />

        <Metric
          label="Pending order amount"
          value={money(
            data.pendingAmountMinor,
            currency
          )}
        />

        <p className="mt-2 text-xs text-zinc-500">
          Pending amounts are not recorded payments
          or recognized revenue.
        </p>
      </div>

      <div className="mt-5 border-t border-zinc-200 pt-4">
        <p className="text-xs font-bold uppercase tracking-wide text-zinc-500">
          Payment environment
        </p>

        <Metric
          label="Live orders"
          value={data.liveOrders}
        />

        <Metric
          label="Live payments"
          value={money(
            data.liveAmountMinor,
            currency
          )}
        />

        <Metric
          label="Sandbox orders"
          value={data.sandboxOrders}
        />

        <Metric
          label="Sandbox payments"
          value={money(
            data.sandboxAmountMinor,
            currency
          )}
        />

        <Metric
          label="Development orders"
          value={data.developmentOrders}
        />

        <Metric
          label="Development payments"
          value={money(
            data.developmentAmountMinor,
            currency
          )}
        />

        <Metric
          label="Unclassified orders"
          value={data.unclassifiedOrders}
        />

        <Metric
          label="Unclassified payments"
          value={money(
            data.unclassifiedAmountMinor,
            currency
          )}
        />
      </div>
    </Panel>
  );
}

function FunnelRow({
  label,
  value,
  total,
}: {
  label: string;
  value: number;
  total: number;
}) {
  const share =
    total > 0
      ? Math.min(
          100,
          Math.max(0, (value / total) * 100)
        )
      : 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-zinc-600">
          {label}
        </span>

        <span className="text-sm font-bold tabular-nums text-zinc-900">
          {formatMetric(value)}
        </span>
      </div>

      <div
        className="h-2 overflow-hidden rounded-full bg-zinc-100"
        aria-hidden="true"
      >
        <div
          className="h-full rounded-full bg-purple-500"
          style={{
            width: `${share}%`,
          }}
        />
      </div>
    </div>
  );
}

export default function AdminServiceAnalytics({
  data,
}: {
  data: ServiceAnalytics;
}) {
  const {
    payments,
    requests,
    delivery,
    review,
  } = data;

  const timestamp = new Date(data.generatedAt);

  const generatedAt = Number.isFinite(
    timestamp.getTime()
  )
    ? new Intl.DateTimeFormat("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }).format(timestamp) + " UTC"
    : "Unavailable";

  return (
    <section
      aria-label="Service and payment analytics"
      className="space-y-5"
    >
      <header>
        <p className="section-label">
          BUSINESS ANALYTICS
        </p>

        <h2 className="mt-2 text-xl font-extrabold text-zinc-900">
          Resume services and payments
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-zinc-500">
          Monitor service requests, recorded payments,
          checkout activity and WhatsApp deliveries.
        </p>
      </header>

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <p className="text-sm font-bold text-amber-900">
          Payment reporting notice
        </p>

        <p className="mt-2 text-xs leading-relaxed text-amber-800">
          Live payment totals use the stored payment
          mode and consistent gateway identifiers.
          Sandbox, development and unclassified payments
          are excluded from live totals. Recorded live
          payments are not independently verified bank
          settlements, net earnings or accounting revenue.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryCard
          label="Service requests"
          value={requests.total}
          description="Retained pay-after requests"
        />

        <SummaryCard
          label="Recorded paid orders"
          value={payments.recordedPaidOrders}
          description="All supported payment environments"
        />

        <SummaryCard
          label="Paid service conversions"
          value={requests.paidConversions}
          description="Consistent linked payment records"
        />

        <SummaryCard
          label="Awaiting WhatsApp delivery"
          value={delivery.awaitingDelivery}
          description="Eligible paid service orders"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <PaymentMarket
          title="India payments · INR"
          currency="INR"
          data={payments.india}
        />

        <PaymentMarket
          title="UAE payments · AED"
          currency="AED"
          data={payments.uae}
        />
      </div>

      <Panel
        title="Payment record classification"
        action={
          <a
            href="/admin/orders"
            className="text-xs font-semibold text-primary hover:underline"
          >
            Manage orders →
          </a>
        }
      >
        <Metric
          label="Recorded paid orders"
          value={payments.recordedPaidOrders}
        />

        <Metric
          label="Gateway-associated records"
          value={payments.gatewayAssociatedOrders}
        />

        <Metric
          label="Recorded live payment records"
          value={payments.liveOrders}
        />

        <Metric
          label="Identifiable sandbox records"
          value={payments.sandboxOrders}
        />

        <Metric
          label="Development records"
          value={payments.developmentOrders}
        />

        <Metric
          label="Environment unclassified"
          value={payments.unclassifiedOrders}
        />

        <p className="mt-4 text-xs leading-relaxed text-zinc-500">
          Gateway association is based on stored payment
          identifiers and recorded payment timestamps.
          It is not independent gateway verification.
          Gateway-associated records can overlap with
          the environment categories.
        </p>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Service request pipeline"
          action={
            <a
              href="/admin/service-requests"
              className="text-xs font-semibold text-primary hover:underline"
            >
              Manage requests →
            </a>
          }
        >
          <Metric
            label="New requests"
            value={requests.requested}
          />

          <Metric
            label="Contacted"
            value={requests.contacted}
          />

          <Metric
            label="In progress"
            value={requests.inProgress}
          />

          <Metric
            label="Resume ready"
            value={requests.resumeReady}
          />

          <Metric
            label="Awaiting payment"
            value={requests.awaitingPayment}
          />

          <Metric
            label="Marked converted"
            value={requests.converted}
          />

          <Metric
            label="Cancelled"
            value={requests.cancelled}
          />

          <Metric
            label="Total retained requests"
            value={requests.total}
          />
        </Panel>

        <Panel title="Pay-after conversion">
          <div className="space-y-5">
            <FunnelRow
              label="Total requests"
              value={requests.total}
              total={requests.total}
            />

            <FunnelRow
              label="Confirmed customer contacts"
              value={requests.confirmedContacts}
              total={requests.total}
            />

            <FunnelRow
              label="Consistent paid conversions"
              value={requests.paidConversions}
              total={requests.total}
            />
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-zinc-50 p-3">
              <p className="text-xs text-zinc-500">
                Contact rate
              </p>

              <p className="mt-2 text-xl font-bold text-zinc-900">
                {formatMetric(
                  requests.contactRate,
                  "%"
                )}
              </p>
            </div>

            <div className="rounded-lg bg-zinc-50 p-3">
              <p className="text-xs text-zinc-500">
                Paid conversion rate
              </p>

              <p className="mt-2 text-xl font-bold text-zinc-900">
                {formatMetric(
                  requests.paidConversionRate,
                  "%"
                )}
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-zinc-500">
            Both rates use total retained pay-after
            requests, including cancelled requests,
            as their denominator.
          </p>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="WhatsApp resume delivery"
          action={
            <a
              href="/admin/orders"
              className="text-xs font-semibold text-primary hover:underline"
            >
              View orders →
            </a>
          }
        >
          <Metric
            label="Paid WhatsApp workflow orders"
            value={delivery.paidWhatsAppOrders}
          />

          <Metric
            label="Completed deliveries"
            value={delivery.completed}
          />

          <Metric
            label="Awaiting delivery"
            value={delivery.awaitingDelivery}
          />

          <Metric
            label="Delivery records requiring review"
            value={delivery.requiresReview}
          />

          <p className="mt-4 text-xs leading-relaxed text-zinc-500">
            Delivery completion is recorded manually
            by executives after sending the resume.
            Legacy email and file delivery workflows
            are excluded.
          </p>
        </Panel>

        <Panel title="Checkout and payment review">
          <div className="space-y-2">
            <ReviewItem
              label="Checkout creation in progress"
              value={review.checkoutCreating}
            />

            <ReviewItem
              label="Checkout stalled over 15 minutes"
              value={review.stalledCheckout}
            />

            <ReviewItem
              label="Checkout requires review"
              value={review.checkoutReviewRequired}
            />

            <ReviewItem
              label="Paid order conversion mismatch"
              value={review.paymentConversionMismatch}
            />

            <ReviewItem
              label="Converted without recorded payment"
              value={review.convertedWithoutPayment}
            />

            <ReviewItem
              label="Delivery records requiring review"
              value={delivery.requiresReview}
            />
          </div>

          <p className="mt-4 text-xs leading-relaxed text-zinc-500">
            Review categories may overlap.
            Do not add these counts together as
            unique affected orders. A stalled checkout
            does not establish payment failure.
          </p>
        </Panel>
      </div>

      <footer className="border-t border-zinc-200 pt-4 text-xs leading-relaxed text-zinc-500">
        <p>
          Service analytics updated: {generatedAt}
        </p>

        <p className="mt-2">
          Financial totals include retained anonymized
          payment records. Operational statistics exclude
          privacy-deleted records. INR and AED amounts
          are never combined.
        </p>
      </footer>
    </section>
  );
}