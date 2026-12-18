"use client";

import { useMemo, useState } from "react";

import type {
  PaidCustomer,
} from "@/lib/admin/paid-customers";

import AdminAddPaidCustomer from
  "@/components/AdminAddPaidCustomer";

import AdminManualDeliveryActions from
  "@/components/AdminManualDeliveryActions";

const FILTERS = [
  "All",
  "Prepaid",
  "Pay after",
  "Delivered",
  "Not delivered",
] as const;

type Filter = (typeof FILTERS)[number];

function isDelivered(customer: PaidCustomer) {
  return (
    customer.status === "delivered" &&
    customer.delivered_at !== null &&
    customer.whatsapp_delivered_at !== null
  );
}

function paymentLabel(customer: PaidCustomer) {
  return customer.payment_option === "prepaid"
    ? "Prepaid"
    : "Pay after";
}

function formatDate(customer: PaidCustomer) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeZone:
      customer.country === "IN"
        ? "Asia/Kolkata"
        : "Asia/Dubai",
  }).format(new Date(customer.paid_at));
}

function formatAmount(customer: PaidCustomer) {
  return new Intl.NumberFormat(
    customer.country === "IN"
      ? "en-IN"
      : "en-AE",
    {
      style: "currency",
      currency: customer.currency,
    }
  ).format(customer.amount / 100);
}

