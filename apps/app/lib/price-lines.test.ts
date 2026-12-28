import { describe, expect, it } from "vitest";
import { priceLines } from "./price-lines";

describe("priceLines", () => {
  it("adds up to the full price, with data and roles on one line each", () => {
    const lines = priceLines({
      full: 25_000,
      overLimit: false,
      items: [
        { kind: "base", name: null, amount: 8000 },
        {
          kind: "connection",
          name: "Xero",
          difficulty: "standard",
          amount: 6000,
        },
        { kind: "dataSource", name: "stock", amount: 2000 },
        { kind: "dataSource", name: "prices", amount: 2000 },
        { kind: "userRole", name: "Sales", amount: 1500 },
        { kind: "channel", name: "whatsapp", amount: 4000 },
        { kind: "channel", name: "web", amount: 1000 },
      ],
    });
    expect(lines.map(({ amount, label }) => `${label} ${amount}`)).toEqual([
      "Base 8000",
      "WhatsApp 4000",
      "Web page 1000",
      "Xero 6000",
      "Data: stock, prices 4000",
      "1 user role 1500",
      "Rounding 500",
    ]);
    expect(lines.reduce((sum, { amount }) => sum + amount, 0)).toBe(25_000);
  });
});
