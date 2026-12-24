import { setLogWriter } from "@repo/log";
import { ModelHttpError } from "@repo/model/errors";
import { type PricingConfig, pricingConfig } from "@repo/scope";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RESCOPE_NOTE, synthesisReply } from "../model/dev/fake-synthesis.ts";
import { handleSynthesisJob } from "./job";
import { arrange, FINAL_STEP, finalItemsOf, planCarry } from "./rescope";
import { runSynthesis } from "./run";
import { setup } from "./test-helpers";
import type { OptionRecord } from "./types";
import { optionsPageData } from "./view";

const logs: string[] = [];
let restore: ReturnType<typeof setLogWriter>;
beforeAll(() => {
  restore = setLogWriter((line) => logs.push(line));
});
afterAll(() => {
  setLogWriter(restore);
});

const job = (attempts: number) => ({
  signal: new AbortController().signal,
  job: { attempts, maxAttempts: 5 },
});

type T = ReturnType<typeof setup>;

/** Round 1, then "Not right? Tell Roald" with these words, then the next round's row. */
const nextRound = async (t: T, afterRound: number, whatIsWrong: string) => {
  const row = await t.store.insertFeedback(
    t.interview.id,
    afterRound,
    whatIsWrong
  );
  await t.store.setFollowUp(row?.id as string, "Which part?", null);
  return (await t.store.answerFeedback(
    row?.id as string,
    "The rest is fine."
  )) as NonNullable<Awaited<ReturnType<T["store"]["answerFeedback"]>>>;
};

const firstRound = async (t: T) => {
  const first = await t.store.ensureFirstRound(t.interview.id);
  await runSynthesis(first.id, t.deps);
  return { first, options: await t.store.listOptions(first.id) };
};

const prices = (o: OptionRecord) => ({
  price: o.price,
  originalPrice: o.originalPrice,
  launchPrice: o.launchPrice,
  monthlyFeeIntroductory: o.monthlyFeeIntroductory,
  monthlyFeeStandard: o.monthlyFeeStandard,
  pricingConfigVersion: o.pricingConfigVersion,
});

/** Scores every candidate of a later round below the gate, for a real reason. */
const nothingWorkable =
  (round: number) =>
  (name: string, messages: { content: string }[]): unknown => {
    if (
      name !== "synthesis_score" ||
      !messages.some((m) => m.content.includes(`ROUND: ${round}`))
    ) {
      return;
    }
    const reply = synthesisReply(name, messages as never) as {
      candidates: Record<string, unknown>[];
    };
    return {
      candidates: reply.candidates.map((c) => ({
        ...c,
        feasibility: { score: 2, reasoning: "The data doesn't exist." },
        data_problem: true,
      })),
    };
  };

