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

// These values describe whether the corresponding
// customer workflow has been implemented.
//
// Environment variables cannot override an
// implementation that is not ready.
//
// Implementation readiness does not authorize
// customer checkout or live payment operations.
//
// Global launch flags, country launch flags and
// provider sandbox protections must also permit
// prepaid checkout.

const IMPLEMENTATION_READY: Record<
  CountryCode,
  Record<PaymentOption, boolean>
> = {
  IN: {
    prepaid: true,
    pay_after: false,
  },

  AE: {
    // Stripe prepaid implementation is ready
    // for sandbox integration validation.
    //
    // Customer checkout remains controlled
    // by launch flags and sandbox protection.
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
// PAYMENT PROVIDER READINESS
// --------------------------------------------------

function isPrepaidProviderReady(
  country: CountryCode
): boolean {
  switch (country) {
    case "IN": {
      const provider =
        process.env.PAYMENT_PROVIDER;

      // Development payments must never
      // be available in production.

      if (provider === "dev") {
        return (
          process.env.NODE_ENV !== "production" &&
          process.env.VERCEL_ENV !== "production"
        );
      }

      // Use the centralized Razorpay
      // sandbox environment protection.
      //
      // Live Razorpay payments are not
      // implemented or approved for launch.
      //
      // Credential validation is performed
      // separately by the payment provider.

      if (provider === "razorpay") {
        return isRazorpaySandboxEnabled();
      }

      // Unknown or missing payment
      // providers must fail closed.

      return false;
    }

    case "AE":
      // UAE prepaid checkout uses Stripe.
      //
      // Use the centralized Stripe sandbox
      // environment protection.
      //
      // Live Stripe payments remain blocked.
      //
      // Stripe credential validation is
      // performed separately by the provider.
      //
      // Implementation readiness and launch
      // flags must also permit checkout.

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
// PAY-AFTER SERVICE AVAILABILITY
// --------------------------------------------------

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