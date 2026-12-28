import type { PricingConfig } from "./pricing-config.ts";
import type { Channel, ConnectionDifficulty } from "./schema.ts";
import { channels as channelOrder } from "./schema.ts";

export type LineItem =
  | { kind: "base"; name: null; amount: number }
  | { kind: "includedMonths"; name: null; amount: number }
  | {
      kind: "connection";
      name: string;
      difficulty: ConnectionDifficulty;
      amount: number;
    }
  | { kind: "dataSource"; name: string; amount: number }
  | { kind: "userRole"; name: string; amount: number }
  | { kind: "channel"; name: Channel; amount: number };

export interface Price {
  breakdown: LineItem[];
  /** The launch discount as a fraction, e.g. 0.5. */
  discountRate: number;
  /** Fee to export the code, a share of the original price. */
  exportFee: number;
  /** What the customer pays while the launch offer applies. */
  launchPrice: number;
  monthlyBaseFee: { introductory: number; standard: number };
  /** The subtotal rounded per config: the price before any discount. */
  originalPrice: number;
  /** The original price is above the cap: propose a smaller first build. */
  outOfBounds: boolean;
  /** Sum of the line items, before rounding. */
  subtotal: number;
}

/** Key used to treat two names as the same item: case, spacing and width insensitive. */
const normalise = (name: string) =>
  name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

const compare = (a: string, b: string) => (a < b ? -1 : Number(a > b));

/**
 * Groups items by normalised name. Each group keeps a deterministic display
 * name (the smallest trimmed spelling) so input order never matters.
 */
const groupByName = <T extends { name: string }>(items: readonly T[]) => {
  const groups = new Map<string, { name: string; items: T[] }>();
  for (const item of items) {
    const key = normalise(item.name);
    const display = item.name.trim().replace(/\s+/g, " ");
    const group = groups.get(key);
    if (group) {
      group.items.push(item);
      if (compare(display, group.name) < 0) {
        group.name = display;
      }
    } else {
      groups.set(key, { name: display, items: [item] });
    }
  }
  return [...groups.entries()]
    .sort(([a], [b]) => compare(a, b))
    .map(([, group]) => group);
};

const percentOf = (amount: number, percent: number) =>
  Math.round((amount * percent) / 100);

const roundToNearest = (amount: number, step: number) =>
  Math.floor(amount / step + 0.5) * step;

/** What the price depends on. A scope's own inputs hold more about each. */
interface PricedInputs {
  channels: readonly Channel[];
  connections: readonly { difficulty: ConnectionDifficulty; system: string }[];
  dataSources: readonly { name: string }[];
  userRoles: readonly { name: string }[];
}

/**
 * Prices a scope. Pure and deterministic: the same scope gives the same price
 * whatever the order of its arrays, and an item listed twice counts once (a
 * connection listed twice with different difficulties counts as complex).
 */
export const priceScope = (
  scope: { pricingInputs: PricedInputs },
  config: PricingConfig
): Price => {
  const { connections, dataSources, userRoles, channels } = scope.pricingInputs;

  const breakdown: LineItem[] = [
    { kind: "base", name: null, amount: config.baseAmount },
    ...(config.includedMonths > 0
      ? [
          {
            kind: "includedMonths" as const,
            name: null,
            amount: config.includedMonths * config.monthlyBaseFee.standard,
          },
        ]
      : []),
  ];

  for (const group of groupByName(
    connections.map((c) => ({ ...c, name: c.system }))
  )) {
    const difficulty: ConnectionDifficulty = group.items.some(
      (c) => c.difficulty === "complex"
    )
      ? "complex"
      : "standard";
    breakdown.push({
      kind: "connection",
      name: group.name,
      difficulty,
      amount: config.perConnection[difficulty],
    });
  }
  for (const group of groupByName(dataSources)) {
    breakdown.push({
      kind: "dataSource",
      name: group.name,
      amount: config.perDataSource,
    });
  }
  for (const group of groupByName(userRoles)) {
    breakdown.push({
      kind: "userRole",
      name: group.name,
      amount: config.perUserRole,
    });
  }
  const used = new Set(channels);
  for (const channel of channelOrder) {
    if (used.has(channel)) {
      breakdown.push({
        kind: "channel",
        name: channel,
        amount: config.perChannel[channel],
      });
    }
  }

  const subtotal = breakdown.reduce((sum, item) => sum + item.amount, 0);
  const originalPrice = roundToNearest(subtotal, config.roundTo);

  return {
    subtotal,
    originalPrice,
    launchPrice:
      originalPrice - percentOf(originalPrice, config.launchDiscountPercent),
    discountRate: config.launchDiscountPercent / 100,
    exportFee: percentOf(originalPrice, config.exportFeePercent),
    monthlyBaseFee: { ...config.monthlyBaseFee },
    breakdown,
    outOfBounds: originalPrice > config.cap,
  };
};
