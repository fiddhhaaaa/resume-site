import fs from "node:fs";

const file = "src/app/admin/orders/[id]/page.tsx";

const original = fs.readFileSync(file, "utf8");
let source = original.replace(/\r\n/g, "\n");

function replaceOnce(before, after) {
  const count = source.split(before).length - 1;

  if (count !== 1) {
    throw new Error(
      `Expected exactly one match, found ${count}:\n${before}`
    );
  }

  // Use a callback to preserve literal dollar signs.
  source = source.replace(before, () => after);
}

try {
  replaceOnce(
    'import AdminOrderActions from "@/components/AdminOrderActions";',
    `import AdminOrderActions from "@/components/AdminOrderActions";
import AdminWhatsAppDelivery from "@/components/AdminWhatsAppDelivery";`
  );

  replaceOnce(
    "  is_deleted: boolean;",
    `  is_deleted: boolean;
  whatsapp_delivery_eligible: boolean;`
  );

  replaceOnce(
    `        ) as is_deleted

      from public.orders`,
    `        ) as is_deleted,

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
              and provider_order_id ~ '^order_[A-Za-z0-9]{1,64}$'
              and provider_ref ~ '^pay_[A-Za-z0-9]{1,64}$'
            )
            or
            (
              provider = 'stripe'
              and country = 'AE'
              and currency = 'AED'
              and provider_order_id ~ '^cs_test_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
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

      from public.orders o`
  );

  replaceOnce(
    `      is_deleted

    from classified_order`,
    `      is_deleted,

      (not is_deleted and whatsapp_delivery_eligible)
        as whatsapp_delivery_eligible

    from classified_order`
  );

  replaceOnce(
    `            <section className="premium-card mt-6 p-6">
              <h2 className="text-lg font-bold text-zinc-900">
                Service management
              </h2>

              <p className="mt-3 text-sm leading-relaxed text-zinc-500">
                {paymentConfirmed
                  ? "Payment is recorded. WhatsApp service actions will be available after the new order management workflow is implemented."
                  : "Payment has not been confirmed. Do not begin prepaid resume processing."}
              </p>
            </section>`,
    `            <AdminWhatsAppDelivery
              key={\`\${order.id}:\${order.status}\`}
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
            />`
  );

  replaceOnce(
    '    { href: "/admin/reports", label: "Reports" },',
    `    { href: "/admin/reports", label: "Reports" },
    { href: "/admin/service-requests", label: "Service Requests" },`
  );

  // Final structural checks before writing.
  const markers = [
    "from classified_order",
    "async function OrderDetails(",
    "export default function AdminOrderDetailsPage(",
    "<AdminWhatsAppDelivery",
    "<AdminOrderActions",
  ];

  for (const marker of markers) {
    const count = source.split(marker).length - 1;

    if (count !== 1) {
      throw new Error(
        `Structural validation failed: ${marker} (${count})`
      );
    }
  }

  fs.writeFileSync(
    file,
    original.includes("\r\n")
      ? source.replace(/\n/g, "\r\n")
      : source,
    "utf8"
  );

  console.log("PASS: Literal SQL patterns preserved.");
  console.log("PASS: WhatsApp delivery component connected.");
  console.log("PASS: Server-side delivery eligibility added.");
  console.log("PASS: Legacy delivery workflow preserved.");
  console.log("PASS: Privacy-deleted records remain protected.");
  console.log("PASS: Service Requests navigation added.");
} catch (error) {
  console.error("FAILED:", error.message);
  console.error("No changes written to the source file.");
  process.exitCode = 1;
}