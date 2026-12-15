export type CountryCode = "IN" | "AE";

export type PaymentOption = "prepaid" | "pay_after";

export type CurrencyCode = "INR" | "AED";

export type CountryPricing = {
  currency: CurrencyCode;
  amount: number;
  payAfterAmount: number;
};

export const prices: Record<CountryCode, CountryPricing> = {
  IN: {
    currency: "INR",
    amount: 600,
    payAfterAmount: 700,
  },

  AE: {
    currency: "AED",
    amount: 25,
    payAfterAmount: 30,
  },
};

export const DEFAULT_COUNTRY: CountryCode = "IN";

export const DEFAULT_PAYMENT_OPTION: PaymentOption = "prepaid";