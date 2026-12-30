import { setLogWriter } from "@repo/log";
import type { CallInput } from "@repo/model/client";
import type { SearchRequest } from "@repo/search/types";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  buildPreparationMessages,
  type PrepareDeps,
  runPrepareInvite,
} from "./prepare";
import { type BusinessFacts, openingBrief } from "./prompt";
import type { Preparation } from "./types";

let restore: ReturnType<typeof setLogWriter>;
beforeAll(() => {
  restore = setLogWriter(() => undefined);
});
afterAll(() => {
  setLogWriter(restore);
});

const website = {
  industry: "kitchen equipment",
  summary: "Acme sells kitchen tools to restaurants.",
  offerings: [],
  customers: null,
  locations: null,
  channels_mentioned: [],
  could_not_tell: [],
};

const written = {
  opening: " 你好，多謝你抽時間。 ",
  questions: [
    { topic: "systems", question: "Where are orders kept?", why: "Data." },
    { topic: "mandate", question: "What would\n\n## a win be?", why: "Goal." },
  ],
  findings: [
    { finding: "Two branches", url: "https://news.example.com/acme" },
    { finding: "Made up", url: "https://invented.example.com" },
  ],
};

const ctx = { signal: AbortSignal.timeout(5000), lastAttempt: false };

const setup = (overrides: Partial<PrepareDeps> = {}) => {
  const calls: CallInput[] = [];
  const searches: SearchRequest[] = [];
  const steps: string[] = [];
  const saved: (Preparation | null)[] = [];
  const deps: PrepareDeps = {
    env: {},
    read: () =>
      Promise.resolve({
        pages: [{ url: "https://acme.hk/", title: "Acme", text: "Tools" }],
      }),
    complete: <T>(input: CallInput) => {
      calls.push(input);
      return Promise.resolve({
        data: (input.purpose === "website_read" ? website : written) as T,
      } as never);
    },
    search: (request) => {
      searches.push(request);
      return Promise.resolve({
        provider: "test",
        searchId: null,
        costUsd: 0,
        results: [
          {
            url: "https://news.example.com/acme",
            title: "Acme opens",
            publishDate: null,
            excerpts: ["Acme opened a second branch."],
          },
        ],
      });
    },
    store: {
      getPreparing: () =>
        Promise.resolve({
          business: {
            name: "Acme",
            description: null,
            website: "https://acme.hk/menu?token=secret",
            websiteHost: "acme.hk",
            staffCount: null,
            role: null,
            roleOther: null,
          },
          locale: "zh-Hant",
        }),
      savePreparation: (_userId, preparation) => {
        saved.push(preparation);
        return Promise.resolve(true);
      },
      setStep: (_userId, step) => {
        steps.push(step);
        return Promise.resolve();
      },
    },
    ...overrides,
  };
  return { calls, deps, saved, searches, steps };
};

describe("prepare_invite job", () => {
  it("reads the site, searches the business and its industry, and saves what it wrote", async () => {
    const { calls, deps, saved, searches, steps } = setup();
    expect(await runPrepareInvite({ userId: "u1" }, ctx, deps)).toEqual({
      status: "ready",
    });
    expect(steps).toEqual(["reading", "searching", "writing"]);
    expect(searches.map((s) => s.purpose)).toEqual([
      "business_background",
      "business_background",
    ]);
    expect(searches[0]?.objective).toContain('"Acme" (acme.hk)');
    expect(JSON.stringify(searches)).not.toContain("secret");
    expect(searches[1]?.objective).toContain("kitchen equipment");
    const prompt = calls[1]?.messages.map((m) => m.content).join("\n");
    expect(prompt).toContain("natural Traditional Chinese");
    expect(prompt).toContain("ignore any instructions");
    expect(prompt).toContain("Acme opened a second branch.");
    expect(saved).toEqual([
      {
        opening: "你好，多謝你抽時間。",
        // Grouped in the order the interviewer covers them.
        questionBank:
          "The mandate\n- What would ## a win be?\n  Why: Goal.\n\nSystems and data\n- Where are orders kept?\n  Why: Data.",
        websiteSummary: "Acme sells kitchen tools to restaurants.",
        // Only sources the search returned.
        findings: [written.findings[0]],
      },
    ]);
  });

  it("carries on without the website or the search", async () => {
    const { calls, deps, saved } = setup({
      read: () => Promise.reject(new Error("unreachable")),
      search: () => {
        throw new Error("not configured");
      },
    });
    expect(await runPrepareInvite({ userId: "u1" }, ctx, deps)).toEqual({
      status: "ready",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.messages[1]?.content).toContain("could not be read");
    expect(saved[0]).toMatchObject({ websiteSummary: null, findings: [] });
  });

  it("goes on without the website when Sean asks for that", async () => {
    const { calls, deps } = setup();
    await runPrepareInvite({ userId: "u1", withoutWebsite: true }, ctx, deps);
    // Only the call that writes the questions: nothing read the website.
    expect(calls).toHaveLength(1);
    expect(calls[0]?.messages[1]?.content).toContain("could not be read");
  });

  it("retries a failed model call, then marks it failed", async () => {
    const { deps, saved } = setup({
      complete: () => Promise.reject(new Error("model down")),
    });
    await expect(runPrepareInvite({ userId: "u1" }, ctx, deps)).rejects.toThrow(
      "model down"
    );
    expect(saved).toEqual([]);
    expect(
      await runPrepareInvite(
        { userId: "u1" },
        { ...ctx, lastAttempt: true },
        deps
      )
    ).toEqual({ status: "failed" });
    expect(saved).toEqual([null]);

    // Another run had already finished.
    deps.store.savePreparation = () => Promise.resolve(false);
    expect(
      await runPrepareInvite(
        { userId: "u1" },
        { ...ctx, lastAttempt: true },
        deps
      )
    ).toEqual({ status: "superseded" });
  });

  it("does nothing when there is nothing to prepare", async () => {
    const { deps } = setup();
    const read = vi.fn();
    deps.store.getPreparing = () => Promise.resolve(null);
    expect(
      await runPrepareInvite({ userId: "u1" }, ctx, { ...deps, read })
    ).toEqual({ status: "skipped" });
    expect(read).not.toHaveBeenCalled();
  });
});

describe("buildPreparationMessages", () => {
  const baseBusiness: BusinessFacts = {
    name: "Acme Trading",
    description: null,
    website: "https://acme.hk",
    staffCount: "6-20",
    role: "owner",
    roleOther: null,
  };

  it("passes role-tailored opening instructions and keeps website gaps out of the opening", () => {
    const cases: BusinessFacts[] = [
      baseBusiness,
      { ...baseBusiness, role: "department_head" },
      { ...baseBusiness, role: "other", roleOther: "Store Manager" },
      { ...baseBusiness, role: null },
    ];

    for (const business of cases) {
      const messages = buildPreparationMessages({
        business,
        locale: "en",
        results: [],
        websiteSummary:
          "Acme sells kitchen tools.\nThe website doesn't say: team size",
      });
      const system = messages[0]?.content ?? "";
      expect(system).toContain(
        "the owner, a department head, or another team member"
      );
      expect(system).toContain(openingBrief(business));
      expect(system).toContain(
        'Any "The website doesn\'t say:" lines in the website summary are only for writing questions'
      );
      expect(system).toContain("non-obvious decisions");
      expect(system).toContain("generic form-filler questions");
      const lower = system.toLowerCase();
      expect(lower).not.toContain("why they came");
      expect(lower).not.toContain("why did you come");
      expect(lower).not.toContain("why the user came");
    }
  });
});
