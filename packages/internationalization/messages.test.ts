import { describe, expect, it } from "vitest";
import en from "./messages/en.json" with { type: "json" };
import zhHant from "./messages/zh-Hant.json" with { type: "json" };

const keysOf = (value: unknown, prefix = ""): string[] => {
  if (value === null || typeof value !== "object") {
    return [prefix];
  }
  return Object.entries(value).flatMap(([key, child]) =>
    keysOf(child, prefix ? `${prefix}.${key}` : key)
  );
};

describe("message files", () => {
  it("have the same keys in English and Traditional Chinese", () => {
    expect(keysOf(zhHant).sort()).toEqual(keysOf(en).sort());
  });

  it("have no empty strings", () => {
    for (const messages of [en, zhHant]) {
      const empty = keysOf(messages).filter((key) => {
        const value = key
          .split(".")
          .reduce<unknown>(
            (node, part) => (node as Record<string, unknown>)[part],
            messages
          );
        return typeof value === "string" && value.trim() === "";
      });
      expect(empty).toEqual([]);
    }
  });
});
