import "server-only";

import type {
  CountryCode,
  PaymentOption,
} from "@/config/prices";

import {
  isRazorpaySandboxEnabled,
  isRazorpayLiveEnabled,
} from "@/lib/payments/razorpay";

import {
  isStripeSandboxEnabled,
  isStripeLiveEnabled,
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

// Prepaid implementation readiness remains unchanged.
//
// Pay-after implementation readiness is restricted
// to explicitly approved sandbox testing.
//
// UAE pay-after remains disabled.

const IMPLEMENTATION_READY: Record<
  CountryCode,
  Record<PaymentOption, boolean>
> = {
  IN: {
    prepaid: true,
    pay_after: true,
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
        return isRazorpaySandboxEnabled() || isRazorpayLiveEnabled();
      }

      return false;
    }

    case "AE":
      return isStripeSandboxEnabled() || isStripeLiveEnabled();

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
// PAY-AFTER SANDBOX IMPLEMENTATION READINESS
// --------------------------------------------------

// Initial rollout is restricted to India on
// Vercel Preview.
//
// Production, local development, unknown deployment
// environments and UAE pay-after fail closed.
//
// The readiness flag is evaluated dynamically.

function isPayAfterImplementationReady(
  country: CountryCode
): boolean {
  if (country !== "IN") {
    return false;
  }

  if (!IMPLEMENTATION_READY[country].pay_after) {
    return false;
  }

  if (process.env.VERCEL_ENV !== "preview") {
    return false;
  }

  if (
    !isEnabled(
      process.env.PAY_AFTER_IN_PREVIEW_READY
    )
  ) {
    return false;
  }

  return isPayAfterProviderReady(country);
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

// During the initial sandbox rollout, service
// requests require an approved Preview environment
// and an enabled sandbox payment provider.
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
    isPayAfterImplementationReady(country) &&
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
