import { describe, expect, it } from "vitest";
import { BACKOFF_MAX_MS, backoffMs } from "./queue";

describe("backoffMs", () => {
  it("doubles from 30 s and caps at 1 h", () => {
    expect([1, 2, 3, 4].map(backoffMs)).toEqual([
      30_000, 60_000, 120_000, 240_000,
    ]);
    expect(backoffMs(50)).toBe(BACKOFF_MAX_MS);
  });
});
