
import "server-only";

import type {
  CountryCode,
  PaymentOption,
} from "@/config/prices";

import {
  isRazorpaySandboxEnabled,
} from "@/lib/payments/razorpay";

import {
  isStripeSandboxEnabled,
} from "@/lib/payments/stripe";

// --------------------------------------------------
// TYPES
// --------------------------------------------------

export type CountryPaymentAvailability = {
  country: CountryCode;
  prepaid: boolean;
  payAfter: boolean;
};

// --------------------------------------------------
// IMPLEMENTATION READINESS
// --------------------------------------------------

// Implementation readiness cannot be overridden
// by environment variables.
//
// Pay-after remains disabled until the complete
// payment and delivery workflow is validated.

const IMPLEMENTATION_READY: Record<
  CountryCode,
  Record<PaymentOption, boolean>
> = {
  IN: {
    prepaid: true,
    pay_after: false,
  },

  AE: {
    prepaid: true,
    pay_after: false,
  },
};

// --------------------------------------------------
// ENVIRONMENT FLAG VALIDATION
// --------------------------------------------------

function isEnabled(
  value: string | undefined
): boolean {
  return value === "true";
}

// --------------------------------------------------
// GLOBAL SERVICE AVAILABILITY
// --------------------------------------------------

export function isPrepaidGloballyEnabled(): boolean {
  return isEnabled(
    process.env.PREPAID_ENABLED
  );
}

export function isPayAfterGloballyEnabled(): boolean {
  return isEnabled(
    process.env.PAY_AFTER_ENABLED
  );
}

// --------------------------------------------------
// COUNTRY-SPECIFIC AVAILABILITY
// --------------------------------------------------

function isCountryPrepaidEnabled(
  country: CountryCode
): boolean {
  switch (country) {
    case "IN":
      return isEnabled(
        process.env.PREPAID_IN_ENABLED
      );

    case "AE":
      return isEnabled(
        process.env.PREPAID_AE_ENABLED
      );

    default:
      return false;
  }
}

function isCountryPayAfterEnabled(
  country: CountryCode
): boolean {
  switch (country) {
    case "IN":
      return isEnabled(
        process.env.PAY_AFTER_IN_ENABLED
      );

    case "AE":
      return isEnabled(
        process.env.PAY_AFTER_AE_ENABLED
      );

    default:
      return false;
  }
}

// --------------------------------------------------
// PREPAID PAYMENT PROVIDER READINESS
// --------------------------------------------------

function isPrepaidProviderReady(
  country: CountryCode
): boolean {
  switch (country) {
    case "IN": {
      const provider =
        process.env.PAYMENT_PROVIDER;

      // Preserve the existing local development
      // payment workflow for prepaid orders.

      if (provider === "dev") {
        return (
          process.env.NODE_ENV !== "production" &&
          process.env.VERCEL_ENV !== "production"
        );
      }

      if (provider === "razorpay") {
        return isRazorpaySandboxEnabled();
      }

      return false;
    }

    case "AE":
      return isStripeSandboxEnabled();

    default:
      return false;
  }
}

// --------------------------------------------------
// PAY-AFTER PAYMENT PROVIDER READINESS
// --------------------------------------------------

// Pay-after payment collection must use an
// explicitly enabled payment gateway.
//
// Simulated development payments are not allowed.
//
// Live payments remain blocked by the centralized
// provider sandbox protections.

function isPayAfterProviderReady(
  country: CountryCode
): boolean {
  switch (country) {
    case "IN":
      return (
        process.env.PAYMENT_PROVIDER ===
          "razorpay" &&
        isRazorpaySandboxEnabled()
      );

    case "AE":
      return isStripeSandboxEnabled();

    default:
      return false;
  }
}

// --------------------------------------------------
// PREPAID SERVICE AVAILABILITY
// --------------------------------------------------

export function isPrepaidAvailable(
  country: CountryCode
): boolean {
  if (
    country !== "IN" &&
    country !== "AE"
  ) {
    return false;
  }

  return (
    IMPLEMENTATION_READY[country].prepaid &&
    isPrepaidGloballyEnabled() &&
    isCountryPrepaidEnabled(country) &&
    isPrepaidProviderReady(country)
  );
}

// --------------------------------------------------
// PAY-AFTER SERVICE REQUEST AVAILABILITY
// --------------------------------------------------

// Customers may request a service independently
// of payment gateway availability.
//
// Creating a service request does not create
// a payment order or authorize payment collection.

export function isPayAfterAvailable(
  country: CountryCode
): boolean {
  if (
    country !== "IN" &&
    country !== "AE"
  ) {
    return false;
  }

  return (
    IMPLEMENTATION_READY[country].pay_after &&
    isPayAfterGloballyEnabled() &&
    isCountryPayAfterEnabled(country)
  );
}

// --------------------------------------------------
// GENERIC SERVICE AVAILABILITY
// --------------------------------------------------

export function isPaymentOptionAvailable(
  country: CountryCode,
  paymentOption: PaymentOption
): boolean {
  switch (paymentOption) {
    case "prepaid":
      return isPrepaidAvailable(country);

    case "pay_after":
      return isPayAfterAvailable(country);

    default:
      return false;
  }
}

// --------------------------------------------------
// PAYMENT CHECKOUT AVAILABILITY
// --------------------------------------------------

// This function controls new payment creation
// and attempts to resume existing checkout.
//
// Do not use it to block reconciliation or
// verification of previously initiated payments.
//
// Payment providers must separately validate
// their credentials and stored order details.

export function isPaymentCheckoutAvailable(
  country: CountryCode,
  paymentOption: PaymentOption
): boolean {
  if (
    country !== "IN" &&
    country !== "AE"
  ) {
    return false;
  }

  switch (paymentOption) {
    case "prepaid":
      return isPrepaidAvailable(country);

    case "pay_after":
      return (
        isPayAfterAvailable(country) &&
        isPayAfterProviderReady(country)
      );

    default:
      return false;
  }
}

// --------------------------------------------------
// COUNTRY AVAILABILITY SUMMARY
// --------------------------------------------------

export function getPaymentAvailability(
  country: CountryCode
): CountryPaymentAvailability {
  return {
    country,

    prepaid:
      isPrepaidAvailable(country),

    payAfter:
      isPayAfterAvailable(country),
  };
}
