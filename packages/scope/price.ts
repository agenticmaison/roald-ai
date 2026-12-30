import type { PricingConfig } from "./pricing-config.ts";

export const channels = ["web", "email", "whatsapp", "telegram"] as const;
export type Channel = (typeof channels)[number];

export const connectionDifficulties = ["standard", "complex"] as const;
export type ConnectionDifficulty = (typeof connectionDifficulties)[number];

export type LineItem =
  | { kind: "base"; name: null; amount: number }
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

const roundToNearest = (amount: number, step: number) =>
  Math.floor(amount / step + 0.5) * step;

/** What the price of a build depends on. */
export interface PricingInputs {
  channels: readonly Channel[];
  connections: readonly { difficulty: ConnectionDifficulty; system: string }[];
  dataSources: readonly { name: string }[];
  userRoles: readonly { name: string }[];
}

/**
 * Prices a build. Pure and deterministic: the same inputs give the same price
 * whatever the order of its arrays, and an item listed twice counts once (a
 * connection listed twice with different difficulties counts as complex).
 */
export const priceBuild = (
  {
    channels: usedChannels,
    connections,
    dataSources,
    userRoles,
  }: PricingInputs,
  config: PricingConfig
): Price => {
  const breakdown: LineItem[] = [
    { kind: "base", name: null, amount: config.baseAmount },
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
  const used = new Set(usedChannels);
  for (const channel of channels) {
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
    breakdown,
    outOfBounds: originalPrice > config.cap,
  };
};
