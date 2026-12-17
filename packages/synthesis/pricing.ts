import { createHash } from "node:crypto";
import { type PricingConfig, priceScope, type Scope } from "@repo/scope";
import type { NewOption } from "./types";

/** A short, stable id for a pricing config: changes whenever any weight does. */
export const pricingVersion = (config: PricingConfig): string =>
  createHash("sha256")
    .update(JSON.stringify(config))
    .digest("hex")
    .slice(0, 12);

/**
 * The three options as stored: each priced now, with the config version, so
 * the price shown never changes afterwards.
 */
export const priceOptions = (
  scopes: Scope[],
  pick: { index: number; reason: string },
  config: PricingConfig
): NewOption[] =>
  scopes.map((scope, index) =>
    priceOption(
      scope,
      index + 1,
      index === pick.index ? pick.reason : null,
      config
    )
  );

/** One new option, priced now. `pickReason` set makes it Roald's pick. */
export const priceOption = (
  scope: Scope,
  position: number,
  pickReason: string | null,
  config: PricingConfig
): NewOption => {
  const price = priceScope(scope, config);
  return {
    position,
    isPick: pickReason !== null,
    pickReason,
    carriedFrom: null,
    scope,
    price,
    originalPrice: price.originalPrice,
    launchPrice: price.launchPrice,
    monthlyFeeIntroductory: price.monthlyBaseFee.introductory,
    monthlyFeeStandard: price.monthlyBaseFee.standard,
    pricingConfigVersion: pricingVersion(config),
  };
};

export const DELIVERY_WEEKS = 4;

/**
 * Placeholder delivery date: four weeks from today in Hong Kong. The plan's
 * queue-based dates are left out of the first release.
 */
export const deliveryDate = (today: Date, weeks = DELIVERY_WEEKS): string => {
  const later = new Date(today.getTime() + weeks * 7 * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(later);
};
