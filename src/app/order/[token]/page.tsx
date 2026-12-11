import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import AutoRefresh from "@/components/AutoRefresh";
import IntakeForm from "@/components/IntakeForm";
import PaymentRecovery from "@/components/PaymentRecovery";

import { site } from "@/config/site";
import { db } from "@/lib/db";
import { RETENTION } from "@/config/retention";

import {
  isRazorpaySandboxEnabled,
} from "@/lib/payments/razorpay";

export const metadata: Metadata = {
  title: "Your order",

  robots: {
    index: false,
    follow: false,
  },

  referrer: "no-referrer",
};

type Row = {
  status: string;
  name: string;
  provider: string;
  provider_order_id: string | null;
  delivery_token: string | null;
  has_file: boolean;
};

async function OrderStatus({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  if (
    !/^[A-Za-z0-9_-]{20,64}$/.test(token)
  ) {
    notFound();
  }

  const sql = db();

  const rows = await sql<Row[]>`
    select
      status,
      name,
      provider,
      provider_order_id,
      delivery_token,
      (delivery_data is not null) as has_file
    from orders
    where token = ${token}
    limit 1`;

  const order = rows[0];

  if (!order) {
    notFound();
  }

  const first = order.name.split(" ")[0];

  const sandboxAvailable =
    isRazorpaySandboxEnabled();

  if (order.status === "pending") {
    return (
      <>
        <AutoRefresh seconds={10} />

        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-medium text-amber-800">
            Payment confirmation pending
          </p>
        </div>

        <h1 className="mt-5 text-3xl font-bold">
          Confirming your payment
        </h1>

        <p className="mt-3 text-gray-600">
          We are waiting for payment confirmation.
          This page updates automatically.
        </p>

        {sandboxAvailable &&
          order.provider === "razorpay" &&
          order.provider_order_id && (
            <PaymentRecovery token={token} />
          )}

        <p className="mt-6 text-sm text-gray-500">
          If you have already paid, please do not
          make another payment. Contact{" "}

          <a
            href={`mailto:${site.supportEmail}`}
            className="text-indigo-600 underline"
          >
            {site.supportEmail}
          </a>{" "}

          if confirmation is delayed.
        </p>
      </>
    );
  }

  if (order.status === "paid") {
    return (
      <>
        <div className="rounded-xl border border-green-200 bg-green-50 p-4">
          <p className="text-sm font-medium text-green-800">
            Payment confirmed successfully
          </p>
        </div>

        <h1 className="mt-5 text-3xl font-bold">
          Thank you, {first}
        </h1>

        <p className="mt-3 text-gray-600">
          Your payment is confirmed. Send us your
          resume and the job you want, and
          we&apos;ll get started.
        </p>

        <IntakeForm token={token} />
      </>
    );
  }

  if (order.status === "delivered") {
    if (
      !order.has_file ||
      !order.delivery_token
    ) {
      return (
        <>
          <h1 className="text-3xl font-bold">
            Your resume was delivered, {first}
          </h1>

          <p className="mt-3 text-gray-600">
            Your download is currently unavailable.
            For your privacy, files are deleted{" "}

            {RETENTION.filesAfterDeliveryDays} days
            after delivery.
          </p>

          <p className="mt-6 text-sm text-gray-500">
            Need assistance? Contact{" "}

            <a
              href={`mailto:${site.supportEmail}`}
              className="text-indigo-600 underline"
            >
              {site.supportEmail}
            </a>.
          </p>
        </>
      );
    }

    return (
      <>
        <h1 className="text-3xl font-bold">
          Your resume is ready, {first}
        </h1>

        <p className="mt-3 text-gray-600">
          Download your finished resume below.
        </p>

        <a
          href={
            "/api/download/" +
            order.delivery_token
          }
          className="mt-6 inline-block rounded-lg bg-indigo-600 px-6 py-3 font-semibold text-white"
        >
          Download my resume
        </a>
      </>
    );
  }

  if (
    order.status === "submitted" ||
    order.status === "in_progress"
  ) {
    return (
      <>
        <h1 className="text-3xl font-bold">
          We have your details, {first}
        </h1>

        <p className="mt-3 text-gray-600">
          Your resume request is being processed.
          We&apos;ll email you when it&apos;s ready.
        </p>

        <p className="mt-6 text-sm text-gray-500">
          Questions? Write to{" "}

          <a
            href={`mailto:${site.supportEmail}`}
            className="text-indigo-600 underline"
          >
            {site.supportEmail}
          </a>.
        </p>
      </>
    );
  }

  return (
    <>
      <h1 className="text-3xl font-bold">
        Order status
      </h1>

      <p className="mt-3 text-gray-600">
        Please contact our support team for
        assistance with this order.
      </p>

      <p className="mt-6 text-sm text-gray-500">
        <a
          href={`mailto:${site.supportEmail}`}
          className="text-indigo-600 underline"
        >
          {site.supportEmail}
        </a>
      </p>
    </>
  );
}

export default function OrderTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <main className="mx-auto max-w-xl px-6 py-10">
      <a
        href="/"
        className="text-sm text-indigo-600"
      >
        Back to {site.name}
      </a>

      <div className="mt-6">
        <Suspense
          fallback={
            <p className="text-gray-500">
              Loading your order...
            </p>
          }
        >
          <OrderStatus params={params} />
        </Suspense>
      </div>
    </main>
  );
}