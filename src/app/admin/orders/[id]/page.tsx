import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { assertAdmin } from "@/lib/admin-guard";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/pricing";

import AdminOrderActions from "@/components/AdminOrderActions";
import AdminWhatsAppDelivery from "@/components/AdminWhatsAppDelivery";

export const metadata: Metadata = {
  title: "Order details",
  robots: {
    index: false,
    follow: false,
  },
  referrer: "no-referrer",
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RESUME_DOWNLOAD_STATUSES = [
  "submitted",
  "in_progress",
  "delivered",
];

type OrderRow = {
  id: string;
  public_reference: string;
  name: string;
  email: string | null;
  phone_number: string | null;
  country: string;
  currency: string;
  amount: number;
  provider: string;
  payment_mode: string | null;
  provider_order_id: string | null;
  provider_ref: string | null;
  status: string;
  source: string;
  payment_option: string;
  details: unknown;
  resume_name: string | null;
  resume_type: string | null;
  delivery_name: string | null;
  delivery_type: string | null;
  has_resume: boolean;
  has_delivery: boolean;
  created_at: Date | string;
  terms_accepted_at: Date | string | null;
  paid_at: Date | string | null;
  submitted_at: Date | string | null;
  delivered_at: Date | string | null;
  whatsapp_contacted_at: Date | string | null;
  whatsapp_delivered_at: Date | string | null;
  is_deleted: boolean;
  whatsapp_delivery_eligible: boolean;
};

type PaymentRecordState =
  | "awaiting_payment"
  | "recorded"
  | "review_required";

function getPaymentRecordState(
  order: OrderRow
): PaymentRecordState {
  const hasTimestamp =
    order.paid_at !== null;

  const hasReference =
    order.provider_ref !== null;

  if (
    order.status === "pending" &&
    !hasTimestamp &&
    !hasReference
  ) {
    return "awaiting_payment";
  }

  if (order.payment_option !== "pay_after") {
    return hasTimestamp
      ? "recorded"
      : "review_required";
  }

  const validTimestamp =
    hasTimestamp &&
    Number.isFinite(
      new Date(order.paid_at!).getTime()
    );

  const validStatus =
    ["paid", "in_progress", "delivered"].includes(
      order.status
    );

  const validRazorpay =
    order.country === "IN" &&
    order.currency === "INR" &&
    order.provider === "razorpay" &&
    (
        (
          order.payment_mode === "test" ||
          order.payment_mode === "live"
        ) &&
        /^order_[A-Za-z0-9]{1,64}$/.test(
          order.provider_order_id ?? ""
        )
      ) &&
    /^pay_[A-Za-z0-9]+$/.test(
      order.provider_ref ?? ""
    );

  const validStripe =
    order.country === "AE" &&
    order.currency === "AED" &&
    order.provider === "stripe" &&
    (
        (
          order.payment_mode === "test" &&
          /^cs_test_[A-Za-z0-9]{1,256}$/.test(
            order.provider_order_id ?? ""
          )
        ) ||
        (
          order.payment_mode === "live" &&
          /^cs_live_[A-Za-z0-9]{1,256}$/.test(
            order.provider_order_id ?? ""
          )
        )
      ) &&
    /^pi_[A-Za-z0-9]+$/.test(
      order.provider_ref ?? ""
    );

  if (
    !validTimestamp ||
    !validStatus ||
    !Number.isSafeInteger(order.amount) ||
    order.amount <= 0 ||
    !order.terms_accepted_at ||
    (!validRazorpay && !validStripe)
  ) {
    return "review_required";
  }

  return "recorded";
}

function paymentRecordLabel(
  state: PaymentRecordState
): string {
  switch (state) {
    case "recorded":
      return "Payment recorded";

    case "awaiting_payment":
      return "Awaiting payment";

    default:
      return "Review required";
  }
}

function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    pending: "Pending payment",
    paid: "Paid",
    submitted: "Submitted",
    in_progress: "In progress",
    delivered: "Delivered",
    deleted: "Privacy deleted",
  };

  return labels[status] ?? status;
}

function statusClass(status: string): string {
  switch (status) {
    case "pending":
      return "bg-amber-100 text-amber-800";
    case "paid":
      return "bg-green-100 text-green-800";
    case "submitted":
      return "bg-blue-100 text-blue-800";
    case "in_progress":
      return "bg-purple-100 text-purple-800";
    case "delivered":
      return "bg-emerald-100 text-emerald-800";
    default:
      return "bg-zinc-100 text-zinc-700";
  }
}

