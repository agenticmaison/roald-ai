import { setLogWriter } from "@repo/log";
import { afterAll, describe, expect, it, vi } from "vitest";
import { handleRunRequest, hasCronSecret } from "./route";
import type { RunSummary } from "./runner";

const SECRET = "s".repeat(40);
const summary: RunSummary = {
  claimed: 1,
  done: 1,
  expired: 0,
  failed: 0,
  lost: 0,
  retried: 0,
};
const restore = setLogWriter(() => undefined);
afterAll(() => {
  setLogWriter(restore);
});

const request = (authorization?: string) =>
  new Request("http://localhost/api/jobs/run", {
    headers: authorization ? { authorization } : {},
  });

describe("jobs route", () => {
  it.each([
    ["no header", undefined],
    ["a wrong secret", "Bearer wrong"],
    ["the secret without Bearer", SECRET],
    ["a longer secret", `Bearer ${SECRET}x`],
  ])("rejects %s with 401 and runs nothing", async (_label, header) => {
    const run = vi.fn(() => Promise.resolve(summary));
    const response = await handleRunRequest(request(header), {
      secret: SECRET,
      run,
    });
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(run).not.toHaveBeenCalled();
  });

  it("rejects everything when no secret is configured", async () => {
    const run = vi.fn(() => Promise.resolve(summary));
    const response = await handleRunRequest(request("Bearer "), {
      secret: undefined,
      run,
    });
    expect(response.status).toBe(401);
    expect(hasCronSecret(request("Bearer undefined"), "")).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  it("runs jobs with the right secret", async () => {
    const run = vi.fn(() => Promise.resolve(summary));
    const response = await handleRunRequest(request(`Bearer ${SECRET}`), {
      secret: SECRET,
      run,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual(summary);
    expect(run).toHaveBeenCalledOnce();
  });

  it("returns 500 without details when the run fails", async () => {
    const run = vi.fn(() =>
      Promise.reject(new Error("database down: secret detail"))
    );
    const response = await handleRunRequest(request(`Bearer ${SECRET}`), {
      secret: SECRET,
      run,
    });
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("secret detail");
  });
});
