import {
  prices,
  DEFAULT_COUNTRY,
  DEFAULT_PAYMENT_OPTION,
  type CountryCode,
  type PaymentOption,
  type CurrencyCode,
} from "@/config/prices";

/**
 * Resolve the selected billing country.
 */
export function resolveCountry(value?: string): CountryCode {
  return value === "AE" || value === "IN"
    ? value
    : DEFAULT_COUNTRY;
}

/**
 * Validate a supported billing country.
 */
export function isCountryCode(
  value: unknown
): value is CountryCode {
  return value === "IN" || value === "AE";
}

/**
 * Validate a supported payment option.
 */
export function isPaymentOption(
  value: unknown
): value is PaymentOption {
  return value === "prepaid" || value === "pay_after";
}

/**
 * Resolve the payment option for display purposes.
 *
 * API routes should validate submitted payment options
 * using isPaymentOption before processing requests.
 */
export function resolvePaymentOption(
  value?: string
): PaymentOption {
  return isPaymentOption(value)
    ? value
    : DEFAULT_PAYMENT_OPTION;
}

/**
 * Return the configured currency for a billing country.
 */
export function getCurrency(
  country: CountryCode
): CurrencyCode {
  return prices[country].currency;
}

/**
 * Return the configured price in major currency units.
 *
 * Examples:
 * India prepaid: 600 INR
 * India pay after: 700 INR
 * UAE prepaid: 25 AED
 * UAE pay after: 30 AED
 */
export function getPrice(
  country: CountryCode,
  paymentOption: PaymentOption = DEFAULT_PAYMENT_OPTION
): number {
  const pricing = prices[country];

  return paymentOption === "pay_after"
    ? pricing.payAfterAmount
    : pricing.amount;
}

/**
 * Format an amount for customer-facing display.
 */
function formatCurrencyAmount(
  currency: string,
  amount: number
): string {
  const locale = currency === "INR" ? "en-IN" : "en-AE";

  const hasFraction = !Number.isInteger(amount);

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * Format the configured service price.
 *
 * Existing calls such as formatPrice("IN")
 * continue to return the prepaid price.
 */
export function formatPrice(
  country: CountryCode,
  paymentOption: PaymentOption = DEFAULT_PAYMENT_OPTION
): string {
  return formatCurrencyAmount(
    getCurrency(country),
    getPrice(country, paymentOption)
  );
}

/**
 * Convert the configured price into minor currency units.
 *
 * INR uses paise.
 * AED uses fils.
 *
 * Both currencies have two decimal places.
 */
export function minorAmount(
  country: CountryCode,
  paymentOption: PaymentOption = DEFAULT_PAYMENT_OPTION
): number {
  return Math.round(
    getPrice(country, paymentOption) * 100
  );
}

/**
 * Format a stored monetary amount from minor units.
 */
export function formatMoney(
  currency: string,
  minor: number
): string {
  return formatCurrencyAmount(currency, minor / 100);
}

/**
 * Calculate the amount saved by choosing prepaid.
 */
export function getPrepaidSavings(
  country: CountryCode
): number {
  return Math.max(
    0,
    getPrice(country, "pay_after") -
      getPrice(country, "prepaid")
  );
}

/**
 * Format the prepaid savings for display.
 */
export function formatPrepaidSavings(
  country: CountryCode
): string {
  return formatCurrencyAmount(
    getCurrency(country),
    getPrepaidSavings(country)
  );
}

/**
 * Return all pricing information for a billing country.
 */
export function getCountryPricing(
  country: CountryCode
) {
  return {
    country,
    currency: getCurrency(country),

    prepaid: {
      amount: getPrice(country, "prepaid"),
      amountMinor: minorAmount(country, "prepaid"),
      formatted: formatPrice(country, "prepaid"),
    },

    payAfter: {
      amount: getPrice(country, "pay_after"),
      amountMinor: minorAmount(country, "pay_after"),
      formatted: formatPrice(country, "pay_after"),
    },

    savings: {
      amount: getPrepaidSavings(country),
      formatted: formatPrepaidSavings(country),
    },
  };
}