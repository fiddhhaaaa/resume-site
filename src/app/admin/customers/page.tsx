import type { Metadata } from "next";
import { Suspense } from "react";

import { assertAdmin } from "@/lib/admin-guard";
import { getPaidCustomers } from "@/lib/admin/paid-customers";
import AdminCustomerSheet from "@/components/AdminCustomerSheet";

export const metadata: Metadata = {
  title: "Customers",
  robots: {
    index: false,
    follow: false,
  },
};

async function CustomersContent() {
  await assertAdmin();

  let customers: Awaited<
    ReturnType<typeof getPaidCustomers>
  >;

  try {
    customers = await getPaidCustomers();
  } catch {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700"
      >
        Unable to load customers.
        Please refresh and try again.
      </div>
    );
  }

  return <AdminCustomerSheet customers={customers} />;
}

export default function AdminCustomersPage() {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-zinc-900">
            Customers
          </h1>

          <p className="mt-1 text-sm text-zinc-500">
            Manage all paid resume service customers.
          </p>
        </div>

        <a
          href="/admin/customers"
          className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
        >
          Refresh
        </a>
      </div>

      <Suspense
        fallback={
          <div className="rounded-xl border border-zinc-200 bg-white p-8 text-sm text-zinc-500">
            Loading customers...
          </div>
        }
      >
        <CustomersContent />
      </Suspense>
    </main>
  );
}