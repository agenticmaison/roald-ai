import type { PricingConfig } from "./pricing-config.ts";

export interface LaunchOfferState {
  /** Sean closed the offer early. */
  closed: boolean;
  /** Customers who have already bought at the launch price. */
  customersSoFar: number;
}

/** Whether the next customer gets the launch price. */
export const launchOfferApplies = (
  { customersSoFar, closed }: LaunchOfferState,
  config: Pick<PricingConfig, "launchCustomerLimit">
): boolean => !closed && customersSoFar < config.launchCustomerLimit;
