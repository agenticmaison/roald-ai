import { describe, expect, it } from "vitest";
import { parseSignUpClick } from "./click";

describe("parseSignUpClick", () => {
  it("reads the beacon", () => {
    expect(parseSignUpClick('{"first":true,"locale":"zh-Hant"}')).toEqual({
      first: true,
      locale: "zh-Hant",
    });
  });

  it("refuses anything else", () => {
    for (const body of [
      "",
      "null",
      "[]",
      '{"first":true}',
      '{"first":"yes","locale":"en"}',
      '{"first":true,"locale":"fr"}',
    ]) {
      expect(parseSignUpClick(body), body).toBeNull();
    }
  });
});
