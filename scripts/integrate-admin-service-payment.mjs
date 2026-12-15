import fs from "node:fs";

const file =
  "src/app/admin/service-requests/[id]/page.tsx";

const original = fs.readFileSync(file, "utf8");
let source = original.replace(/\r\n/g, "\n");

function replaceOnce(before, after) {
  const count = source.split(before).length - 1;

  if (count !== 1) {
    throw new Error(
      `Expected exactly one match, found ${count}:\n${before}`
    );
  }

  source = source.replace(before, () => after);
}

try {
  replaceOnce(
    'import AdminServiceRequestActions from "@/components/AdminServiceRequestActions";',
    `import AdminServiceRequestActions from "@/components/AdminServiceRequestActions";
import AdminServicePaymentActions from "@/components/AdminServicePaymentActions";
import { isPaymentCheckoutAvailable } from "@/config/payment-availability";`
  );

  replaceOnce(
    `  const contactConfirmed = Boolean(
    request.contacted_at &&
    request.whatsapp_confirmed_at
  );`,
    `  const contactConfirmed = Boolean(
    request.contacted_at &&
    request.whatsapp_confirmed_at
  );

  const customerConfirmed = Boolean(
    request.lead_id &&
    request.name?.trim() &&
    request.phone_number &&
    contactConfirmed
  );

  const paymentConfirmed =
    request.paid_at !== null;

  const checkoutAvailable =
    (request.country === "IN" ||
      request.country === "AE") &&
    isPaymentCheckoutAvailable(
      request.country,
      "pay_after"
    );

  const reportLinked = Boolean(
    request.report_id ||
    request.report_request_id
  );`
  );

  replaceOnce(
    `{STATUS_LABELS[request.status] || "Unknown status"}`,
    `{request.status === "converted" &&
          !paymentConfirmed
            ? "Payment requires review"
            : STATUS_LABELS[request.status] ||
              "Unknown status"}`
  );

  replaceOnce(
    `        reportLinked={Boolean(
          request.report_id ||
          request.report_request_id
        )}
      />`,
    `        reportLinked={reportLinked}
      />

      <AdminServicePaymentActions
        key={[
          request.id,
          String(request.updated_at),
          request.order_status,
          String(request.paid_at),
        ].join(":")}
        publicReference={request.public_reference}
        status={request.status}
        checkoutStatus={
          request.checkout_creation_status
        }
        country={request.country}
        currency={request.currency}
        amount={request.amount}
        phoneNumber={request.phone_number}
        customerConfirmed={customerConfirmed}
        termsAccepted={Boolean(
          request.terms_accepted_at
        )}
        hasOrder={Boolean(request.order_id)}
        orderStatus={request.order_status}
        paymentConfirmed={paymentConfirmed}
        checkoutAvailable={
          checkoutAvailable && !reportLinked
        }
      />`
  );

  replaceOnce(
    `        {request.order_id && (`,
    `        {request.status === "converted" &&
          !paymentConfirmed && (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
            >
              The service request is marked as converted,
              but no payment timestamp is available.
              Do not deliver the completed resume until
              the payment record has been reviewed.
            </p>
          )}

        {request.order_id && (`
  );

  const markers = [
    "<AdminServiceRequestActions",
    "<AdminServicePaymentActions",
    "async function RequestDetails(",
    "async function getRequest(",
    "export default function ServiceRequestDetailsPage(",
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

  console.log("PASS: Payment link component connected.");
  console.log("PASS: Customer management preserved.");
  console.log("PASS: Payment availability checks connected.");
  console.log("PASS: Customer and terms checks connected.");
  console.log("PASS: Payment review warning added.");
  console.log("PASS: Report-linked checkout remains restricted.");
} catch (error) {
  console.error("FAILED:", error.message);
  console.error("No changes written to the source file.");
  process.exitCode = 1;
}