function countryLabel(country: string): string {
  if (country === "IN") return "India";
  if (country === "AE") return "UAE";
  return country;
}

function paymentLabel(option: string): string {
  if (option === "prepaid") return "Prepaid";
  if (option === "pay_after") return "Pay after";
  return option;
}

function sourceLabel(source: string): string {
  const labels: Record<string, string> = {
    legacy: "Legacy",
    direct: "Direct purchase",
    free_ats: "ATS report conversion",
    manual: "Manual order",
  };

  return labels[source] ?? source;
}

function formatDate(
  value: Date | string | null
): string {
  if (!value) return "Not recorded";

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

function getDetails(
  value: unknown
): Record<string, unknown> {
  if (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  ) {
    return value as Record<string, unknown>;
  }

  return {};
}

function detailText(value: unknown): string {
  return typeof value === "string" && value.trim()
    ? value
    : "Not provided";
}

function Detail({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-sm font-medium text-zinc-500">
        {label}
      </dt>

      <dd
        className={
          "mt-1 whitespace-pre-wrap break-words text-sm text-zinc-900 " +
          (mono ? "font-mono" : "font-semibold")
        }
      >
        {value}
      </dd>
    </div>
  );
}

function AdminNavigation() {
  const links = [
    { href: "/admin", label: "Overview" },
    { href: "/admin/orders", label: "Orders" },
    { href: "/admin/reports", label: "Reports" },
    { href: "/admin/service-requests", label: "Service Requests" },
    { href: "/admin/system", label: "System" },
    { href: "/admin/privacy", label: "Privacy" },
  ];

  return (
    <nav
      aria-label="Admin navigation"
      className="mt-6 flex flex-wrap gap-3"
    >
      {links.map((link) => (
        <a
          key={link.href}
          href={link.href}
          className="btn-secondary inline-flex"
        >
          {link.label}
        </a>
      ))}
    </nav>
  );
}

function PaymentInformation({
  order,
}: {
  order: OrderRow;
}) {
  return (
    <section className="premium-card p-6">
      <h2 className="text-lg font-bold text-zinc-900">
        Payment information
      </h2>

      <dl className="mt-5 grid gap-5 sm:grid-cols-2">
        <Detail
          label="Order amount"
          value={formatMoney(order.currency, order.amount)}
        />

        <Detail
          label="Currency"
          value={order.currency}
        />

        <Detail
          label="Billing country"
          value={countryLabel(order.country)}
        />

        <Detail
          label="Payment option"
          value={paymentLabel(order.payment_option)}
        />

        <Detail
          label="Payment provider"
          value={order.provider}
        />

        <Detail
          label="Payment status"
          value={paymentRecordLabel(
            getPaymentRecordState(order)
          )}
        />

        <Detail
          label="Provider order ID"
          value={order.provider_order_id ?? "Not recorded"}
          mono
        />

        <Detail
          label="Provider payment reference"
          value={order.provider_ref ?? "Not recorded"}
          mono
        />

        <Detail
          label="Payment recorded at"
          value={formatDate(order.paid_at)}
        />
      </dl>

      <p className="mt-6 text-xs leading-relaxed text-zinc-500">
        Recorded payments may include sandbox or
        development transactions. This record does not
        independently confirm bank settlement or
        refund status.
      </p>
    </section>
  );
}

function PrivacyDeletedRecord({
  order,
}: {
  order: OrderRow;
}) {
  return (
    <>
      <section className="mt-6 rounded-xl border border-zinc-200 bg-zinc-50 p-6">
        <h2 className="font-bold text-zinc-900">
          Privacy-deleted customer
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-zinc-600">
          Customer information has been removed.
          Resume processing, customer communication,
          file downloads and delivery actions are
          unavailable for this record.
        </p>

        <p className="mt-3 text-sm text-zinc-600">
          Payment references and necessary order records
          are retained for financial reconciliation and
          legitimate record-keeping purposes.
        </p>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="premium-card p-6">
          <h2 className="text-lg font-bold text-zinc-900">
            Retained order information
          </h2>

          <dl className="mt-5 grid gap-5">
            <Detail
              label="Public reference"
              value={order.public_reference}
              mono
            />

            <Detail
              label="Internal order ID"
              value={order.id}
              mono
            />

            <Detail
              label="Order created"
              value={formatDate(order.created_at)}
            />

            <Detail
              label="Record status"
              value="Privacy deleted"
            />

            <Detail
              label="Customer information"
              value="Removed"
            />
          </dl>
        </section>

        <PaymentInformation order={order} />
      </div>
    </>
  );
}

function CustomerInformation({
  order,
}: {
  order: OrderRow;
}) {
  return (
    <section className="premium-card p-6">
      <h2 className="text-lg font-bold text-zinc-900">
        Customer information
      </h2>

      <dl className="mt-5 grid gap-5 sm:grid-cols-2">
        <Detail
          label="Customer name"
          value={order.name}
        />

        <Detail
          label="WhatsApp number"
          value={order.phone_number ?? "Not provided"}
        />

        <Detail
          label="Email"
          value={order.email ?? "Not provided"}
        />

        <Detail
          label="Billing country"
          value={countryLabel(order.country)}
        />

        <Detail
          label="Order source"
          value={sourceLabel(order.source)}
        />

        <Detail
          label="Payment option"
          value={paymentLabel(order.payment_option)}
        />

        <Detail
          label="Public order reference"
          value={order.public_reference}
          mono
        />

        <Detail
          label="Internal order ID"
          value={order.id}
          mono
        />
      </dl>

      <p className="mt-5 text-xs leading-relaxed text-zinc-500">
        A submitted WhatsApp number does not establish
        customer identity or consent to marketing.
      </p>
    </section>
  );
}

function WhatsAppInformation({
  order,
}: {
  order: OrderRow;
}) {
  const validPhone =
    order.phone_number !== null &&
    /^\+[1-9]\d{7,14}$/.test(order.phone_number);

  const whatsappUrl =
    validPhone && order.phone_number
      ? `https://wa.me/${order.phone_number.slice(1)}`
      : null;

  return (
    <section className="premium-card mt-6 p-6">
      <h2 className="text-lg font-bold text-zinc-900">
        WhatsApp communication
      </h2>

      <dl className="mt-5 grid gap-5 sm:grid-cols-3">
        <Detail
          label="WhatsApp number"
          value={order.phone_number ?? "Not provided"}
        />

        <Detail
          label="Contact recorded"
          value={formatDate(order.whatsapp_contacted_at)}
        />

        <Detail
          label="Delivery recorded"
          value={formatDate(order.whatsapp_delivered_at)}
        />
      </dl>

      {whatsappUrl &&
        order.paid_at &&
        order.payment_option !== "pay_after" && (
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-5 inline-flex rounded-lg bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700"
        >
          Open WhatsApp
        </a>
      )}

      <p className="mt-4 text-xs leading-relaxed text-zinc-500">
        Opening WhatsApp does not confirm that a message
        was sent or received. Verify the recipient before
        sharing customer documents.
        {order.payment_option === "pay_after" &&
          " Use the dedicated final delivery section below for pay-after resume delivery."}
      </p>
    </section>
  );
}

function ResumeRequirements({
  order,
}: {
  order: OrderRow;
}) {
  const details = getDetails(order.details);

  const level =
    details.level === "fresher"
      ? "Fresher"
      : details.level === "experienced"
        ? "Experienced"
        : detailText(details.level);

  const market =
    typeof details.market === "string"
      ? countryLabel(details.market)
      : "Not provided";

  const submissionConfirmed =
    order.submitted_at !== null &&
    order.details !== null;

  return (
    <section className="premium-card mt-6 p-6">
      <h2 className="text-lg font-bold text-zinc-900">
        Resume requirements
      </h2>

      {submissionConfirmed ? (
        <dl className="mt-5 grid gap-5 sm:grid-cols-2">
          <Detail
            label="Target job title"
            value={detailText(details.jobTitle)}
          />

          <Detail
            label="Career level"
            value={level}
          />

          <Detail
            label="Target job market"
            value={market}
          />

          <Detail
            label="Submitted at"
            value={formatDate(order.submitted_at)}
          />

          <div className="sm:col-span-2">
            <Detail
              label="Job advertisement"
              value={detailText(details.jobAd)}
            />
          </div>

          <div className="sm:col-span-2">
            <Detail
              label="Additional notes"
              value={detailText(details.notes)}
            />
          </div>
        </dl>
      ) : (
        <p className="mt-4 text-sm text-zinc-500">
          {order.phone_number
            ? "Resume requirements will be collected through the WhatsApp service workflow."
            : "Resume requirements have not been submitted or are no longer retained."}
        </p>
      )}
    </section>
  );
}

function ResumeFiles({
  order,
}: {
  order: OrderRow;
}) {
  const canDownloadResume =
    !order.is_deleted &&
    order.has_resume &&
    order.paid_at !== null &&
    RESUME_DOWNLOAD_STATUSES.includes(order.status);

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <section className="premium-card p-6">
        <h2 className="text-lg font-bold text-zinc-900">
          Original resume
        </h2>

        <dl className="mt-5 grid gap-5">
          <Detail
            label="File name"
            value={order.resume_name ?? "Not available"}
          />

          <Detail
            label="File type"
            value={order.resume_type ?? "Not available"}
          />

          <Detail
            label="File availability"
            value={
              order.has_resume
                ? "Available"
                : "No file available"
            }
          />
        </dl>

        {canDownloadResume ? (
          <div className="mt-6">
            <a
              href={`/api/admin/orders/${order.id}/resume`}
              className="btn-secondary inline-flex"
            >
              Download original resume
            </a>

            <p className="mt-3 text-xs text-zinc-500">
              Download only for authorized resume processing.
            </p>
          </div>
        ) : (
          <p className="mt-6 text-sm text-zinc-500">
            Resume download is unavailable for the
            current order or file status.
          </p>
        )}
      </section>

      <section className="premium-card p-6">
        <h2 className="text-lg font-bold text-zinc-900">
          Completed resume
        </h2>

        <dl className="mt-5 grid gap-5">
          <Detail
            label="File name"
            value={order.delivery_name ?? "Not available"}
          />

          <Detail
            label="File type"
            value={order.delivery_type ?? "Not available"}
          />

          <Detail
            label="File availability"
            value={
              order.has_delivery
                ? "Available"
                : "No file available"
            }
          />

          <Detail
            label="Delivered at"
            value={formatDate(order.delivered_at)}
          />
        </dl>
      </section>
    </div>
  );
}

