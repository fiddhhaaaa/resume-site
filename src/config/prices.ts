export type CountryCode = "IN" | "AE";

export const prices: Record<
  CountryCode,
  { currency: string; amount: number }
> = {
  IN: { currency: "INR", amount: 600 },
  AE: { currency: "AED", amount: 25 },
};

export const DEFAULT_COUNTRY: CountryCode = "IN";