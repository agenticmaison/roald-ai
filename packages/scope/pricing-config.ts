import type { Channel, ConnectionDifficulty } from "./schema.ts";

/**
 * Inputs to the price formula. All amounts are whole HK dollars.
 *
 * UNCALIBRATED PLACEHOLDERS. The plan says the weights and the margin are
 * calibrated against real builds, so that the launch price (50% off) still
 * covers cost, margin and two months of fees. Until then these values only
 * aim at plausible original prices of HK$10,000 to HK$60,000 for small
 * builds. Worked examples (see price.test.ts):
 *   - 1 standard connection, 1 data source, 1 role, web: HK$19,000
 *   - 2 standard connections, 2 data sources, 1 role, web + email: HK$28,000
 *   - 3 connections (1 complex), 4 data sources, 3 roles, web + WhatsApp: HK$48,000
 */
export interface PricingConfig {
  /** Every build starts here. */
  baseAmount: number;
  /** An original price above this is out of bounds. */
  cap: number;
  /** Code export fee, in percent of the original price. */
  exportFeePercent: number;
  /** Number of initial monthly-fee months baked into the build price ("first N months free"). */
  includedMonths: number;
  /** How many customers get the launch price. */
  launchCustomerLimit: number;
  /** Launch discount, in percent of the original price. */
  launchDiscountPercent: number;
  /** Flat monthly fee (both fields kept equal for schema compatibility). */
  monthlyBaseFee: { introductory: number; standard: number };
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
  launchCustomerLimit: 20,
  exportFeePercent: 20,
  includedMonths: 2,
  monthlyBaseFee: { introductory: 900, standard: 900 },
};