function csvCell(value: unknown): string {
  let text = String(value ?? "");

  if (
    /^[\s\uFEFF]*[=+\-@]/.test(text) ||
    /^[\t\r\n]/.test(text)
  ) {
    text = "'" + text;
  }

  return '"' + text.replace(/"/g, '""') + '"';
}

export default function AdminCustomerSheet({
  customers,
}: {
  customers: PaidCustomer[];
}) {
  const [search, setSearch] = useState("");

  const [filter, setFilter] =
    useState<Filter>("All");

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();

    return customers.filter((customer) => {
      const delivered = isDelivered(customer);

      if (
        filter === "Prepaid" &&
        customer.payment_option !== "prepaid"
      ) {
        return false;
      }

      if (
        filter === "Pay after" &&
        customer.payment_option !== "pay_after"
      ) {
        return false;
      }

      if (
        filter === "Delivered" &&
        !delivered
      ) {
        return false;
      }

      if (
        filter === "Not delivered" &&
        delivered
      ) {
        return false;
      }

      if (!query) return true;

      return [
        customer.name,
        customer.email,
        customer.phone_number,
        customer.country,
        customer.provider_ref,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
  }, [customers, search, filter]);

  function exportCsv() {
    if (!filtered.length) return;

    const headers = [
      "Name",
      "Email",
      "WhatsApp",
      "Country",
      "Payment type",
      "Record source",
      "Payment reference",
      "Amount",
      "Currency",
      "Paid date",
      "Delivery status",
    ];

    const rows = filtered.map((customer) => [
      customer.name,
      customer.email ?? "",
      customer.phone_number ?? "",
      customer.country,
      paymentLabel(customer),
      customer.record_source,
      customer.provider_ref ?? "",
      (customer.amount / 100).toFixed(2),
      customer.currency,
      formatDate(customer),
      isDelivered(customer)
        ? "Delivered"
        : "Not delivered",
    ]);

    const csv = [headers, ...rows]
      .map((row) =>
        row.map(csvCell).join(",")
      )
      .join("\r\n");

    const blob = new Blob(
      ["\uFEFF", csv],
      { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;

    link.download =
      `posting-global-customers-${new Date()
        .toISOString()
        .slice(0, 10)}.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  return (
    <div className="space-y-5">
      <AdminAddPaidCustomer />

      <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
        <div className="space-y-4 border-b border-zinc-200 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-zinc-900">
                Paid customer records
              </h2>

              <p className="mt-1 text-xs text-zinc-500">
                {filtered.length} of{" "}
                {customers.length} records
              </p>

              <p className="mt-1 text-xs text-zinc-500">
                Automatic and manually confirmed
                payments
              </p>
            </div>

            <button
              type="button"
              onClick={exportCsv}
              disabled={filtered.length === 0}
              className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
            >
              Export CSV
            </button>
          </div>

          <input
            type="search"
            aria-label="Search customers"
            value={search}
            onChange={(event) =>
              setSearch(event.target.value)
            }
            placeholder="Search name, email, WhatsApp or payment reference..."
            className="w-full max-w-lg rounded-lg border border-zinc-200 px-4 py-3 text-sm outline-none focus:border-primary"
          />

          <div className="flex flex-wrap gap-2">
            {FILTERS.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={filter === item}
                onClick={() => setFilter(item)}
                className={
                  "rounded-lg px-3 py-2 text-sm font-medium " +
                  (filter === item
                    ? "bg-purple-50 text-primary"
                    : "bg-zinc-50 text-zinc-600 hover:bg-zinc-100")
                }
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1200px] border-collapse text-left text-sm">
            <thead className="bg-zinc-50 text-xs font-medium text-zinc-600">
              <tr>
                {[
                  "Name",
                  "Email",
                  "WhatsApp",
                  "Payment type",
                  "Paid amount",
                  "Paid date",
                  "Delivery status",
                  "Action",
                ].map((heading) => (
                  <th
                    key={heading}
                    scope="col"
                    className="whitespace-nowrap border-b border-r border-zinc-200 px-4 py-3 last:border-r-0"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {filtered.map((customer) => {
                const delivered =
                  isDelivered(customer);

                const manual =
                  customer.record_source ===
                  "manual";

                const validPhone =
                  customer.phone_number !== null &&
                  /^[+][1-9][0-9]{7,14}$/.test(
                    customer.phone_number
                  );

                const cell =
                  "border-b border-r border-zinc-100 px-4 py-4 last:border-r-0";

                return (
                  <tr
                    key={`${customer.record_source}:${customer.id}`}
                    className="hover:bg-zinc-50"
                  >
                    <td
                      className={`${cell} font-semibold text-zinc-900`}
                    >
                      {customer.name}
                    </td>

                    <td
                      className={`${cell} text-zinc-600`}
                    >
                      {customer.email || "—"}
                    </td>

                    <td
                      className={`${cell} whitespace-nowrap`}
                    >
                      {validPhone ? (
                        <a
                          href={`https://wa.me/${customer.phone_number!.slice(1)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-green-700 hover:underline"
                        >
                          {customer.phone_number}
                        </a>
                      ) : (
                        customer.phone_number ||
                        "—"
                      )}
                    </td>

                    <td
                      className={`${cell} whitespace-nowrap`}
                    >
                      <p>
                        {paymentLabel(customer)}
                      </p>

                      <p className="mt-1 text-xs text-zinc-500">
                        {manual
                          ? "Manual entry"
                          : "Automatic"}
                      </p>

                      {manual &&
                        customer.provider_ref && (
                          <p
                            title={
                              customer.provider_ref
                            }
                            className="mt-1 max-w-[160px] truncate text-xs text-zinc-400"
                          >
                            {customer.provider_ref}
                          </p>
                        )}
                    </td>

                    <td
                      className={`${cell} whitespace-nowrap font-medium`}
                    >
                      {formatAmount(customer)}
                    </td>

                    <td
                      className={`${cell} whitespace-nowrap text-zinc-600`}
                    >
                      {formatDate(customer)}
                    </td>

                    <td
                      className={`${cell} whitespace-nowrap`}
                    >
                      <span
                        className={
                          "rounded-full px-3 py-1 text-xs font-medium " +
                          (delivered
                            ? "bg-green-50 text-green-700"
                            : "bg-amber-50 text-amber-700")
                        }
                      >
                        {delivered
                          ? "Delivered"
                          : "Not delivered"}
                      </span>
                    </td>

                    <td className={cell}>
                      {manual ? (
                        <AdminManualDeliveryActions customer={customer} />
                      ) : (
                        <a
                          href={`/admin/orders/${customer.id}`}
                          className="whitespace-nowrap rounded-lg border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                        >
                          View order
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}

              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="px-5 py-16 text-center"
                  >
                    <p className="font-semibold text-zinc-900">
                      {customers.length === 0
                        ? "No paid customers yet"
                        : "No matching customers"}
                    </p>

                    <p className="mt-2 text-sm text-zinc-500">
                      {customers.length === 0
                        ? "Prepaid customers appear automatically. Use Add paid customer to record verified external payments."
                        : "Try another search or filter."}
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-zinc-200 px-5 py-4 text-xs text-zinc-500">
          {filtered.length} records displayed.
          Export includes the currently filtered
          records.
        </div>
      </section>
    </div>
  );
}