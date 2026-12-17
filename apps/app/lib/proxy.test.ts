import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "@/proxy";

const visit = (path: string) =>
  proxy(new NextRequest(new URL(path, "http://localhost:3000")));

describe("proxy", () => {
  it("lets Vercel Cron reach the jobs route without a session", () => {
    // The route checks CRON_SECRET itself; a redirect here meant no job ever ran.
    const response = visit("/api/jobs/run");
    expect(response.headers.get("location")).toBeNull();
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
