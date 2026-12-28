import { describe, expect, it } from "vitest";
import { type PricingInputs, priceBuild } from "./price.ts";
import { pricingConfig } from "./pricing-config.ts";

const price = (inputs: PricingInputs) => priceBuild(inputs, pricingConfig);

const standard = (system: string) => ({
  difficulty: "standard" as const,
  system,
});
const complex = (system: string) => ({
  difficulty: "complex" as const,
  system,
});
const named = (...names: string[]) => names.map((name) => ({ name }));

const sample: PricingInputs = {
  channels: ["web", "email"],
  connections: [standard("Xero"), standard("Shopify")],
  dataSources: named("Bank CSV", "Orders"),
  userRoles: named("Accounts clerk"),
};

describe("priceBuild", () => {
  it("matches the worked examples", () => {
    expect(
      price({
        channels: ["web"],
        connections: [standard("Xero")],
        dataSources: named("Bank CSV"),
        userRoles: named("Owner"),
      }).originalPrice
    ).toBe(19_000);
    expect(price(sample)).toMatchObject({
      originalPrice: 28_000,
      outOfBounds: false,
    });
    expect(
      price({
        channels: ["web", "whatsapp"],
        connections: [standard("Xero"), standard("Shopify"), complex("ERP")],
        dataSources: named("a", "b", "c", "d"),
        userRoles: named("x", "y", "z"),
      }).originalPrice
    ).toBe(48_000);
  });

  it("is the same in any order, and counts what is listed twice once", () => {
    const again = price({
      channels: ["email", "web", "email"],
      connections: [standard("Shopify"), standard("  xero "), standard("Xero")],
      dataSources: named("Orders", "Bank CSV", "Orders"),
      userRoles: named("ACCOUNTS  CLERK", "Accounts clerk"),
    });
    const once = price(sample);
    expect(again.originalPrice).toBe(once.originalPrice);
    expect(again.breakdown.map((i) => [i.kind, i.amount])).toEqual(
      once.breakdown.map((i) => [i.kind, i.amount])
    );
  });

  it("counts a connection listed with two difficulties as complex", () => {
    for (const connections of [
      [standard("Xero"), complex("Xero")],
      [complex("Xero"), standard("Xero")],
    ]) {
      expect(
        price({ ...sample, connections }).breakdown.filter(
          (i) => i.kind === "connection"
        )
      ).toEqual([
        {
          amount: 10_000,
          difficulty: "complex",
          kind: "connection",
          name: "Xero",
        },
      ]);
    }
  });

  it("adds the lines up, then rounds halves up to the nearest HK$1,000", () => {
    const { breakdown, originalPrice, subtotal } = price(sample);
    expect(breakdown.reduce((sum, i) => sum + i.amount, 0)).toBe(subtotal);
    expect(subtotal).toBe(27_500);
    expect(originalPrice).toBe(28_000);
  });

  it("flags a price above the cap, but still gives it", () => {
    expect(
      price({
        channels: ["web"],
        connections: ["A", "B", "C", "D", "E"].map(complex),
        dataSources: named("x"),
        userRoles: named("Owner"),
      })
    ).toMatchObject({ originalPrice: 63_000, outOfBounds: true });
    const atCap = { ...pricingConfig, cap: 28_000 };
    expect(priceBuild(sample, atCap).outOfBounds).toBe(false);
  });
});
