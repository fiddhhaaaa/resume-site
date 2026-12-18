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

import {
  getPaymentMode,
} from "@/lib/payments/payment-mode";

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
    pay_after: true,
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

      if (provider === "dev") {
        return (
          process.env.NODE_ENV !== "production" &&
          process.env.VERCEL_ENV !== "production"
        );
      }

      if (provider === "razorpay") {
        return (
          isRazorpaySandboxEnabled() ||
          isRazorpayLiveEnabled()
        );
      }

      return false;
    }

    case "AE":
      return (
        isStripeSandboxEnabled() ||
        isStripeLiveEnabled()
      );

    default:
      return false;
  }
}

// --------------------------------------------------
// PAY-AFTER PAYMENT PROVIDER READINESS
// --------------------------------------------------

// Preview requires sandbox payments.
// Production requires live payments.
// Local and unknown environments fail closed.
// Simulated development payments are not allowed.

function isPayAfterProviderReady(
  country: CountryCode
): boolean {
  const environment =
    process.env.VERCEL_ENV;

  if (
    environment !== "preview" &&
    environment !== "production"
  ) {
    return false;
  }

  const expectedMode =
    environment === "production"
      ? "live"
      : "test";

  switch (country) {
    case "IN": {
      if (
        process.env.PAYMENT_PROVIDER !== "razorpay" ||
        getPaymentMode("razorpay") !== expectedMode
      ) {
        return false;
      }

      return expectedMode === "live"
        ? isRazorpayLiveEnabled()
        : isRazorpaySandboxEnabled();
    }

    case "AE": {
      if (
        getPaymentMode("stripe") !== expectedMode
      ) {
        return false;
      }

      return expectedMode === "live"
        ? isStripeLiveEnabled()
        : isStripeSandboxEnabled();
    }

    default:
      return false;
  }
}

// --------------------------------------------------
// PAY-AFTER IMPLEMENTATION READINESS
// --------------------------------------------------

// Each country requires independent approval
// for Preview and Production payment collection.

function isPayAfterImplementationReady(
  country: CountryCode
): boolean {
  if (
    country !== "IN" &&
    country !== "AE"
  ) {
    return false;
  }

  if (!IMPLEMENTATION_READY[country].pay_after) {
    return false;
  }

  const environment =
    process.env.VERCEL_ENV;

  if (environment === "preview") {
    const ready =
      country === "IN"
        ? process.env.PAY_AFTER_IN_PREVIEW_READY
        : process.env.PAY_AFTER_AE_PREVIEW_READY;

    return (
      isEnabled(ready) &&
      isPayAfterProviderReady(country)
    );
  }

  if (environment === "production") {
    const ready =
      country === "IN"
        ? process.env.PAY_AFTER_IN_LIVE_READY
        : process.env.PAY_AFTER_AE_LIVE_READY;

    return (
      isEnabled(ready) &&
      isPayAfterProviderReady(country)
    );
  }

  return false;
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
    isPayAfterGloballyEnabled() &&
    isCountryPayAfterEnabled(country) &&
    isPayAfterImplementationReady(country)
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

// Controls new payments and checkout recovery.
// Previously initiated payments must still be
// independently verified and reconciled.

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