function OrderTimeline({
  order,
}: {
  order: OrderRow;
}) {
  const events = [
    {
      label: "Order created",
      value: order.created_at,
    },
    {
      label: "Terms accepted",
      value: order.terms_accepted_at,
    },
    {
      label: "Payment recorded",
      value: order.paid_at,
    },
    {
      label: "WhatsApp contact recorded",
      value: order.whatsapp_contacted_at,
    },
    {
      label: "Resume submitted",
      value: order.submitted_at,
    },
    {
      label: "Resume delivered",
      value: order.delivered_at,
    },
    {
      label: "WhatsApp delivery recorded",
      value: order.whatsapp_delivered_at,
    },
  ];

  return (
    <section className="premium-card mt-6 p-6">
      <h2 className="text-lg font-bold text-zinc-900">
        Order timeline
      </h2>

      <div className="mt-5 space-y-5">
        {events.map((item) => (
          <div
            key={item.label}
            className="flex items-start gap-4"
          >
            <span
              aria-hidden="true"
              className={
                "mt-1 h-3 w-3 shrink-0 rounded-full " +
                (item.value
                  ? "bg-green-500"
                  : "bg-zinc-300")
              }
            />

            <div>
              <p className="text-sm font-semibold text-zinc-900">
                {item.label}
              </p>

              <p className="mt-1 text-xs text-zinc-500">
                {formatDate(item.value)}
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

async function OrderDetails({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await assertAdmin();

  const { id } = await params;

  if (!UUID_RE.test(id)) {
    notFound();
  }

  const sql = db();

  const rows = await sql<OrderRow[]>`
    with classified_order as (
      select
        id,
        public_reference,
        name,
        email,
        phone_number,
        country,
        currency,
        amount,
        provider,
        payment_mode,
        provider_order_id,
        provider_ref,
        status,
        source,
        payment_option,
        details,
        resume_name,
        resume_type,
        delivery_name,
        delivery_type,
        (resume_data is not null) as has_resume,
        (delivery_data is not null) as has_delivery,
        created_at,
        terms_accepted_at,
        paid_at,
        submitted_at,
        delivered_at,
        whatsapp_contacted_at,
        whatsapp_delivered_at,
        (
          lower(coalesce(email, ''))
          like '%@deleted.invalid'
        ) as is_deleted,

        (
          status in ('paid', 'in_progress')
          and paid_at is not null
          and amount > 0
          and terms_accepted_at is not null

          and delivered_at is null
          and whatsapp_delivered_at is null
          and delivery_data is null
          and delivery_token is null

          and source in ('direct', 'free_ats', 'manual')
          and phone_number ~ '^[+][1-9][0-9]{7,14}$'

          and lower(coalesce(email, ''))
            not like '%@deleted.invalid'

          and (
            (
              provider = 'razorpay'
              and country = 'IN'
              and currency = 'INR'
              and (
        payment_mode in ('test', 'live')
        and provider_order_id ~
          '^order_[A-Za-z0-9]{1,64}$'
      )
              and provider_ref ~ '^pay_[A-Za-z0-9]{1,64}$'
            )
            or
            (
              provider = 'stripe'
              and country = 'AE'
              and currency = 'AED'
              and (
        (
          payment_mode = 'test'
          and provider_order_id ~
            '^cs_test_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
        )
        or (
          payment_mode = 'live'
          and provider_order_id ~
            '^cs_live_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
        )
      )
              and provider_ref ~ '^pi_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
            )
          )

          and (
            payment_option = 'prepaid'
            or (
              payment_option = 'pay_after'

              and exists (
                select 1
                from public.service_requests sr

                where sr.order_id = o.id
                  and sr.lead_id is not null
                  and sr.lead_id = o.lead_id
                  and sr.phone_number = o.phone_number
                  and o.name = trim(sr.name)
                  and sr.email is not distinct from o.email
                  and sr.contacted_at is not null
                  and sr.whatsapp_confirmed_at is not null
                  and lower(coalesce(sr.email, ''))
                    not like '%@deleted.invalid'
                  and sr.source = o.source
                  and sr.report_id is not distinct from o.report_id
                  and sr.report_request_id is not distinct from o.report_request_id

                  and (
                    select count(*)
                    from public.service_requests linked_sr
                    where linked_sr.order_id = o.id
                  ) = 1
                  and sr.payment_option = 'pay_after'
                  and sr.status = 'converted'
                  and sr.checkout_creation_status = 'created'

                  and sr.checkout_attempt_id is not null
                  and sr.checkout_started_at is not null
                  and sr.checkout_completed_at is not null

                  and sr.checkout_completed_at >=
                    sr.checkout_started_at

                  and sr.country = o.country
                  and sr.currency = o.currency
                  and sr.amount = o.amount

                  and sr.terms_accepted_at =
                    o.terms_accepted_at
              )
            )
          )
        ) is true as whatsapp_delivery_eligible

      from public.orders o

      where id = ${id}::uuid

      limit 1
    )

    select
      id,
      public_reference,

      case
        when is_deleted then 'Deleted customer'
        else name
      end as name,

      case
        when is_deleted then null
        else email
      end as email,

      case
        when is_deleted then null
        else phone_number
      end as phone_number,

      country,
      currency,
      amount,
      provider,
      payment_mode,
      provider_order_id,
      provider_ref,
      status,
      source,
      payment_option,

      case
        when is_deleted then null
        else details
      end as details,

      case
        when is_deleted then null
        else resume_name
      end as resume_name,

      case
        when is_deleted then null
        else resume_type
      end as resume_type,

      case
        when is_deleted then null
        else delivery_name
      end as delivery_name,

      case
        when is_deleted then null
        else delivery_type
      end as delivery_type,

      (not is_deleted and has_resume) as has_resume,
      (not is_deleted and has_delivery) as has_delivery,

      created_at,
      terms_accepted_at,
      paid_at,
      submitted_at,
      delivered_at,

      case
        when is_deleted then null
        else whatsapp_contacted_at
      end as whatsapp_contacted_at,

      case
        when is_deleted then null
        else whatsapp_delivered_at
      end as whatsapp_delivered_at,

      is_deleted,

      (not is_deleted and whatsapp_delivery_eligible)
        as whatsapp_delivery_eligible

    from classified_order
  `;

  const order = rows[0];

  if (!order) {
    notFound();
  }

  const paymentState =
    getPaymentRecordState(order);

  const paymentConfirmed =
    order.payment_option === "pay_after"
      ? paymentState === "recorded"
      : order.paid_at !== null;

  const paymentReviewRequired =
    paymentState === "review_required" ||
    (
      order.payment_option === "pay_after" &&
      paymentConfirmed &&
      order.status !== "delivered" &&
      !order.whatsapp_delivery_eligible
    );

  const submissionConfirmed =
    order.submitted_at !== null &&
    order.details !== null;

  const legacyWorkflow =
    order.source === "legacy" &&
    order.payment_option === "prepaid" &&
    order.phone_number === null &&
    order.email !== null;

  const displayStatus =
    order.is_deleted
      ? "deleted"
      : order.status;

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-10 sm:px-6">
      <Link
        href="/admin/orders"
        className="text-sm font-medium text-primary"
      >
        &larr; Back to order management
      </Link>

      <header className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="section-label">
            ORDER MANAGEMENT
          </p>

          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-zinc-900">
            {order.is_deleted
              ? "Retained order record"
              : "Order details"}
          </h1>

          <p className="mt-2 break-all font-mono text-xs text-zinc-500">
            {order.public_reference}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span
            className={
              "inline-flex rounded-full px-4 py-2 text-sm font-semibold " +
              statusClass(displayStatus)
            }
          >
            {statusLabel(displayStatus)}
          </span>

          <a
            href={`/admin/orders/${order.id}`}
            className="btn-secondary inline-flex"
          >
            Refresh order
          </a>
        </div>
      </header>

      <AdminNavigation />

      {order.is_deleted ? (
        <PrivacyDeletedRecord order={order} />
      ) : (
        <>
          <section className="mt-8 grid gap-4 sm:grid-cols-3">
            <article className="premium-card p-5">
              <p className="text-sm text-zinc-500">
                Order amount
              </p>

              <p className="mt-2 text-2xl font-extrabold text-zinc-900">
                {formatMoney(order.currency, order.amount)}
              </p>

              <p className="mt-2 text-xs text-zinc-500">
                {paymentLabel(order.payment_option)}
              </p>
            </article>

            <article className="premium-card p-5">
              <p className="text-sm text-zinc-500">
                Payment
              </p>

              <p
                className={
                  "mt-2 text-xl font-bold " +
                  (paymentReviewRequired
                    ? "text-amber-700"
                    : paymentConfirmed
                      ? "text-green-700"
                      : "text-amber-700")
                }
              >
                {paymentReviewRequired
                  ? "Review required"
                  : paymentRecordLabel(paymentState)}
              </p>

              <p className="mt-2 text-xs text-zinc-500">
                {formatDate(order.paid_at)}
              </p>
            </article>

            <article className="premium-card p-5">
              <p className="text-sm text-zinc-500">
                Service workflow
              </p>

              <p className="mt-2 text-xl font-bold text-zinc-900">
                {legacyWorkflow
                  ? "Legacy"
                  : order.phone_number
                    ? "WhatsApp"
                    : "Manual review"}
              </p>

              <p className="mt-2 text-xs text-zinc-500">
                {sourceLabel(order.source)}
              </p>
            </article>
          </section>

          {paymentReviewRequired && (
            <p
              role="alert"
              className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
            >
              The payment or service record requires
              administrative review. Do not request another
              payment or deliver the completed resume until
              the relevant records have been verified.
            </p>
          )}

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <CustomerInformation order={order} />

            <PaymentInformation order={order} />
          </div>

          {!legacyWorkflow && (
            <WhatsAppInformation order={order} />
          )}

          <ResumeRequirements order={order} />

          <ResumeFiles order={order} />

          {legacyWorkflow ? (
            <AdminOrderActions
              key={`${order.id}:${order.status}`}
              orderId={order.id}
              status={order.status}
              hasResume={order.has_resume}
              paymentConfirmed={paymentConfirmed}
              submissionConfirmed={submissionConfirmed}
            />
          ) : (
            <AdminWhatsAppDelivery
              key={`${order.id}:${order.status}`}
              orderId={order.id}
              orderStatus={order.status}
              phoneNumber={order.phone_number}
              paymentConfirmed={paymentConfirmed}
              deliveryEligible={
                order.whatsapp_delivery_eligible
              }
              deliveredAt={
                order.whatsapp_delivered_at
                  ? new Date(
                      order.whatsapp_delivered_at
                    ).toISOString()
                  : null
              }
            />
          )}

          <OrderTimeline order={order} />
        </>
      )}
    </main>
  );
}

export default function AdminOrderDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <p className="p-10 text-center text-sm text-zinc-500">
          Loading order details...
        </p>
      }
    >
      <OrderDetails params={params} />
    </Suspense>
  );
}