describe("a rescoping round", () => {
  it("keeps the options the user didn't object to, prices unchanged, and replaces only the objected one", async () => {
    const t = setup();
    const { first, options: before } = await firstRound(t);
    expect(before.map((o) => o.scope.name)).toEqual([
      "Order inbox",
      "Stock check",
      "Payment chaser",
    ]);
    // The weights change between rounds: kept options keep their price.
    const changed: PricingConfig = {
      ...pricingConfig,
      baseAmount: pricingConfig.baseAmount + 4000,
    };
    t.deps.config = changed;
    const callsBefore = t.calls.length;
    const searchesBefore = t.searchUsage.length;
    const second = await nextRound(
      t,
      1,
      "The stock check is not a big deal. I want something for quotes."
    );
    await handleSynthesisJob(
      { interviewId: t.interview.id, synthesisId: second.id },
      job(1),
      t.deps
    );

    const done = await t.store.getSynthesis(second.id);
    expect(done?.status).toBe("complete");
    const after = await t.store.listOptions(second.id);
    expect(after.map((o) => o.scope.name)).toEqual([
      "Order inbox",
      "Reorder alert",
      "Payment chaser",
    ]);
    const inbox = before[0] as OptionRecord;
    const chaser = before[2] as OptionRecord;
    // Copies of the same rows, stored prices and scopes as they were.
    expect(after[0]).toMatchObject({
      ...prices(inbox),
      scope: inbox.scope,
      carriedFrom: inbox.id,
    });
    expect(after[2]).toMatchObject({
      ...prices(chaser),
      scope: chaser.scope,
      carriedFrom: chaser.id,
    });
    expect(after[1]?.carriedFrom).toBeNull();
    // With impact weighted in pickStrength, the higher-impact new option wins the pick.
    expect(after.filter((o) => o.isPick).map((o) => o.scope.name)).toEqual([
      "Reorder alert",
    ]);
    expect(after[1]?.pickReason).toBeTruthy();
    expect(done?.result?.pick?.option).toBe(2);
    expect(done?.rescope).toEqual({
      fromRound: 1,
      objected: [
        {
          position: 2,
          name: "Stock check",
          why: "The user said it isn't what they need.",
        },
      ],
      wants: expect.any(String),
      kept: [
        { fromPosition: 1, position: 1, name: "Order inbox" },
        { fromPosition: 3, position: 3, name: "Payment chaser" },
      ],
      replaced: 1,
      unfilled: 0,
      note: null,
    });

    // The feedback is classified with a strict schema; the map and the
    // research round 1 paid for are reused.
    const names = t.calls.slice(callsBefore).map((c) => c.name);
    expect(names[0]).toBe("synthesis_feedback");
    expect(names).not.toContain("synthesis_map");
    expect(names).not.toContain("synthesis_research");
    expect(names).not.toContain("synthesis_rescope_note");
    expect(names).toContain("synthesis_pick");
    expect(t.searchUsage.length).toBe(searchesBefore);
    const candidatesPrompt = t.calls
      .slice(callsBefore)
      .find((c) => c.name === "synthesis_candidates")
      ?.messages.map((m) => m.content)
      .join("\n");
    expect(candidatesPrompt).toContain("KEPT_OPTIONS_JSON");
    expect(candidatesPrompt).toContain('"name":"Order inbox"');
    expect(candidatesPrompt).toContain("OBJECTED_OPTIONS_JSON");
    // Round 1's rows are untouched.
    expect(await t.store.listOptions(first.id)).toEqual(before);
  });

  it("keeps the round alive when nothing workable replaces an objection, and says why", async () => {
    const t = setup({ override: nothingWorkable(2) });
    const { options: before } = await firstRound(t);
    const second = await nextRound(t, 1, "Drop the stock check.");
    await expect(
      handleSynthesisJob(
        { interviewId: t.interview.id, synthesisId: second.id },
        job(1),
        t.deps
      )
    ).resolves.toEqual({ status: "complete" });
    const done = await t.store.getSynthesis(second.id);
    const after = await t.store.listOptions(second.id);
    expect(after.map((o) => [o.position, o.scope.name])).toEqual([
      [1, "Order inbox"],
      [2, "Payment chaser"],
    ]);
    expect(after.map(prices)).toEqual(
      [before[0], before[2]].map((o) => prices(o as OptionRecord))
    );
    expect(done?.rescope).toMatchObject({
      replaced: 0,
      unfilled: 1,
      note: RESCOPE_NOTE,
    });
    expect(done?.result?.options).toHaveLength(2);
    expect(done?.result?.pick?.option).toBe(2);
    // Every candidate tried is in the rejected list, with its reason.
    expect(done?.rejectedCandidates.length).toBeGreaterThan(0);
    const noteCall = t.calls.find((c) => c.name === "synthesis_rescope_note");
    expect(noteCall?.messages.map((m) => m.content).join("\n")).toContain(
      "Feasibility 2 or below."
    );

    // The options page shows what's workable and says so.
    const page = optionsPageData({
      synthesis: done as NonNullable<typeof done>,
      options: after,
      choice: null,
      feedback: await t.store.listFeedback(t.interview.id),
      launchOffer: true,
      contactEmail: "hello@roald.ai",
    });
    expect(page.options).toHaveLength(2);
    expect(page.options.map((o) => o.carried)).toEqual([true, true]);
    expect(page.rescope).toEqual({
      fromRound: 1,
      kept: 2,
      replaced: 0,
      unfilled: 1,
      note: RESCOPE_NOTE,
    });
    expect(JSON.stringify(page)).not.toContain("Feasibility");
  });

  it("completes with no options when every option is objected to and nothing replaces them", async () => {
    const t = setup({ override: nothingWorkable(2) });
    await firstRound(t);
    const second = await nextRound(t, 1, "None of these are right.");
    await runSynthesis(second.id, t.deps);
    const done = await t.store.getSynthesis(second.id);
    expect(done?.status).toBe("complete");
    expect(await t.store.listOptions(second.id)).toEqual([]);
    expect(done?.result?.pick).toBeNull();
    expect(done?.rescope).toMatchObject({ unfilled: 3, note: RESCOPE_NOTE });
  });

  it("rescopes a rescoping round: copies point at the first round's row", async () => {
    const t = setup();
    const { options: before } = await firstRound(t);
    const second = await nextRound(t, 1, "The stock check isn't needed.");
    await runSynthesis(second.id, t.deps);
    const third = await nextRound(t, 2, "The reorder alert isn't needed.");
    await runSynthesis(third.id, t.deps);
    const after = await t.store.listOptions(third.id);
    // Round 3's fake candidates all fail the gate.
    expect(after.map((o) => o.scope.name)).toEqual([
      "Order inbox",
      "Payment chaser",
    ]);
    expect(after.map((o) => o.carriedFrom)).toEqual([
      before[0]?.id,
      before[2]?.id,
    ]);
    expect(after.map(prices)).toEqual(
      [before[0], before[2]].map((o) => prices(o as OptionRecord))
    );
    expect((await t.store.getSynthesis(third.id))?.rescope?.note).toBe(
      RESCOPE_NOTE
    );
  });

  it("follows the user's choice onto the copy of the option they chose", async () => {
    const t = setup();
    const { options: before } = await firstRound(t);
    const chaser = before[2] as OptionRecord;
    await t.store.choose(
      t.interview.id,
      t.interview.userId as string,
      chaser.id
    );
    const second = await nextRound(t, 1, "The stock check isn't needed.");
    await runSynthesis(second.id, t.deps);
    const after = await t.store.listOptions(second.id);
    const page = optionsPageData({
      synthesis: (await t.store.getSynthesis(second.id)) as NonNullable<
        Awaited<ReturnType<T["store"]["getSynthesis"]>>
      >,
      options: after,
      choice: await t.store.getChoice(t.interview.id),
      feedback: [],
      launchOffer: true,
      contactEmail: "hello@roald.ai",
    });
    expect(page.choice).toMatchObject({
      optionId: after[2]?.id,
      locked: false,
      depositReported: false,
      paid: false,
    });
  });

  it("resumes after a failed step without asking about the feedback again", async () => {
    let fail = true;
    const t = setup({
      override: (name, messages) => {
        if (
          name === "synthesis_score" &&
          fail &&
          messages.some((m) => m.content.includes("ROUND: 2"))
        ) {
          fail = false;
          return new ModelHttpError(503);
        }
        return;
      },
    });
    await firstRound(t);
    const second = await nextRound(t, 1, "The stock check isn't needed.");
    await expect(
      handleSynthesisJob(
        { interviewId: t.interview.id, synthesisId: second.id },
        job(1),
        t.deps
      )
    ).rejects.toBeInstanceOf(ModelHttpError);
    const before = t.calls.length;
    await handleSynthesisJob(
      { interviewId: t.interview.id, synthesisId: second.id },
      job(2),
      t.deps
    );
    const names = t.calls.slice(before).map((c) => c.name);
    expect(names).not.toContain("synthesis_feedback");
    expect(names).not.toContain("synthesis_candidates");
    expect(names[0]).toBe("synthesis_score");
  });

  it("logs counts only", () => {
    const text = logs.join("\n");
    expect(text).toContain("synthesis.rescoped");
    expect(text).not.toContain("stock check");
    expect(text).not.toContain("Payment chaser");
  });
});

