import { describe, expect, it } from "vitest";
import { sampleScope, shopify, xero } from "./fixtures.ts";
import { launchOfferApplies } from "./launch-offer.ts";
import { priceScope } from "./price.ts";
import { pricingConfig } from "./pricing-config.ts";
import type { Connection, PricingInputs } from "./schema.ts";

const price = (pricingInputs: PricingInputs) =>
  priceScope({ pricingInputs }, pricingConfig);

const role = { name: "Owner", description: "Runs it." };
const source = (name: string) => ({ name, description: "Data." });

describe("priceScope", () => {
  it("matches the plan's worked example (including 2 prepaid months)", () => {
    const result = priceScope(sampleScope, pricingConfig);
    expect(result.originalPrice).toBe(29_000);
    expect(result.launchPrice).toBe(14_500);
    expect(result.exportFee).toBe(5800);
    expect(result.discountRate).toBe(0.5);
    expect(result.outOfBounds).toBe(false);
    expect(result.monthlyBaseFee).toEqual(pricingConfig.monthlyBaseFee);
    expect(result.monthlyBaseFee.introductory).toBe(
      result.monthlyBaseFee.standard
    );
  });

  it("gives plausible prices for small builds", () => {
    expect(
      price({
        connections: [xero],
        dataSources: [source("Bank CSV")],
        userRoles: [role],
        channels: ["web"],
      }).originalPrice
    ).toBe(20_000);
    expect(
      price({
        connections: [
          xero,
          shopify,
          { ...xero, system: "HubSpot", difficulty: "complex" },
        ],
        dataSources: ["a", "b", "c", "d"].map(source),
        userRoles: ["x", "y", "z"].map((name) => ({ ...role, name })),
        channels: ["web", "whatsapp"],
      }).originalPrice
    ).toBe(49_000);
  });

  it("is the same under reordering", () => {
    const { pricingInputs } = sampleScope;
    const reordered = price({
      connections: [...pricingInputs.connections].reverse(),
      dataSources: [...pricingInputs.dataSources].reverse(),
      userRoles: [...pricingInputs.userRoles].reverse(),
      channels: [...pricingInputs.channels].reverse(),
    });
    expect(reordered).toEqual(priceScope(sampleScope, pricingConfig));
  });

  it("counts duplicates once, whatever their spelling or order", () => {
    const base = priceScope(sampleScope, pricingConfig);
    const { pricingInputs } = sampleScope;
    const variants = (reverse: boolean) => {
      const order = <T>(items: T[]) => (reverse ? [...items].reverse() : items);
      return price({
        connections: order([shopify, { ...xero, system: "  xero " }, xero]),
        dataSources: [
          ...pricingInputs.dataSources,
          ...pricingInputs.dataSources,
        ],
        userRoles: order([
          { ...role, name: "ACCOUNTS  CLERK" },
          ...pricingInputs.userRoles,
        ]),
        channels: order(["email", "web", "email"]),
      });
    };
    const a = variants(false);
    const b = variants(true);
    expect(a).toEqual(b);
    expect(a.subtotal).toBe(base.subtotal);
    expect(a.originalPrice).toBe(base.originalPrice);
    expect(a.breakdown.map((i) => [i.kind, i.amount])).toEqual(
      base.breakdown.map((i) => [i.kind, i.amount])
    );
  });

  it("counts a connection listed with two difficulties as complex, in any order", () => {
    const complex: Connection = { ...xero, difficulty: "complex" };
    const inputs = (connections: Connection[]) => ({
      connections,
      dataSources: [],
      userRoles: [role],
      channels: ["web" as const],
    });
    const a = price(inputs([xero, complex]));
    const b = price(inputs([complex, xero]));
    expect(a).toEqual(b);
    expect(a.breakdown.filter((i) => i.kind === "connection")).toEqual([
      {
        kind: "connection",
        name: "Xero",
        difficulty: "complex",
        amount: 10_000,
      },
    ]);
  });

  it("charges WhatsApp more than web or email", () => {
    const { perChannel } = pricingConfig;
    expect(perChannel.whatsapp).toBeGreaterThan(perChannel.web);
    expect(perChannel.whatsapp).toBeGreaterThan(perChannel.email);
  });

  it("sums the line items to the subtotal before rounding", () => {
    for (const inputs of [
      sampleScope.pricingInputs,
      { ...sampleScope.pricingInputs, channels: ["telegram" as const] },
    ]) {
      const result = price(inputs);
      expect(result.breakdown.reduce((sum, i) => sum + i.amount, 0)).toBe(
        result.subtotal
      );
      expect(result.originalPrice % pricingConfig.roundTo).toBe(0);
      expect(
        Math.abs(result.originalPrice - result.subtotal)
      ).toBeLessThanOrEqual(pricingConfig.roundTo / 2);
    }
  });

  it("rounds halves up to the nearest HK$1,000", () => {
    // 8,000 + 1,500 + 1,000 = 10,500 (with includedMonths = 0)
    const result = priceScope(
      {
        pricingInputs: {
          connections: [],
          dataSources: [],
          userRoles: [role],
          channels: ["web"],
        },
      },
      { ...pricingConfig, includedMonths: 0 }
    );
    expect(result.subtotal).toBe(10_500);
    expect(result.originalPrice).toBe(11_000);
  });

  it("flags a price above the cap but still returns the numbers", () => {
    const complex = (system: string): Connection => ({
      ...xero,
      system,
      difficulty: "complex",
    });
    const result = price({
      connections: ["A", "B", "C", "D", "E"].map(complex),
      dataSources: [source("x")],
      userRoles: [role],
      channels: ["web"],
    });
    expect(result.originalPrice).toBe(64_000);
    expect(result.outOfBounds).toBe(true);
    expect(result.launchPrice).toBe(32_000);
    expect(result.exportFee).toBe(12_800);
  });

  it("allows exactly the cap", () => {
    const result = priceScope(sampleScope, { ...pricingConfig, cap: 29_000 });
    expect(result.outOfBounds).toBe(false);
  });
});

describe("launchOfferApplies", () => {
  it("applies to the first 20 customers", () => {
    expect(
      launchOfferApplies({ customersSoFar: 0, closed: false }, pricingConfig)
    ).toBe(true);
    expect(
      launchOfferApplies({ customersSoFar: 19, closed: false }, pricingConfig)
    ).toBe(true);
    expect(
      launchOfferApplies({ customersSoFar: 20, closed: false }, pricingConfig)
    ).toBe(false);
    expect(
      launchOfferApplies({ customersSoFar: 25, closed: false }, pricingConfig)
    ).toBe(false);
  });

  it("closes early when closed manually", () => {
    expect(
      launchOfferApplies({ customersSoFar: 3, closed: true }, pricingConfig)
    ).toBe(false);
  });
});
