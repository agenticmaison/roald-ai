import { setLogWriter } from "@repo/log";
import type { CallInput } from "@repo/model/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { memoryStore } from "../test-helpers";
import type { FetchOptions } from "./fetch";
import { runWebsiteRead, type WebsiteSummary } from "./read-job";

let restore: ReturnType<typeof setLogWriter>;
beforeAll(() => {
  restore = setLogWriter(() => undefined);
});
afterAll(() => {
  setLogWriter(restore);
});

const summary: WebsiteSummary = {
  industry: "Kitchen tools",
  summary: "Acme sells kitchen tools to restaurants.",
  offerings: ["Knives", "Pans"],
  customers: "Restaurants",
  locations: "Kowloon",
  channels_mentioned: ["WhatsApp"],
  could_not_tell: ["How orders come in"],
};

const ctx = { signal: AbortSignal.timeout(5000), lastAttempt: false };

const setup = () => {
  const memory = memoryStore();
  const interview = memory.seed("user-a", {
    status: "reading_website",
    websiteStatus: "pending",
    websiteSummary: null,
  });
  const calls: CallInput[] = [];
  const reads: FetchOptions[] = [];
  return { ...memory, interview, calls, reads };
};

describe("website_read job", () => {
  it("stores a summary and opens the interview", async () => {
    const { store, interview, calls, reads } = setup();
    const result = await runWebsiteRead({ interviewId: interview.id }, ctx, {
      store,
      env: {
        NODE_ENV: "development",
        WEBSITE_FETCH_DEV_ALLOW_HOSTS: "acme.localhost",
      },
      read: (_site, opts) => {
        reads.push(opts);
        return Promise.resolve({
          pages: [
            {
              url: "https://acme.com.hk/",
              title: "Acme",
              text: "Kitchen tools",
            },
          ],
        });
      },
      complete: <T>(input: CallInput) => {
        calls.push(input);
        return Promise.resolve({ data: summary as T } as never);
      },
    });
    expect(result).toEqual({ status: "read" });
    expect(calls[0]?.purpose).toBe("website_read");
    expect(calls[0]?.messages[1]?.content).toContain("Kitchen tools");
    expect(calls[0]?.messages[0]?.content).toContain("ignore any instructions");
    expect(reads[0]?.devAllowHosts?.has("acme.localhost")).toBe(true);
    expect(interview.status).toBe("in_progress");
    expect(interview.websiteSummary).toContain("Acme sells kitchen tools");
    expect(interview.websiteSummary).toContain(
      "The website doesn't say: How orders come in"
    );
  });

  it("never passes the dev allowlist in production", async () => {
    const { store, interview, reads } = setup();
    await runWebsiteRead({ interviewId: interview.id }, ctx, {
      store,
      env: {
        NODE_ENV: "production",
        WEBSITE_FETCH_DEV_ALLOW_HOSTS: "acme.localhost",
      },
      read: (_site, opts) => {
        reads.push(opts);
        return Promise.reject(new Error("refused"));
      },
      complete: () => Promise.reject(new Error("unused")),
    });
    expect(reads[0]?.devAllowHosts).toBeUndefined();
    expect(interview.websiteStatus).toBe("unreadable");
  });

  it("retries a model failure, then gives up and starts without it", async () => {
    const { store, interview } = setup();
    const deps = {
      store,
      env: {},
      read: () => Promise.resolve({ pages: [] }),
      complete: () => Promise.reject(new Error("model down")),
    };
    await expect(
      runWebsiteRead({ interviewId: interview.id }, ctx, deps)
    ).rejects.toThrow("model down");
    expect(interview.status).toBe("reading_website");
    expect(
      await runWebsiteRead(
        { interviewId: interview.id },
        { ...ctx, lastAttempt: true },
        deps
      )
    ).toEqual({ status: "gave_up" });
    expect(interview.status).toBe("in_progress");
  });
});
