
import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import AutoRefresh from "@/components/AutoRefresh";
import IntakeForm from "@/components/IntakeForm";
import PaymentRecovery from "@/components/PaymentRecovery";

import { site } from "@/config/site";
import { RETENTION } from "@/config/retention";

import {
  isPrepaidAvailable,
  isPaymentCheckoutAvailable,
} from "@/config/payment-availability";

import {
  canAccessPayAfterCheckout,
} from "@/lib/payments/pay-after-access";

import { db } from "@/lib/db";
import { formatMoney } from "@/lib/pricing";

import {
  getPaymentMode,
  matchesStripeSessionMode,
} from "@/lib/payments/payment-mode";

import {
  isRazorpaySandboxEnabled,
  isRazorpayLiveEnabled,
} from "@/lib/payments/razorpay";

// --------------------------------------------------
// PAGE METADATA
// --------------------------------------------------

export const metadata: Metadata = {
  title: "Your order | Posting Global",

  robots: {
    index: false,
    follow: false,
  },

  referrer: "no-referrer",
};

// --------------------------------------------------
// ORDER TYPES AND CONSTANTS
// --------------------------------------------------

const TOKEN_RE =
  /^[A-Za-z0-9_-]{20,64}$/;

const PAID_STATUSES = [
  "paid",
  "submitted",
  "in_progress",
  "delivered",
];

type RecoveryProvider =
  | "razorpay"
  | "stripe";

type Row = {
  status: string;
  name: string;
  email: string | null;
  source: string;
  phone_number: string | null;
  public_reference: string;
  payment_option: string;
  country: string;
  currency: string;
  amount: number;
  provider: string;
  payment_mode: string | null;
  provider_order_id: string | null;
  paid_at: Date | string | null;
  whatsapp_contacted_at: Date | string | null;
  whatsapp_delivered_at: Date | string | null;
  delivery_token: string | null;
  has_file: boolean;
};

// --------------------------------------------------
// PAYMENT RECOVERY PROVIDER
//
// Resolve the provider exclusively from the
// stored order configuration.
//
// Recovery is independent of prepaid
// checkout launch availability.
// --------------------------------------------------

function getRecoveryProvider(
  order: Row
): RecoveryProvider | null {
  if (
    order.payment_mode !== "test" &&
    order.payment_mode !== "live"
  ) {
    return null;
  }

  const mode = order.payment_mode;

  if (
    order.payment_option !== "prepaid" &&
    order.payment_option !== "pay_after"
  ) {
    return null;
  }

  if (
    !Number.isSafeInteger(order.amount) ||
    order.amount <= 0
  ) {
    return null;
  }

  if (
    order.provider === "razorpay" &&
    order.country === "IN" &&
    order.currency === "INR" &&
    typeof order.provider_order_id === "string" &&
    /^order_[A-Za-z0-9]{1,64}$/.test(
      order.provider_order_id
    ) &&
    getPaymentMode("razorpay") === mode &&
    (
      isRazorpaySandboxEnabled() ||
      isRazorpayLiveEnabled()
    )
  ) {
    return "razorpay";
  }

  if (
    order.provider === "stripe" &&
    order.country === "AE" &&
    order.currency === "AED" &&
    getPaymentMode("stripe") === mode &&
    matchesStripeSessionMode(
      order.provider_order_id,
      mode
    )
  ) {
    return "stripe";
  }

  return null;
}

// --------------------------------------------------
// PAYMENT RETRY AVAILABILITY
//
// Recovery may remain available even when
// new payment attempts are disabled.
// --------------------------------------------------

async function getRetryAvailability(
  order: Row,
  provider: RecoveryProvider | null,
  token: string
): Promise<boolean> {
  if (provider === null) {
    return false;
  }

  if (order.payment_option === "pay_after") {
    const country =
      provider === "razorpay"
        ? "IN"
        : "AE";

    if (
      order.country !== country ||
      !order.provider_order_id ||
      !isPaymentCheckoutAvailable(
        country,
        "pay_after"
      )
    ) {
      return false;
    }

    try {
      const permitted =
        await canAccessPayAfterCheckout({
          token,
          provider,
          providerOrderId:
            order.provider_order_id,
        });

      return (
        permitted &&
        isPaymentCheckoutAvailable(
          country,
          "pay_after"
        )
      );
    } catch {
      // Fail closed without preventing
      // the customer from checking payment.

      return false;
    }
  }

  if (order.payment_option !== "prepaid") {
    return false;
  }

  if (
    provider === "razorpay" &&
    order.country === "IN"
  ) {
    return isPrepaidAvailable("IN");
  }

  if (
    provider === "stripe" &&
    order.country === "AE"
  ) {
    return isPrepaidAvailable("AE");
  }

  return false;
}

