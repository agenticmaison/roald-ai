import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  FetchRefusedError,
  fetchPage,
  guardedLookup,
  readWebsite,
} from "./fetch";

// A local site. The guard must refuse it unless the host is dev-allowlisted.
let server: Server;
let port = 0;
const HOST = "acme-test.localhost";

const PAGES: Record<string, string> = {
  "/": `<html><head><title>Acme Trading</title><meta name="description" content="Kitchen tools for restaurants."></head>
    <body><script>alert(1)</script><nav><a href="/about">About us</a> <a href="/products">Products</a>
    <a href="/login">Log in</a> <a href="https://elsewhere.example/">Partner</a> <a href="/brochure.pdf">PDF</a></nav>
    <h1>Acme &amp; Co</h1><p>We supply kitchen tools to restaurants in Kowloon.</p></body></html>`,
  "/about": "<html><body><p>Founded in 1998. Twelve staff.</p></body></html>",
  "/products": "<html><body><p>Knives, pans and trays.</p></body></html>",
};

beforeAll(async () => {
  server = createServer((request, response) => {
    const path = request.url ?? "/";
    if (path === "/redirect-private") {
      response.writeHead(302, {
        location: "http://169.254.169.254/latest/meta-data",
      });
      response.end();
      return;
    }
    const page = PAGES[path];
    response.writeHead(page ? 200 : 404, {
      "content-type": "text/html; charset=utf-8",
    });
    response.end(page ?? "missing");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(() => {
  server.close();
});

const allow = new Set([HOST]);

describe("the SSRF guard on fetches", () => {
  it("refuses loopback by IP literal", async () => {
    await expect(
      fetchPage(new URL(`http://127.0.0.1:${port}/`))
    ).rejects.toBeInstanceOf(FetchRefusedError);
  });

  it("refuses a name that resolves to loopback", async () => {
    // "localhost" resolves to 127.0.0.1 / ::1; port 80 so only the lookup decides.
    await expect(fetchPage(new URL("http://localhost/"))).rejects.toThrow();
    const lookup = guardedLookup();
    const error = await new Promise<NodeJS.ErrnoException | null>((resolve) => {
      lookup("localhost", { all: true }, (err) => resolve(err));
    });
    expect(error?.code).toBe("ERR_PRIVATE_ADDRESS");
  });

  it("refuses a redirect to a private address", async () => {
    await expect(
      fetchPage(new URL(`http://${HOST}:${port}/redirect-private`), {
        devAllowHosts: allow,
      })
    ).rejects.toMatchObject({ reason: "private_address" });
  });

  it("refuses the local site without the dev allowlist", async () => {
    await expect(
      fetchPage(new URL(`http://${HOST}:${port}/`))
    ).rejects.toMatchObject({
      reason: "port",
    });
  });
});

describe("readWebsite", () => {
  it("reads the homepage and same-site pages as text", async () => {
    const site = await readWebsite(`http://${HOST}:${port}`, {
      devAllowHosts: allow,
    });
    expect(site.pages.map((p) => new URL(p.url).pathname)).toEqual([
      "/",
      "/about",
      "/products",
    ]);
    const home = site.pages[0];
    expect(home?.title).toBe("Acme Trading");
    expect(home?.text).toContain("Kitchen tools for restaurants.");
    expect(home?.text).toContain("Acme & Co");
    expect(home?.text).not.toContain("alert(1)");
    expect(site.pages[1]?.text).toContain("Twelve staff");
  });
});
