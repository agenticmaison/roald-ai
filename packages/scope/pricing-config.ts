import type { Channel, ConnectionDifficulty } from "./price.ts";

/**
 * Inputs to the price formula. All amounts are whole HK dollars.
 *
 * Sean confirmed these prices, and the two free months, on 2026-12-30. Check
 * them against the first real builds: the launch price (50% off) has to cover
 * cost, margin and the two months without a fee.
 * Worked examples (see price.test.ts):
 *   - 1 standard connection, 1 data source, 1 role, web: HK$19,000
 *   - 2 standard connections, 2 data sources, 1 role, web + email: HK$28,000
 *   - 3 connections (1 complex), 4 data sources, 3 roles, web + WhatsApp: HK$48,000
 */
export interface PricingConfig {
  /** Every build starts here. */
  baseAmount: number;
  /** An original price above this is out of bounds. */
  cap: number;
  /** The first months, with no monthly fee. */
  includedMonths: number;
  /** Launch discount, in percent of the original price. */
  launchDiscountPercent: number;
  /** Flat monthly fee. */
  monthlyFee: number;
  /** Per distinct channel. */
  perChannel: Record<Channel, number>;
  /** Per distinct connection, by difficulty. */
  perConnection: Record<ConnectionDifficulty, number>;
  /** Per distinct data source. */
  perDataSource: number;
  /** Per distinct user role. */
  perUserRole: number;
  /** The original price is rounded to the nearest multiple of this (halves round up). */
  roundTo: number;
}

export const pricingConfig: PricingConfig = {
  baseAmount: 8000,
  perConnection: { standard: 6000, complex: 10_000 },
  perDataSource: 2000,
  perUserRole: 1500,
  perChannel: { web: 1000, email: 1000, telegram: 2000, whatsapp: 4000 },
  roundTo: 1000,
  cap: 60_000,
  launchDiscountPercent: 50,
  includedMonths: 2,
  monthlyFee: 900,
};
