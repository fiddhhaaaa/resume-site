
import "server-only";

import type {
  CountryCode,
  PaymentOption,
} from "@/config/prices";

import {
  isPaymentCheckoutAvailable,
} from "@/config/payment-availability";

import {
  isCountryCode,
  isPaymentOption,
  getCurrency,
  minorAmount,
} from "@/lib/pricing";

// --------------------------------------------------
// TYPES
// --------------------------------------------------

export type CheckoutPolicyInput = {
  country: CountryCode;
  currency: string;
  amount: number;
  paymentOption: PaymentOption;
};

// --------------------------------------------------
// PAYMENT OPTION VALIDATION
// --------------------------------------------------

export function assertValidPaymentOption(
  value: unknown
): asserts value is PaymentOption {
  if (!isPaymentOption(value)) {
    throw new Error(
      "Invalid payment option."
    );
  }
}

// --------------------------------------------------
// CHECKOUT AVAILABILITY
// --------------------------------------------------

export function assertCheckoutAvailable(
  country: CountryCode,
  paymentOption: PaymentOption
): void {
  if (
    !isCountryCode(country) ||
    !isPaymentOption(paymentOption) ||
    !isPaymentCheckoutAvailable(
      country,
      paymentOption
    )
  ) {
    throw new Error(
      "Payment checkout is currently unavailable."
    );
  }
}

// --------------------------------------------------
// STORED ORDER VALIDATION
// --------------------------------------------------

// Existing orders must retain their original
// server-authorized price.
//
// Do not compare an existing payment against
// the latest advertised service price.

export function assertStoredCheckoutAmount(
  input: CheckoutPolicyInput
): void {
  if (!isCountryCode(input.country)) {
    throw new Error(
      "Invalid billing country."
    );
  }

  assertValidPaymentOption(
    input.paymentOption
  );

  if (
    input.currency !==
      getCurrency(input.country)
  ) {
    throw new Error(
      "Invalid payment currency."
    );
  }

  if (
    !Number.isSafeInteger(input.amount) ||
    input.amount <= 0 ||
    input.amount > 2147483647
  ) {
    throw new Error(
      "Invalid payment amount."
    );
  }
}

// --------------------------------------------------
// NEW DIRECT CHECKOUT PRICING
// --------------------------------------------------

// Direct checkout must use the current
// authoritative service price.
//
// Pay-after orders generated from existing
// service requests must instead match the
// stored service request amount.

export function assertCurrentCheckoutPrice(
  input: CheckoutPolicyInput
): void {
  assertStoredCheckoutAmount(input);

  const expectedAmount = minorAmount(
    input.country,
    input.paymentOption
  );

  if (input.amount !== expectedAmount) {
    throw new Error(
      "Payment pricing mismatch."
    );
  }
}
