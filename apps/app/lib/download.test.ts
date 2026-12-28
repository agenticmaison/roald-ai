import { describe, expect, it } from "vitest";
import { fileName } from "./download";

describe("fileName", () => {
  it("holds nothing a header can't", () => {
    expect(fileName("Harbour Packaging interview", "txt")).toBe(
      "harbour-packaging-interview.txt"
    );
    expect(fileName('Tea"\r\nSet-Cookie: 茶 proposals', "md")).toBe(
      "tea-set-cookie-proposals.md"
    );
    expect(fileName("茶行 interview", "txt")).toBe("interview.txt");
  });
});