// --------------------------------------------------
// CUSTOMER SUPPORT
// --------------------------------------------------

function SupportMessage({
  reference,
}: {
  reference?: string;
}) {
  return (
    <div className="mt-6 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
      <p className="text-sm font-semibold text-zinc-900">
        Need assistance?
      </p>

      <p className="mt-2 text-sm leading-relaxed text-zinc-600">
        Contact our support team at{" "}
        <a
          href={`mailto:${site.supportEmail}`}
          className="font-medium text-primary underline"
        >
          {site.supportEmail}
        </a>
        .
      </p>

      {reference && (
        <p className="mt-2 break-all text-xs text-zinc-500">
          Order reference: {reference}
        </p>
      )}

      <p className="mt-2 text-xs leading-relaxed text-zinc-500">
        Share your public order reference
        with our support team, not your
        private order link.
      </p>
    </div>
  );
}

// --------------------------------------------------
// PRIVATE ORDER LINK NOTICE
// --------------------------------------------------

function PrivateLinkNotice() {
  return (
    <div className="mt-6 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
      <p className="text-sm font-semibold text-zinc-900">
        Keep your order link safe
      </p>

      <p className="mt-2 text-xs leading-relaxed text-zinc-600">
        Bookmark this page to check your
        order status later. This is your
        private order page. Do not share
        its link with other people.
      </p>
    </div>
  );
}

// --------------------------------------------------
// ORDER SUMMARY
// --------------------------------------------------

function OrderSummary({
  order,
  confirmed,
}: {
  order: Row;
  confirmed: boolean;
}) {
  return (
    <section className="mt-6 rounded-2xl border border-zinc-200 bg-white p-5">
      <dl className="space-y-4">

        <div className="flex items-center justify-between gap-4">
          <dt className="text-sm text-zinc-500">
            {confirmed
              ? "Amount paid"
              : "Order amount"}
          </dt>

          <dd className="text-2xl font-extrabold text-zinc-900">
            {formatMoney(
              order.currency,
              order.amount
            )}
          </dd>
        </div>

        <div className="border-t border-zinc-100" />

        <div>
          <dt className="text-xs font-medium text-zinc-500">
            Order reference
          </dt>

          <dd className="mt-1 break-all font-mono text-sm font-semibold text-zinc-900">
            {order.public_reference}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-4">
          <dt className="text-sm text-zinc-500">
            Payment status
          </dt>

          <dd
            className={
              confirmed
                ? "rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700"
                : "rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700"
            }
          >
            {confirmed
              ? "Confirmed"
              : "Pending"}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-4">
          <dt className="text-sm text-zinc-500">
            Service
          </dt>

          <dd className="text-right text-sm font-medium text-zinc-900">
            ATS resume writing
          </dd>
        </div>

        <div className="flex items-center justify-between gap-4">
          <dt className="text-sm text-zinc-500">
            Payment option
          </dt>

          <dd className="text-sm font-medium text-zinc-900">
            {order.payment_option ===
            "pay_after"
              ? "Pay after"
              : "Prepaid"}
          </dd>
        </div>

      </dl>
    </section>
  );
}

// --------------------------------------------------
// PAYMENT ENVIRONMENT NOTICE
//
// Identify test payments using the stored
// payment mode, independently of gateway
// availability or current environment.
// --------------------------------------------------

function PaymentEnvironmentNotice({
  order,
}: {
  order: Row;
}) {
  const isSandboxPayment =
    (
      order.provider === "razorpay" ||
      order.provider === "stripe"
    ) &&
    order.payment_mode === "test";

  if (isSandboxPayment) {
    return (
      <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
        <p className="text-xs leading-relaxed text-amber-800">
          Sandbox payment: this is a
          test transaction, not a live
          financial settlement.
        </p>
      </div>
    );
  }

  if (order.provider === "dev") {
    return (
      <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
        <p className="text-xs leading-relaxed text-amber-800">
          Development payment: no real
          payment has been collected.
        </p>
      </div>
    );
  }

  return null;
}

// --------------------------------------------------
// WHATSAPP ORDER WORKFLOW
// --------------------------------------------------