describe("a finished round's items", () => {
  it("are saved, and rebuilt the same for rounds finished before they were", async () => {
    const t = setup();
    const { first } = await firstRound(t);
    const saved = t.syntheses.get(first.id);
    const items = finalItemsOf(saved as NonNullable<typeof saved>);
    expect(items?.map((a) => a.candidate.name)).toEqual([
      "Order inbox",
      "Stock check",
      "Payment chaser",
    ]);
    // An older round: no final step, and no slots (pricing changed nothing).
    const {
      [FINAL_STEP]: _final,
      slots: _slots,
      ...older
    } = saved?.steps ?? {};
    expect(
      finalItemsOf({ ...(saved as NonNullable<typeof saved>), steps: older })
    ).toEqual(items);
  });
});

describe("the carry plan", () => {
  const option = (position: number) =>
    ({ id: `o${position}`, position, carriedFrom: null }) as OptionRecord;
  const three = [option(1), option(2), option(3)];

  it("keeps what isn't objected to", () => {
    const plan = planCarry(three, {
      objections: [{ option: 2, why: "Not needed." }],
      wants: "Quotes.",
    });
    expect(plan.kept.map((o) => o.id)).toEqual(["o1", "o3"]);
    expect(plan.objected).toEqual([{ option: three[1], why: "Not needed." }]);
    expect(plan.needed).toBe(1);
    expect(plan.objectedAll).toBe(false);
  });

  it("counts every option objected when the feedback names none of three", () => {
    const plan = planCarry(three, { objections: [], wants: "Something else." });
    expect(plan.kept).toEqual([]);
    expect(plan.needed).toBe(3);
    expect(plan.objectedAll).toBe(true);
  });

  it("fills up to three after a round that had fewer", () => {
    const plan = planCarry([option(1), option(2)], {
      objections: [],
      wants: "A third.",
    });
    expect(plan.kept.map((o) => o.id)).toEqual(["o1", "o2"]);
    expect(plan.needed).toBe(1);
  });

  it("puts new options in the objected places, then closes up gaps", () => {
    expect(
      arrange(3, [option(1), option(3)], ["new"]).map((p) =>
        p.kind === "kept" ? p.value.id : p.value
      )
    ).toEqual(["o1", "new", "o3"]);
    expect(
      arrange(3, [option(3)], []).map((p) =>
        p.kind === "kept" ? p.value.id : p.value
      )
    ).toEqual(["o3"]);
    expect(
      arrange(2, [option(1), option(2)], ["new"]).map((p) =>
        p.kind === "kept" ? p.value.id : p.value
      )
    ).toEqual(["o1", "o2", "new"]);
  });
});
