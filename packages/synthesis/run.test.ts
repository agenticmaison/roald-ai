import { setLogWriter } from "@repo/log";
import { ModelHttpError } from "@repo/model/errors";
import { type PricingConfig, pricingConfig, type Scope } from "@repo/scope";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { synthesisReply } from "../model/dev/fake-synthesis.ts";
import { handleSynthesisJob } from "./job";
import { pricingVersion } from "./pricing";
import { runSynthesis } from "./run";
import { completeRecord, finishedInterview, setup } from "./test-helpers";

const logs: string[] = [];
let restore: ReturnType<typeof setLogWriter>;
beforeAll(() => {
  restore = setLogWriter((line) => logs.push(line));
});
afterAll(() => {
  setLogWriter(restore);
});

const job = (attempts: number, maxAttempts = 5) => ({
  signal: new AbortController().signal,
  job: { attempts, maxAttempts },
});

describe("runSynthesis", () => {
  it("turns the record into three priced options with a pick and rejected candidates", async () => {
    const t = setup();
    const synthesis = await t.store.ensureFirstRound(t.interview.id);
    await expect(runSynthesis(synthesis.id, t.deps)).resolves.toEqual({
      status: "complete",
    });

    const done = await t.store.getSynthesis(synthesis.id);
    expect(done?.status).toBe("complete");
    const options = await t.store.listOptions(synthesis.id);
    expect(options.map((o) => o.scope.name)).toEqual([
      "Order inbox",
      "Stock check",
      "Payment chaser",
    ]);
    // The strongest first build, not the biggest prize.
    expect(options.filter((o) => o.isPick).map((o) => o.scope.name)).toEqual([
      "Payment chaser",
    ]);
    expect(done?.result?.pick?.option).toBe(3);
    expect(options.every((o) => o.originalPrice <= pricingConfig.cap)).toBe(
      true
    );
    expect(options[0]?.launchPrice).toBe(options[0]?.price.launchPrice);
    expect(options[0]?.pricingConfigVersion).toBe(
      pricingVersion(pricingConfig)
    );

    // Code owns the delivery date (four weeks, HK time) and the sources.
    expect(options.map((o) => o.scope.deliveryDate)).toEqual([
      "2027-01-14",
      "2027-01-14",
      "2027-01-14",
    ]);
    expect(
      options[0]?.scope.pricingInputs.connections[0]?.sourceUrls[0]
    ).toContain("developers.facebook.com");

    // One line per rejected candidate, with the reason.
    expect(done?.rejectedCandidates.map((r) => [r.name, r.reason])).toEqual([
      ["Courier status reader", "It would read a website's screens."],
      [
        "Supplier portal sync",
        "It connects to a system with no published, documented way to connect (KitchenPro supplier portal).",
      ],
      [
        "Daily order summary",
        "Solves the same problem as Order inbox, which ranks higher.",
      ],
    ]);
    // Research saved per system, with the queries, for the reviewer.
    expect(done?.researchSources.map((r) => [r.system, r.documented])).toEqual([
      ["WhatsApp Business Platform", true],
      ["Microsoft 365 Excel", true],
      ["KitchenPro supplier portal", false],
    ]);
    expect(done?.researchSources[0]?.queries.length).toBeGreaterThan(0);
    expect(t.searchUsage).toHaveLength(3);
    expect(
      t.calls.filter((c) => c.purpose === "research").map((c) => c.name)
    ).toEqual([
      "synthesis_research",
      "synthesis_research",
      "synthesis_research",
    ]);
    expect(t.notices).toEqual([
      expect.objectContaining({ synthesisId: synthesis.id, locale: "en" }),
    ]);
    expect(done?.notifiedAt).not.toBeNull();
  });

  it("refuses a record without the mandate or the number, for good", async () => {
    const record = completeRecord();
    record.number.value_as_stated = null;
    const t = setup({ interview: finishedInterview({ record }) });
    const synthesis = await t.store.ensureFirstRound(t.interview.id);
    await expect(
      handleSynthesisJob({ interviewId: t.interview.id }, job(1), t.deps)
    ).rejects.toThrow("record_incomplete");
    expect((await t.store.getSynthesis(synthesis.id))?.status).toBe("failed");
    expect(t.calls).toHaveLength(0);
    expect(logs.some((l) => l.includes('"msg":"synthesis.failed"'))).toBe(true);
  });

  it("resumes after a failed step without redoing the paid calls", async () => {
    let failScoring = true;
    const t = setup({
      override: (name) => {
        if (name === "synthesis_score" && failScoring) {
          failScoring = false;
          return new ModelHttpError(503);
        }
        return;
      },
    });
    await expect(
      handleSynthesisJob({ interviewId: t.interview.id }, job(1), t.deps)
    ).rejects.toBeInstanceOf(ModelHttpError);
    const midway = await t.store.latestSynthesis(t.interview.id);
    expect(midway?.status).toBe("running");
    expect(midway?.error).toBe("model_http_503");
    expect(Object.keys(midway?.steps ?? {})).toEqual(
      expect.arrayContaining(["record", "map", "candidates"])
    );
    const before = t.calls.length;
    const searchesBefore = t.searchUsage.length;

    await handleSynthesisJob({ interviewId: t.interview.id }, job(2), t.deps);
    const after = t.calls.slice(before).map((c) => c.name);
    expect(after).not.toContain("synthesis_map");
    expect(after).not.toContain("synthesis_candidates");
    expect(after).not.toContain("synthesis_research");
    expect(after[0]).toBe("synthesis_score");
    expect(t.searchUsage.length).toBe(searchesBefore);
    expect((await t.store.latestSynthesis(t.interview.id))?.status).toBe(
      "complete"
    );
  });

  it("resumes a failed round Sean re-queues from its saved steps, without redoing finished ones", async () => {
    let scoringDown = true;
    const t = setup({
      override: (name) =>
        name === "synthesis_score" && scoringDown
          ? new ModelHttpError(503)
          : undefined,
    });
    // The last attempt fails: the round is failed for good.
    await expect(
      handleSynthesisJob({ interviewId: t.interview.id }, job(5, 5), t.deps)
    ).rejects.toThrow();
    const failed = await t.store.latestSynthesis(t.interview.id);
    expect(failed?.status).toBe("failed");
    // A job for a failed round does nothing until it is re-queued.
    const callsBefore = t.calls.length;
    await expect(
      handleSynthesisJob(
        { interviewId: t.interview.id, synthesisId: failed?.id },
        job(1),
        t.deps
      )
    ).resolves.toEqual({ status: "already_failed" });
    expect(t.calls.length).toBe(callsBefore);

    const requeued = await t.store.requeue(
      failed?.id as string,
      "sean@example.com"
    );
    expect(requeued).toMatchObject({ status: "queued", error: null });
    expect(t.retries).toEqual([
      {
        synthesisId: failed?.id,
        operatorEmail: "sean@example.com",
        previousError: "model_http_503",
      },
    ]);
    expect(t.enqueued.at(-1)).toEqual({
      interviewId: t.interview.id,
      synthesisId: failed?.id,
    });
    scoringDown = false;
    const searchesBefore = t.searchUsage.length;
    await handleSynthesisJob(
      t.enqueued.at(-1) as { interviewId: string; synthesisId: string },
      job(1),
      t.deps
    );
    const after = t.calls.slice(callsBefore).map((c) => c.name);
    expect(after[0]).toBe("synthesis_score");
    for (const done of [
      "synthesis_map",
      "synthesis_candidates",
      "synthesis_research",
    ]) {
      expect(after).not.toContain(done);
    }
    expect(t.searchUsage.length).toBe(searchesBefore);
    expect((await t.store.latestSynthesis(t.interview.id))?.status).toBe(
      "complete"
    );
    // Only a failed round can be re-queued.
    expect(
      await t.store.requeue(failed?.id as string, "sean@example.com")
    ).toBeNull();
  });

  it("marks the round failed on the last attempt and tells Sean in the log", async () => {
    const t = setup({
      override: (name) =>
        name === "synthesis_map" ? new ModelHttpError(500) : undefined,
    });
    logs.length = 0;
    await expect(
      handleSynthesisJob({ interviewId: t.interview.id }, job(5, 5), t.deps)
    ).rejects.toThrow();
    const failed = await t.store.latestSynthesis(t.interview.id);
    expect(failed?.status).toBe("failed");
    const line = logs.find((l) => l.includes("synthesis.failed"));
    expect(JSON.parse(line as string)).toMatchObject({
      level: "error",
      alert: "sean",
      code: "model_http_500",
    });
  });

  it("asks again once with the problems when a reply fails validation", async () => {
    const t = setup({
      override: (name, _messages, call) =>
        name === "synthesis_map" && call === 1 ? { workflows: [] } : undefined,
    });
    const synthesis = await t.store.ensureFirstRound(t.interview.id);
    await runSynthesis(synthesis.id, t.deps);
    const maps = t.calls.filter((c) => c.name === "synthesis_map");
    expect(maps).toHaveLength(2);
    expect(maps[1]?.messages.at(-1)?.content).toContain(
      "Your previous reply was not valid"
    );
    expect(maps[1]?.messages.at(-1)?.content).toContain("workflows");
  });

  it("retries a semantically invalid reply (an invented research source) once, then fails the attempt", async () => {
    const t = setup({
      override: (name, messages) => {
        if (name !== "synthesis_research") {
          return;
        }
        const reply = synthesisReply(name, messages) as {
          sources: { url: string; title: string; shows: string }[];
        };
        return {
          ...reply,
          sources: [
            { url: "https://example.com/made-up", title: "x", shows: "y" },
          ],
        };
      },
    });
    const synthesis = await t.store.ensureFirstRound(t.interview.id);
    await expect(runSynthesis(synthesis.id, t.deps)).rejects.toThrow(
      "invalid_output"
    );
    expect(t.calls.filter((c) => c.name === "synthesis_research")).toHaveLength(
      2
    );
  });

  it("shrinks an over-cap scope, and replaces the candidate when shrinking isn't enough", async () => {
    // A tiny cap: anything with a connection is over it.
    const config: PricingConfig = { ...pricingConfig, cap: 16_000 };
    const t = setup();
    t.deps.config = config;
    const synthesis = await t.store.ensureFirstRound(t.interview.id);
    await runSynthesis(synthesis.id, t.deps);
    const options = await t.store.listOptions(synthesis.id);
    expect(options.every((o) => o.originalPrice <= 16_000)).toBe(true);
    // The fake's shrink drops the connections, which brings both under.
    expect(t.calls.filter((c) => c.name === "scope")).toHaveLength(2);
    expect(
      options.map((o) => o.scope.pricingInputs.connections.length)
    ).toEqual([0, 0, 0]);
  });

  it("replaces a candidate that stays over the cap after two shrinks", async () => {
    const config: PricingConfig = { ...pricingConfig, cap: 16_000 };
    const big = (scope: Scope): Scope => ({
      ...scope,
      pricingInputs: {
        ...scope.pricingInputs,
        dataSources: Array.from({ length: 6 }, (_, i) => ({
          name: `Source ${i}`,
          description: "d",
        })),
      },
    });
    const t = setup({
      override: (name, messages) => {
        const shrinkingInbox = messages.some(
          (m) =>
            m.content.includes("SCOPE_JSON") &&
            m.content.includes('"name":"Order inbox"')
        );
        if (name === "scope" && shrinkingInbox) {
          // Shrinks of the order inbox that don't shrink enough.
          return big(synthesisReply(name, messages) as Scope);
        }
        return;
      },
    });
    t.deps.config = config;
    const synthesis = await t.store.ensureFirstRound(t.interview.id);
    await runSynthesis(synthesis.id, t.deps);
    const done = await t.store.getSynthesis(synthesis.id);
    const options = await t.store.listOptions(synthesis.id);
    expect(options.map((o) => o.scope.name)).toEqual([
      "Daily order summary",
      "Stock check",
      "Payment chaser",
    ]);
    expect(done?.rejectedCandidates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "Order inbox",
          reason: expect.stringContaining("above the cap"),
        }),
      ])
    );
  });

  it("fails for good when fewer than three different problems pass the gate", async () => {
    const t = setup({
      override: (name, messages) => {
        if (name !== "synthesis_score") {
          return;
        }
        const reply = synthesisReply(name, messages) as {
          candidates: { feasibility: { score: number; reasoning: string } }[];
        };
        return {
          candidates: reply.candidates.map((c) => ({
            ...c,
            feasibility: { score: 2, reasoning: "Messy data." },
          })),
        };
      },
    });
    await expect(
      handleSynthesisJob({ interviewId: t.interview.id }, job(1), t.deps)
    ).rejects.toThrow("too_few_options");
    expect((await t.store.latestSynthesis(t.interview.id))?.error).toBe(
      "too_few_options"
    );
  });

  it("takes the user's feedback into a later round and proposes different options", async () => {
    const t = setup();
    const first = await t.store.ensureFirstRound(t.interview.id);
    await runSynthesis(first.id, t.deps);
    const row = await t.store.insertFeedback(
      t.interview.id,
      1,
      "We don't need help with orders."
    );
    await t.store.setFollowUp(row?.id as string, "Which part?", null);
    const second = await t.store.answerFeedback(row?.id as string, "Quotes.");
    expect(second?.round).toBe(2);
    expect(t.enqueued).toEqual([
      { interviewId: t.interview.id, synthesisId: second?.id },
    ]);
    await handleSynthesisJob(
      { interviewId: t.interview.id, synthesisId: second?.id },
      job(1),
      t.deps
    );
    const prompt = t.calls
      .filter((c) => c.name === "synthesis_candidates")
      .at(-1)
      ?.messages.map((m) => m.content)
      .join("\n");
    expect(prompt).toContain("We don't need help with orders.");
    expect(prompt).toContain("PREVIOUS_OPTIONS_JSON");
    const options = await t.store.listOptions(second?.id as string);
    expect(options.map((o) => o.scope.name)).toEqual([
      "Reorder alert",
      "Quote drafter",
      "Weekly sales digest",
    ]);
    // Earlier rounds are kept.
    expect(await t.store.listOptions(first.id)).toHaveLength(3);
  });

  it("does nothing more for a round already complete, but still sends a missed email", async () => {
    const t = setup();
    const synthesis = await t.store.ensureFirstRound(t.interview.id);
    t.deps.notify = () => Promise.reject(new Error("mail down"));
    await expect(runSynthesis(synthesis.id, t.deps)).rejects.toThrow(
      "mail down"
    );
    expect((await t.store.getSynthesis(synthesis.id))?.status).toBe("complete");
    const calls = t.calls.length;
    let sent = 0;
    t.deps.notify = () => {
      sent++;
      return Promise.resolve();
    };
    await expect(runSynthesis(synthesis.id, t.deps)).resolves.toEqual({
      status: "already_complete",
    });
    await runSynthesis(synthesis.id, t.deps);
    expect(sent).toBe(1);
    expect(t.calls.length).toBe(calls);
  });

  it("retries when a drafted scope leaks scratchpad notes into userRoles", async () => {
    let poisoned = true;
    const t = setup({
      override: (name, messages) => {
        if (name !== "synthesis" || !poisoned) {
          return;
        }
        poisoned = false;
        const reply = synthesisReply(name, messages) as {
          options: Scope[];
          pick: { option: number; reason: string };
          rejectedCandidates: { name: string; reason: string }[];
        };
        const first = reply.options[0] as Scope;
        return {
          ...reply,
          options: [
            {
              ...first,
              pricingInputs: {
                ...first.pricingInputs,
                userRoles: [
                  {
                    name: "Cofounder (Sean) and Vincent - wait, let's keep it clean: one role or two?",
                    description: "Uses the workspace.",
                  },
                ],
              },
            },
            ...reply.options.slice(1),
          ],
        };
      },
    });
    const synthesis = await t.store.ensureFirstRound(t.interview.id);
    await expect(runSynthesis(synthesis.id, t.deps)).resolves.toEqual({
      status: "complete",
    });
    const synthCalls = t.calls.filter((c) => c.name === "synthesis");
    expect(synthCalls).toHaveLength(2);
    expect(synthCalls[1]?.messages.at(-1)?.content).toContain("userRole name");
  });

  it("revises a drafted scope once when the buyer-skeptic critique flags it", async () => {
    const t = setup({
      override: (name, messages) => {
        if (name === "synthesis_critique") {
          return {
            reviews: [
              { index: 0, pass: true, revision_brief: null },
              { index: 1, pass: true, revision_brief: null },
              {
                index: 2,
                pass: false,
                revision_brief:
                  "Replace manual payment chasing with automated overdue reminders and AI-drafted follow-ups.",
              },
            ],
          };
        }
        if (
          name === "scope" &&
          messages.some((m) => m.content.includes("REVISION_BRIEF_JSON:"))
        ) {
          const base = synthesisReply(name, messages) as Scope;
          return {
            ...base,
            whatItDoes:
              "An automated AI payment-chasing workflow that tracks overdue invoices and drafts tailored follow-ups.",
          };
        }
        return;
      },
    });
    const synthesis = await t.store.ensureFirstRound(t.interview.id);
    await expect(runSynthesis(synthesis.id, t.deps)).resolves.toEqual({
      status: "complete",
    });
    const options = await t.store.listOptions(synthesis.id);
    expect(options[2]?.scope.whatItDoes).toContain(
      "automated AI payment-chasing workflow"
    );
    expect(
      t.calls.some(
        (c) =>
          c.name === "scope" &&
          c.messages.some((m) => m.content.includes("REVISION_BRIEF_JSON:"))
      )
    ).toBe(true);
  });

  it("logs no interview content", () => {
    const text = logs.join("\n");
    expect(text).not.toContain("Orders get lost");
    expect(text).not.toContain("40 orders");
    expect(text).not.toContain("Order inbox");
  });
});
