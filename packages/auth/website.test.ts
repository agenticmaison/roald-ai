import { describe, expect, it } from "vitest";
import { normaliseWebsite } from "./website";

describe("normaliseWebsite", () => {
  it.each([
    ["example.com", "example.com"],
    ["Example.COM", "example.com"],
    ["www.example.com.hk", "example.com.hk"],
    ["https://www.example.com.hk/about?x=1#top", "example.com.hk"],
    ["HTTP://Shop.Example.hk:8080/", "shop.example.hk"],
    ["  example.org  ", "example.org"],
    ["example.com.", "example.com"],
    ["www.www.example.com", "www.example.com"],
    ["例子.香港", "xn--fsqu00a.xn--j6w193g"],
  ])("normalises %s to %s", (input, host) => {
    expect(normaliseWebsite(input)).toBe(host);
  });

  it("keeps www when it is the whole name", () => {
    expect(normaliseWebsite("www.com")).toBe("www.com");
  });

  it.each([
    "",
    "   ",
    "localhost",
    "http://localhost:3000",
    "example",
    "ftp://example.com",
    "mailto:someone@example.com",
    "javascript:alert(1)",
    "https://user:pass@example.com",
    "http://192.168.1.1",
    "http://[::1]/",
    "exa mple.com",
    "example.c",
    "example.123",
    "-bad.example.com",
    "https://",
  ])("rejects %j", (input) => {
    expect(normaliseWebsite(input)).toBeNull();
  });
});
