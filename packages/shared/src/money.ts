/** All amounts are integer minor units (tetri for GEL, cents for nUSD). */
export type Currency = "GEL" | "NUSD";
export interface Money { amount: number; currency: Currency }

export const fmt = (m: Money) =>
  m.currency === "GEL" ? `${(m.amount / 100).toFixed(2)} ₾` : `$${(m.amount / 100).toFixed(2)} nUSD`;

/** Convert to GEL minor units for budget accounting. nUSD is pegged 1:1 to USD (test token). */
export function toGel(m: Money, usdToGel: number): number {
  return m.currency === "GEL" ? m.amount : Math.round(m.amount * usdToGel);
}
