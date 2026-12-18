import type { Metadata } from "next";
import { Suspense } from "react";

import { assertAdmin } from "@/lib/admin-guard";

import {
  getPaidCustomers,
  summarizePaidCustomers,
  formatPaidAmount,
} from "@/lib/admin/paid-customers";

import {
  getWebsiteVisits,
} from "@/lib/website-visits";

import AdminContactActions from
  "@/components/AdminContactActions";

export const metadata: Metadata = {
  title: "Admin dashboard",

  robots: {
    index: false,
    follow: false,
  },

  referrer: "no-referrer",
};

function formatDate(
  value: string,
  country: "IN" | "AE"
) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",

    timeZone:
      country === "IN"
        ? "Asia/Kolkata"
        : "Asia/Dubai",

  }).format(new Date(value));
}

function StatCard({
  label,
  value,
  description,
}: {
  label: string;
  value: number | string;
  description: string;
}) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">

      <p className="text-sm font-medium text-zinc-500">
        {label}
      </p>

      <p className="mt-3 text-3xl font-bold tracking-tight text-zinc-900">
        {typeof value === "number"
          ? value.toLocaleString("en-IN")
          : value}
      </p>

      <p className="mt-2 text-xs text-zinc-500">
        {description}
      </p>

    </div>
  );
}

async function DashboardContent() {
  await assertAdmin();

  let customers: Awaited<
    ReturnType<typeof getPaidCustomers>
  >;

  let websiteVisits: number | null = null;

  try {
    const results = await Promise.all([
      getPaidCustomers(),

      getWebsiteVisits().catch(() => null),
    ]);

    customers = results[0];
    websiteVisits = results[1];

  } catch {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700"
      >
        Unable to load customer information.
        Please refresh and try again.
      </div>
    );
  }

  const summary =
    summarizePaidCustomers(customers);

  return (
    <div className="space-y-8">

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

        <StatCard
          label="Website visits"
          value={websiteVisits ?? "—"}
          description={
            websiteVisits === null
              ? "Visit statistics unavailable"
              : "Estimated browsing sessions"
          }
        />

        <StatCard
          label="Total paid customers"
          value={summary.totalPaidCustomers}
          description="Live payments only"
        />

        <StatCard
          label="Prepaid customers"
          value={summary.prepaidCustomers}
          description="Paid before preparation"
        />

        <StatCard
          label="Pay-after customers"
          value={summary.payAfterCustomers}
          description="Paid after preparation"
        />

      </div>

      <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 p-5">

          <div>

            <h2 className="text-lg font-semibold text-zinc-900">
              Customers awaiting contact
            </h2>

            <p className="mt-1 text-sm text-zinc-500">
              Prepaid customers who have
              completed payment.
            </p>

          </div>

          <span className="rounded-full bg-purple-50 px-3 py-1 text-sm font-medium text-purple-700">
            {summary.awaitingContact.length} pending
          </span>

        </div>

        {summary.awaitingContact.length === 0 ? (

          <div className="px-5 py-14 text-center">

            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-50 text-2xl text-green-700">
              ✓
            </div>

            <h3 className="font-semibold text-zinc-900">
              You are all caught up
            </h3>

            <p className="mt-2 text-sm text-zinc-500">
              No prepaid customers are
              awaiting contact.
            </p>

          </div>

        ) : (

          <div className="overflow-x-auto">

            <table className="w-full min-w-[850px] text-left text-sm">

              <thead className="bg-zinc-50 text-xs font-medium text-zinc-500">

                <tr>

                  <th className="px-5 py-3">
                    Customer
                  </th>

                  <th className="px-5 py-3">
                    WhatsApp number
                  </th>

                  <th className="px-5 py-3">
                    Paid amount
                  </th>

                  <th className="px-5 py-3">
                    Payment date
                  </th>

                  <th className="px-5 py-3">
                    Action
                  </th>

                </tr>

              </thead>

              <tbody className="divide-y divide-zinc-100">

                {summary.awaitingContact.map(
                  (customer) => (

                    <tr
                      key={customer.id}
                      className="hover:bg-zinc-50"
                    >

                      <td className="px-5 py-4">

                        <p className="font-semibold text-zinc-900">
                          {customer.name}
                        </p>

                        <p className="mt-1 text-xs text-zinc-500">
                          {customer.email || "—"}
                        </p>

                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-zinc-700">
                        {customer.phone_number ||
                          "—"}
                      </td>

                      <td className="whitespace-nowrap px-5 py-4 font-semibold text-zinc-900">

                        {formatPaidAmount(
                          customer.amount,
                          customer.currency
                        )}

                      </td>

                      <td className="whitespace-nowrap px-5 py-4 text-zinc-600">

                        {formatDate(
                          customer.paid_at,
                          customer.country
                        )}

                      </td>

                      <td className="px-5 py-4">

                        <AdminContactActions
                          orderId={customer.id}
                          name={customer.name}
                          phoneNumber={
                            customer.phone_number
                          }
                        />

                      </td>

                    </tr>

                  )
                )}

              </tbody>

            </table>

          </div>

        )}

      </section>

    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">

      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">

        <div>

          <h1 className="text-3xl font-bold tracking-tight text-zinc-900">
            Dashboard
          </h1>

          <p className="mt-1 text-sm text-zinc-500">
            Your business at a glance.
          </p>

        </div>

        <a
          href="/admin"
          className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
        >
          ↻ Refresh
        </a>

      </div>

      <Suspense
        fallback={
          <div className="rounded-xl border border-zinc-200 bg-white p-8 text-sm text-zinc-500">
            Loading dashboard...
          </div>
        }
      >
        <DashboardContent />
      </Suspense>

    </main>
  );
}