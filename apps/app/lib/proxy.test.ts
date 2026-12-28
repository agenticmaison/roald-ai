import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";

const visit = (path: string) =>
  proxy(new NextRequest(new URL(path, "http://localhost:3000")));

describe("proxy", () => {
  it("lets the jobs cron reach the jobs route without a session", () => {
    // The route checks CRON_SECRET itself; a redirect here meant no job ever ran.
    const response = visit("/api/jobs/run");
    expect(response.headers.get("location")).toBeNull();
  });

  it("lets Cal.com tell us about a booking without a session", () => {
    // The route checks its signature.
    expect(visit("/api/calls").headers.get("location")).toBeNull();
  });

  it("remembers the language a link asks for, and drops it from the address", () => {
    const response = visit("/reset-password?token=t&locale=zh-Hant");
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/reset-password?token=t"
    );
    expect(response.cookies.get("NEXT_LOCALE")?.value).toBe("zh-Hant");
    // An unknown one is ignored.
    expect(visit("/sign-in?locale=fr").headers.get("location")).toBeNull();
  });

  it("lets a new visitor create an account and confirm it", () => {
    for (const path of ["/create-account", "/confirm"]) {
      expect(visit(path).headers.get("location")).toBeNull();
    }
    for (const path of ["/code", "/business", "/interest"]) {
      expect(visit(path).headers.get("location")).toBe(
        "http://localhost:3000/sign-in"
      );
    }
  });

  it("sends a signed-out visitor to /sign-in", () => {
    expect(visit("/interview").headers.get("location")).toBe(
      "http://localhost:3000/sign-in"
    );
    expect(visit("/api/jobs/runner").headers.get("location")).toBe(
      "http://localhost:3000/sign-in"
    );
  });
});
