import Stripe from "stripe";

async function main() {
  console.log("Stripe UAE sandbox connection tests");
  console.log("----------------------------------------");

  let passed = 0;

  function check(
    condition: boolean,
    message: string
  ) {
    if (!condition) {
      throw new Error(message);
    }

    passed++;
    console.log(`PASS: ${message}`);
  }

  const secretKey =
    process.env.STRIPE_SECRET_KEY?.trim();

  const publishableKey =
    process.env
      .NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
      ?.trim();

  check(
    process.env.STRIPE_SANDBOX_ENABLED === "true",
    "Stripe sandbox explicitly enabled"
  );

  check(
    process.env.VERCEL_ENV !== "production",
    "Not running in Vercel production"
  );

  check(
    Boolean(secretKey?.startsWith("sk_test_")),
    "Stripe test secret key configured"
  );

  check(
    Boolean(
      publishableKey?.startsWith("pk_test_")
    ),
    "Stripe test publishable key configured"
  );

  const protectionFlags = [
    "PRIVACY_DELETION_ENABLED",
    "PREPAID_ENABLED",
    "PREPAID_IN_ENABLED",
    "PREPAID_AE_ENABLED",
    "PAY_AFTER_ENABLED",
    "PAY_AFTER_IN_ENABLED",
    "PAY_AFTER_AE_ENABLED",
  ];

  check(
    protectionFlags.every(
      (flag) => process.env[flag] === "false"
    ),
    "All seven protection flags disabled"
  );

  const stripe = new Stripe(secretKey!, {
    timeout: 15000,
    maxNetworkRetries: 0,
  });

  // Compatible with Stripe SDK 23.3.0.
  const account =
    await stripe.accounts.retrieve(null);

  check(
    account.object === "account" &&
      Boolean(account.id),
    "Stripe API connection successful"
  );

  check(
    account.country === "AE",
    "Stripe account country is UAE"
  );

  check(
    account.default_currency === "aed",
    "Stripe account default currency is AED"
  );

  const balance =
    await stripe.balance.retrieve();

  check(
    balance.livemode === false,
    "Stripe API is operating in test mode"
  );

  console.log("----------------------------------------");

  console.log(
    "Account country:",
    account.country
  );

  console.log(
    "Default currency:",
    account.default_currency?.toUpperCase()
  );

  console.log(
    "Live mode:",
    balance.livemode
  );

  console.log("----------------------------------------");

  console.log(
    `RESULT: ${passed}/9 checks passed`
  );

  console.log(
    "No payments or checkout sessions created."
  );

  console.log(
    "No database changes made."
  );
}

main().catch((error: unknown) => {
  console.error("----------------------------------------");

  if (error instanceof Stripe.errors.StripeError) {
    console.error(
      "Stripe API error type:",
      error.type
    );

    console.error(
      "Stripe API error code:",
      error.code ?? "Unavailable"
    );
  } else if (error instanceof Error) {
    console.error(
      "FAILED:",
      error.message
    );
  } else {
    console.error(
      "Stripe connection test failed."
    );
  }

  process.exitCode = 1;
});