function WhatsAppOrderStatus({
  order,
}: {
  order: Row;
}) {
  const firstName =
    order.name.trim().split(/\s+/)[0] ||
    "there";

  const contacted =
    order.whatsapp_contacted_at !== null;

  const delivered =
    order.status === "delivered" &&
    order.whatsapp_delivered_at !== null;

  let heading = "Payment successful!";

  let description =
    `Thank you, ${firstName}. Your payment has been confirmed.`;

  if (order.status === "submitted") {
    heading = "Requirements received";

    description =
      "Our team has received your resume requirements.";
  }

  if (order.status === "in_progress") {
    heading = "Your resume is being prepared";

    description =
      "Our team is working on your ATS-friendly resume.";
  }

  if (
    order.payment_option === "pay_after" &&
    order.status !== "delivered"
  ) {
    heading = "Payment confirmed!";

    description =
      `Thank you, ${firstName}. Your payment has been confirmed. Our team will arrange delivery of your completed resume through WhatsApp.`;
  }

  if (order.status === "delivered") {
    heading = delivered
      ? "Your resume has been delivered"
      : "Your resume is ready";

    description = delivered
      ? "Our team has recorded delivery of your completed resume through WhatsApp."
      : "Your resume preparation is complete. Our team will assist you with delivery.";
  }

  return (
    <>
      <div className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-green-700">
          <svg
            width="32"
            height="32"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle
              cx="12"
              cy="12"
              r="10"
            />

            <path d="m8 12 3 3 5-6" />
          </svg>
        </div>

        <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-zinc-900">
          {heading}
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-zinc-600">
          {description}
        </p>
      </div>

      <OrderSummary
        order={order}
        confirmed={true}
      />

      <PaymentEnvironmentNotice
        order={order}
      />

      <section className="mt-6 rounded-2xl border border-green-200 bg-green-50 p-5">
        <h2 className="text-base font-bold text-green-900">
          {delivered
            ? "WhatsApp delivery"
            : order.payment_option === "pay_after"
              ? "Your resume delivery"
              : contacted
              ? "WhatsApp assistance"
              : "Our executive will contact you"}
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-green-800">
          {delivered
            ? "Please check your WhatsApp conversation with our team for your completed resume."
            : order.payment_option === "pay_after"
              ? "Our team will assist you with final resume delivery through your existing WhatsApp conversation."
              : contacted
              ? "Our team has recorded contact for this order. Continue your conversation through WhatsApp for assistance."
              : "Our executive will reach out through the WhatsApp number you provided to assist you with your resume requirements."}
        </p>
      </section>

      {!delivered && (
        <section className="mt-6 rounded-2xl border border-zinc-200 bg-white p-5">
          <h2 className="font-bold text-zinc-900">
            What happens next?
          </h2>

          <ol className="mt-4 space-y-4">
            {(order.payment_option === "pay_after"
              ? [
                  {
                    title: "Payment confirmed",
                    description:
                      "Your payment has been successfully verified.",
                  },
                  {
                    title: "Final resume delivery",
                    description:
                      "Our team will arrange delivery of your completed resume through WhatsApp.",
                  },
                ]
              : [
              {
                title: "WhatsApp assistance",
                description:
                  "Our executive contacts you through WhatsApp.",
              },
              {
                title: "Share your requirements",
                description:
                  "Provide your resume and target job requirements to our team.",
              },
              {
                title: "Resume preparation",
                description:
                  "Our team prepares your professionally written ATS-friendly resume.",
              },
              {
                title: "Resume delivery",
                description:
                  "Receive your completed resume through WhatsApp.",
              },
            ]).map((step, index) => (
              <li
                key={step.title}
                className="flex items-start gap-3"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700">
                  {index + 1}
                </span>

                <div>
                  <p className="text-sm font-semibold text-zinc-900">
                    {step.title}
                  </p>

                  <p className="mt-1 text-xs leading-relaxed text-zinc-600">
                    {step.description}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <PrivateLinkNotice />

      <SupportMessage
        reference={order.public_reference}
      />
    </>
  );
}

// --------------------------------------------------
// LEGACY EMAIL-BASED ORDER WORKFLOW
// --------------------------------------------------

function LegacyOrderStatus({
  order,
  token,
}: {
  order: Row;
  token: string;
}) {
  const firstName =
    order.name.trim().split(/\s+/)[0] ||
    "there";

  if (order.status === "paid") {
    return (
      <>
        <h1 className="text-3xl font-bold text-zinc-900">
          Thank you, {firstName}
        </h1>

        <div className="mt-4 rounded-xl border border-green-200 bg-green-50 p-4">
          <p className="font-semibold text-green-800">
            Payment confirmed
          </p>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-zinc-600">
          Send us your resume and the job
          you want to apply for, and our
          team will get started.
        </p>

        <OrderSummary
          order={order}
          confirmed={true}
        />

        <PaymentEnvironmentNotice
          order={order}
        />

        <IntakeForm token={token} />

        <PrivateLinkNotice />

        <SupportMessage
          reference={order.public_reference}
        />
      </>
    );
  }

  if (order.status === "delivered") {
    return (
      <>
        <h1 className="text-3xl font-bold text-zinc-900">
          Your resume is ready, {firstName}
        </h1>

        <OrderSummary
          order={order}
          confirmed={true}
        />

        <PaymentEnvironmentNotice
          order={order}
        />

        {order.has_file &&
        order.delivery_token ? (
          <>
            <p className="mt-4 text-sm leading-relaxed text-zinc-600">
              Download your completed
              resume below.
            </p>

            <a
              href={`/api/download/${order.delivery_token}`}
              className="btn-primary mt-6 flex w-full justify-center"
            >
              Download my resume
            </a>
          </>
        ) : (
          <div className="mt-6 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
            <p className="text-sm leading-relaxed text-zinc-600">
              Your download is no longer
              available. For your privacy,
              delivered files are retained
              for up to{" "}
              {RETENTION.filesAfterDeliveryDays}{" "}
              days after delivery. Contact
              our support team if you need
              assistance.
            </p>
          </div>
        )}

        <PrivateLinkNotice />

        <SupportMessage
          reference={order.public_reference}
        />
      </>
    );
  }

  return (
    <>
      <h1 className="text-3xl font-bold text-zinc-900">
        {order.status === "in_progress"
          ? "Your resume is being prepared"
          : `We have your details, ${firstName}`}
      </h1>

      <p className="mt-4 text-sm leading-relaxed text-zinc-600">
        Our team is processing your resume
        requirements. Check this private
        order page for updates.
      </p>

      <OrderSummary
        order={order}
        confirmed={true}
      />

      <PaymentEnvironmentNotice
        order={order}
      />

      <PrivateLinkNotice />

      <SupportMessage
        reference={order.public_reference}
      />
    </>
  );
}

// --------------------------------------------------
// SERVER-SIDE ORDER STATUS
// --------------------------------------------------

async function OrderStatus({
  params,
}: {
  params: Promise<{
    token: string;
  }>;
}) {
  const { token } = await params;

  if (!TOKEN_RE.test(token)) {
    notFound();
  }

  const sql = db();

  const rows = await sql<Row[]>`
    select
      status,
      name,
      email,
      source,
      phone_number,
      public_reference,
      payment_option,
      country,
      currency,
      amount,
      provider,
      payment_mode,
      provider_order_id,
      paid_at,
      whatsapp_contacted_at,
      whatsapp_delivered_at,
      delivery_token,
      (delivery_data is not null) as has_file

    from public.orders

    where token = ${token}

      and (
        email is null
        or lower(email) not like '%@deleted.invalid'
      )

    limit 1
  `;

  const order = rows[0];

  if (!order) {
    notFound();
  }

  // Never display a successful payment
  // based only on the order status.

  const paymentConfirmed =
    order.paid_at !== null &&
    PAID_STATUSES.includes(
      order.status
    );

  // --------------------------------------------------
  // PENDING PAYMENT
  // --------------------------------------------------

  if (
    order.status === "pending" &&
    order.paid_at === null
  ) {
    // Resolve recovery from the stored
    // order provider, country and currency.

    const recoveryProvider =
      getRecoveryProvider(order);

    // Retry availability remains separate
    // from existing payment reconciliation.

    const retryAvailable =
      await getRetryAvailability(
        order,
        recoveryProvider,
        token
      );

    return (
      <>
        <AutoRefresh />

        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h1 className="text-2xl font-bold text-amber-900">
            {order.payment_option === "pay_after"
              ? "Complete your resume payment"
              : "Payment confirmation pending"}
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-amber-800">
            {order.payment_option === "pay_after"
              ? "Complete your outstanding payment so our team can arrange delivery of your completed resume through WhatsApp."
              : "We have not yet confirmed your payment. This page will update automatically."}
          </p>

          <p className="mt-3 text-sm font-medium text-amber-900">
            If money has already been
            deducted, do not make another
            payment until the existing
            payment has been checked.
          </p>
        </div>

        <OrderSummary
          order={order}
          confirmed={false}
        />

        <PaymentEnvironmentNotice
          order={order}
        />

        {recoveryProvider !== null ? (
          <PaymentRecovery
            key={`${token}:${recoveryProvider}`}
            token={token}
            provider={recoveryProvider}
            retryAvailable={retryAvailable}
            paymentOption={
              order.payment_option === "pay_after"
                ? "pay_after"
                : "prepaid"
            }
          />
        ) : (
          <div className="mt-6 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
            <p className="text-sm font-semibold text-zinc-900">
              Online payment recovery is unavailable
            </p>

            <p className="mt-2 text-sm leading-relaxed text-zinc-600">
              Please contact our support
              team to check your payment
              before making another attempt.
            </p>
          </div>
        )}

        <PrivateLinkNotice />

        <SupportMessage
          reference={order.public_reference}
        />
      </>
    );
  }

  // --------------------------------------------------
  // UNKNOWN OR INCONSISTENT PAYMENT STATE
  //
  // Do not offer intake, downloads or
  // another payment in this situation.
  // --------------------------------------------------

  if (!paymentConfirmed) {
    return (
      <>
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h1 className="text-2xl font-bold text-amber-900">
            Your order requires review
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-amber-800">
            We are unable to confirm the
            current payment status. Please
            contact our support team before
            attempting another payment.
          </p>
        </div>

        <PrivateLinkNotice />

        <SupportMessage
          reference={order.public_reference}
        />
      </>
    );
  }

  // --------------------------------------------------
  // ELIGIBLE LEGACY ORDERS
  //
  // Preserve the original email-based
  // intake and delivery workflow.
  // --------------------------------------------------

  const isLegacyOrder =
    order.payment_option === "prepaid" &&
    order.source === "legacy" &&
    order.phone_number === null &&
    order.email !== null;

  if (isLegacyOrder) {
    return (
      <LegacyOrderStatus
        order={order}
        token={token}
      />
    );
  }

  // --------------------------------------------------
  // WHATSAPP-BASED ORDER WORKFLOW
  // --------------------------------------------------

  if (order.phone_number) {
    return (
      <WhatsAppOrderStatus
        order={order}
      />
    );
  }

  // --------------------------------------------------
  // MANUAL ASSISTANCE
  //
  // A paid order without an eligible
  // communication channel requires
  // manual assistance.
  // --------------------------------------------------

  return (
    <>
      <h1 className="text-3xl font-bold text-zinc-900">
        Payment confirmed
      </h1>

      <p className="mt-3 text-sm leading-relaxed text-zinc-600">
        Your payment has been recorded.
        Please contact our support team
        for assistance with your order.
      </p>

      <OrderSummary
        order={order}
        confirmed={true}
      />

      <PaymentEnvironmentNotice
        order={order}
      />

      <PrivateLinkNotice />

      <SupportMessage
        reference={order.public_reference}
      />
    </>
  );
}

// --------------------------------------------------
// ORDER LOADING STATE
// --------------------------------------------------

function OrderLoading() {
  return (
    <div
      role="status"
      className="animate-pulse space-y-4"
    >
      <div className="mx-auto h-16 w-16 items-center justify-center rounded-full bg-zinc-100" />

      <div className="mx-auto h-8 w-64 max-w-full rounded bg-zinc-100" />

      <div className="h-40 rounded-2xl bg-zinc-100" />

      <div className="h-24 rounded-2xl bg-zinc-100" />

      <p className="text-center text-sm text-zinc-500">
        Loading your order...
      </p>
    </div>
  );
}

// --------------------------------------------------
// MAIN PRIVATE ORDER PAGE
// --------------------------------------------------

export default function OrderTokenPage({
  params,
}: {
  params: Promise<{
    token: string;
  }>;
}) {
  return (
    <main className="mx-auto min-h-screen max-w-xl px-4 py-10 sm:px-6">
      <a
        href="/"
        className="mb-8 inline-block text-sm font-medium text-primary"
      >
        &larr; Back to home
      </a>

      <Suspense
        fallback={<OrderLoading />}
      >
        <OrderStatus params={params} />
      </Suspense>
    </main>
  );
}
