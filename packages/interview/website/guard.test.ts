import { describe, expect, it } from "vitest";
import { isPublicAddress, parseDevAllowHosts, refuseUrl } from "./guard";

describe("isPublicAddress", () => {
  it.each([
    "127.0.0.1",
    "127.1.2.3",
    "10.0.0.5",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    "::ffff:7f00:1",
    "64:ff9b::a00:1",
    "2001:db8::1",
    "not-an-ip",
  ])("refuses %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each([
    "93.184.215.14",
    "8.8.8.8",
    "203.0.114.1",
    "2606:4700::1111",
    "::ffff:8.8.8.8",
  ])("allows %s", (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });
});

describe("refuseUrl", () => {
  const check = (url: string, allow?: string) =>
    refuseUrl(new URL(url), { devAllowHosts: parseDevAllowHosts(allow) });

  it("allows ordinary http(s) websites", () => {
    expect(check("https://acme.com.hk/about")).toBeNull();
    expect(check("http://acme.com.hk")).toBeNull();
  });

  it("refuses other schemes, user info and odd ports", () => {
    expect(check("ftp://acme.com.hk")).toBe("scheme");
    expect(check("file:///etc/passwd")).toBe("scheme");
    expect(check("https://user:pw@acme.com.hk")).toBe("userinfo");
    expect(check("https://acme.com.hk:8443")).toBe("port");
    expect(check("http://acme.com.hk:22")).toBe("port");
  });

  it("refuses private IP literals and localhost names", () => {
    expect(check("http://127.0.0.1/")).toBe("private_address");
    expect(check("http://[::1]/")).toBe("private_address");
    expect(check("http://169.254.169.254/latest/meta-data")).toBe(
      "private_address"
    );
    expect(check("http://localhost/")).toBe("private_address");
    expect(check("http://shop.localhost/")).toBe("private_address");
  });

  it("lets a dev-allowlisted host through, port included", () => {
    expect(
      check("http://acme-test.localhost:4020/", "acme-test.localhost")
    ).toBeNull();
    expect(check("http://other.localhost:4020/", "acme-test.localhost")).toBe(
      "port"
    );
  });
});
