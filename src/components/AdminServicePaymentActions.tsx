type Props = {
  publicReference: string;
  status: string;
  checkoutStatus: string;
  country: string;
  currency: string;
  amount: number;
  phoneNumber: string | null;
  customerConfirmed: boolean;
  termsAccepted: boolean;
  hasOrder: boolean;
  orderStatus: string | null;
  paymentConfirmed: boolean;
  paymentReviewRequired: boolean;
  checkoutAvailable: boolean;
};

export default function AdminServicePaymentActions(
  props: Props
) {
  const needsReview =
    props.paymentReviewRequired ||
    props.hasOrder ||
    props.checkoutStatus !== "not_started";

  return (
    <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-5 sm:p-6">
      <h2 className="text-xl font-bold text-zinc-900">
        Payment management
      </h2>

      {props.paymentReviewRequired ? (
        <p className="mt-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
          This payment requires administrative review.
          Do not request another payment.
        </p>
      ) : props.paymentConfirmed ? (
        <p className="mt-4 rounded-lg bg-green-50 p-4 text-sm text-green-800">
          Payment has already been recorded.
          Do not request another payment.
        </p>
      ) : needsReview ? (
        <p className="mt-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
          An existing checkout requires review.
          Verify its status before requesting payment.
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-zinc-600">
            Pay-after payments are managed manually
            through the payment gateway dashboard.
          </p>

          <p className="text-sm text-zinc-600">
            After verifying the successful payment,
            record the customer in the Customers page.
          </p>

          <a
            href="/admin/customers"
            className="inline-flex rounded-lg bg-zinc-900 px-4 py-3 text-sm font-medium text-white hover:bg-zinc-700"
          >
            Go to Customers
          </a>
        </div>
      )}
    </section>
  );
}