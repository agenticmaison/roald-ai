import { randomUUID } from "node:crypto";
import type { Interview } from "@repo/interview/types";
import { setLogWriter } from "@repo/log";
import type { CallInput, CompleteResult, Structured } from "@repo/model/client";
import type { SearchRequest } from "@repo/search/types";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type ChoiceNotification,
  type DepositReportedNotification,
  handleChoose,
  handleFeedback,
  handleFeedbackAnswer,
  handleOptionsChat,
  handleReportDeposit,
  handleStatus,
  type OptionsRouteDeps,
} from "./routes";
import { runSynthesis } from "./run";
import { finishedInterview, setup } from "./test-helpers";

const INVOICE_REF = /^RLD-[0-9A-F]{6}$/;

let restore: ReturnType<typeof setLogWriter>;
beforeAll(() => {
  restore = setLogWriter(() => undefined);
});
afterAll(() => {
  setLogWriter(restore);
});

const post = (path: string, body: unknown) =>
  new Request(`http://app.test${path}`, {
    method: "POST",
    body: JSON.stringify(body),
  });

const noEmail = () => Promise.resolve();

const routeSetup = async (
  signedInAs: string | null = "user-a",
  { sent = true } = {}
) => {
  const t = setup();
  const other = finishedInterview({ userId: "user-b", websiteHost: "b.hk" });
  t.interviews.set(other.id, other);
  const synthesis = await t.store.ensureFirstRound(t.interview.id);
  await runSynthesis(synthesis.id, t.deps);
  const otherSynthesis = await t.store.ensureFirstRound(other.id);
  await runSynthesis(otherSynthesis.id, t.deps);
  if (sent) {
    await t.store.send(synthesis.id, noEmail);
    await t.store.send(otherSynthesis.id, noEmail);
  }
  const followUps: CallInput[] = [];
  let kicks = 0;
  const forUser = (userId: string): Interview | null =>
    [...t.interviews.values()].find((i) => i.userId === userId) ?? null;
  const deps: OptionsRouteDeps = {
    userId: () => Promise.resolve(signedInAs),
    interviews: {
      getInterview: (id) => Promise.resolve(t.interviews.get(id) ?? null),
      getInterviewForUser: (userId) => Promise.resolve(forUser(userId)),
    },
    store: t.store,
    model: {
      complete: ((input: CallInput & { structured?: Structured<unknown> }) => {
        followUps.push(input);
        return Promise.resolve({
          data: undefined,
          text: "Which part matters most?",
          completionTokens: 1,
          promptTokens: 1,
          costUsd: 0,
          finishReason: "stop",
          latencyMs: 1,
          mismatch: false,
          requestedModel: "m/m",
          servedModel: "m/m",
          servedProvider: "p",
          usageId: null,
        } as CompleteResult<never>);
      }) as OptionsRouteDeps["model"]["complete"],
    },
    kick: () => {
      kicks++;
    },
  };
  const options = await t.store.listOptions(synthesis.id);
  const otherOptions = await t.store.listOptions(otherSynthesis.id);
  return {
    ...t,
    runDeps: t.deps,
    deps,
    synthesis,
    otherSynthesis,
    options,
    otherOptions,
    followUps,
    kicks: () => kicks,
  };
};

describe("session and ownership checks", () => {
  it("answers 401 on every route when signed out", async () => {
    const t = await routeSetup(null);
    const responses = await Promise.all([
      handleStatus(
        new Request(
          `http://app.test/api/synthesis/status?id=${t.synthesis.id}`
        ),
        t.deps
      ),
      handleChoose(
        post("/api/options/choose", { optionId: t.options[0]?.id }),
        t.deps
      ),
      handleReportDeposit(
        post("/api/options/deposit", { payerPhone: "+852 9123 4567" }),
        t.deps
      ),
      handleFeedback(
        post("/api/options/feedback", { whatIsWrong: "No." }),
        t.deps
      ),
      handleFeedbackAnswer(
        post("/api/options/feedback/answer", { answer: "Quotes." }),
        t.deps
      ),
    ]);
    expect(responses.map((r) => r.status)).toEqual([401, 401, 401, 401, 401]);
    for (const response of responses) {
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    }
  });

  it("answers 404 for another user's synthesis or option, as for one that doesn't exist", async () => {
    const t = await routeSetup("user-a");
    const status = await handleStatus(
      new Request(
        `http://app.test/api/synthesis/status?id=${t.otherSynthesis.id}`
      ),
      t.deps
    );
    expect(status.status).toBe(404);
    const missing = await handleStatus(
      new Request(`http://app.test/api/synthesis/status?id=${randomUUID()}`),
      t.deps
    );
    expect(missing.status).toBe(404);
    const choose = await handleChoose(
      post("/api/options/choose", { optionId: t.otherOptions[0]?.id }),
      t.deps
    );
    expect(choose.status).toBe(404);
    expect(await t.store.getChoice(t.interview.id)).toBeNull();
  });

  it("answers 404 to a signed-in user with no interview", async () => {
    const t = await routeSetup("user-without-interview");
    const responses = await Promise.all([
      handleChoose(
        post("/api/options/choose", { optionId: t.options[0]?.id }),
        t.deps
      ),
      handleFeedback(
        post("/api/options/feedback", { whatIsWrong: "No." }),
        t.deps
      ),
      handleFeedbackAnswer(
        post("/api/options/feedback/answer", { answer: "x" }),
        t.deps
      ),
    ]);
    expect(responses.map((r) => r.status)).toEqual([404, 404, 404]);
  });
});

describe("status", () => {
  it("returns the round, status and step, and nothing else", async () => {
    const t = await routeSetup();
    const response = await handleStatus(
      new Request(`http://app.test/api/synthesis/status?id=${t.synthesis.id}`),
      t.deps
    );
    expect(await response.json()).toEqual({
      round: 1,
      status: "complete",
      step: "done",
    });
    expect(t.kicks()).toBe(0);
  });
});

describe("a finished round Sean hasn't sent", () => {
  it("looks unfinished to the customer, and can't be chosen or discussed", async () => {
    const t = await routeSetup("user-a", { sent: false });
    const status = await handleStatus(
      new Request(`http://app.test/api/synthesis/status?id=${t.synthesis.id}`),
      t.deps
    );
    expect(await status.json()).toEqual({
      round: 1,
      status: "running",
      step: "price",
    });
    const optionId = t.options[0]?.id;
    const responses = await Promise.all([
      handleChoose(post("/api/options/choose", { optionId }), t.deps),
      handleFeedback(
        post("/api/options/feedback", { whatIsWrong: "No." }),
        t.deps
      ),
      handleOptionsChat(
        post("/api/options/chat", { selectedOptionId: optionId, message: "?" }),
        t.deps
      ),
    ]);
    expect(responses.map((r) => r.status)).toEqual([404, 409, 409]);
    expect(t.followUps).toHaveLength(0);
  });
});

describe("choosing a build and reporting deposit", () => {
  it("records the choice, invokes onChosen, and lets the user switch until reported or invoiced", async () => {
    const t = await routeSetup();
    const chosenEvents: ChoiceNotification[] = [];
    t.deps.onChosen = (event) => {
      chosenEvents.push(event);
      return Promise.resolve();
    };
    const first = t.options[0]?.id as string;
    const second = t.options[1]?.id as string;
    const one = await handleChoose(
      post("/api/options/choose", { optionId: first }),
      t.deps
    );
    expect(one.status).toBe(200);
    const oneBody = (await one.json()) as {
      invoiceNumber: string;
      ok: boolean;
      optionId: string;
    };
    expect(oneBody.invoiceNumber).toMatch(INVOICE_REF);
    expect(chosenEvents[0]?.isSwitch).toBe(false);

    const two = await handleChoose(
      post("/api/options/choose", { optionId: second }),
      t.deps
    );
    expect(two.status).toBe(200);
    expect(chosenEvents[1]?.isSwitch).toBe(true);
    expect((await t.store.getChoice(t.interview.id))?.optionId).toBe(second);

    t.invoice(t.interview.id);
    const locked = await handleChoose(
      post("/api/options/choose", { optionId: first }),
      t.deps
    );
    expect(locked.status).toBe(409);
    expect((await t.store.getChoice(t.interview.id))?.optionId).toBe(second);
  });

  it("records a deposit transfer report, notifies operators, and locks switching builds", async () => {
    const t = await routeSetup();
    const depositEvents: DepositReportedNotification[] = [];
    t.deps.onDepositReported = (event) => {
      depositEvents.push(event);
      return Promise.resolve();
    };

    // No choice yet -> 404.
    const beforeChoice = await handleReportDeposit(
      post("/api/options/deposit", { payerPhone: "+852 9123 4567" }),
      t.deps
    );
    expect(beforeChoice.status).toBe(404);

    const first = t.options[0]?.id as string;
    const second = t.options[1]?.id as string;
    await handleChoose(
      post("/api/options/choose", { optionId: first }),
      t.deps
    );

    // Invalid phone -> 400.
    const bad = await handleReportDeposit(
      post("/api/options/deposit", { payerPhone: "12" }),
      t.deps
    );
    expect(bad.status).toBe(400);

    const ok = await handleReportDeposit(
      post("/api/options/deposit", {
        payerPhone: "+852 9123 4567",
        referenceNote: "HSBC ref 8821",
      }),
      t.deps
    );
    expect(ok.status).toBe(200);
    expect(depositEvents).toHaveLength(1);
    expect(depositEvents[0]).toMatchObject({
      payerPhone: "+852 9123 4567",
      referenceNote: "HSBC ref 8821",
    });

    // Switching after reporting transfer is locked.
    const switchAfter = await handleChoose(
      post("/api/options/choose", { optionId: second }),
      t.deps
    );
    expect(switchAfter.status).toBe(409);
  });
});

describe("Not right? Tell Roald", () => {
  it("asks one follow-up, then starts the next round", async () => {
    const t = await routeSetup();
    const asked = await handleFeedback(
      post("/api/options/feedback", { whatIsWrong: "Orders are fine." }),
      t.deps
    );
    expect(await asked.json()).toEqual({
      followUp: "Which part matters most?",
    });
    expect(t.followUps[0]?.purpose).toBe("interview");
    // Asking again returns the same follow-up without another call.
    await handleFeedback(
      post("/api/options/feedback", { whatIsWrong: "Orders are fine." }),
      t.deps
    );
    expect(t.followUps).toHaveLength(1);

    const answered = await handleFeedbackAnswer(
      post("/api/options/feedback/answer", { answer: "Quotes." }),
      t.deps
    );
    expect(answered.status).toBe(200);
    const latest = await t.store.latestSynthesis(t.interview.id);
    expect(latest?.round).toBe(2);
    expect(t.kicks()).toBe(1);
    // A second answer finds nothing to answer.
    const again = await handleFeedbackAnswer(
      post("/api/options/feedback/answer", { answer: "Quotes." }),
      t.deps
    );
    expect(again.status).toBe(409);
    // Until round 2 is done, no new feedback.
    const early = await handleFeedback(
      post("/api/options/feedback", { whatIsWrong: "x" }),
      t.deps
    );
    expect(early.status).toBe(409);
  });

  it("allows two free rounds, then refuses", async () => {
    const t = await routeSetup();
    for (let round = 1; round <= 2; round++) {
      const asked = await handleFeedback(
        post("/api/options/feedback", { whatIsWrong: `Round ${round}` }),
        t.deps
      );
      expect(asked.status).toBe(200);
      await handleFeedbackAnswer(
        post("/api/options/feedback/answer", { answer: "Quotes." }),
        t.deps
      );
      const latest = await t.store.latestSynthesis(t.interview.id);
      await runSynthesis(latest?.id as string, t.runDeps);
      await t.store.send(latest?.id as string, noEmail);
    }
    expect((await t.store.latestSynthesis(t.interview.id))?.round).toBe(3);
    const third = await handleFeedback(
      post("/api/options/feedback", { whatIsWrong: "Still no." }),
      t.deps
    );
    expect(third.status).toBe(409);
    expect(await third.json()).toEqual({ error: "no_rounds_left" });
  });

  it("rejects empty feedback", async () => {
    const t = await routeSetup();
    const response = await handleFeedback(
      post("/api/options/feedback", { whatIsWrong: "   " }),
      t.deps
    );
    expect(response.status).toBe(400);
  });
});

describe("options page chat and auto-regenerate", () => {
  it("answers questions about a selected option or 'none' and rejects another user's option", async () => {
    const t = await routeSetup("user-a");
    const ok = await handleOptionsChat(
      post("/api/options/chat", {
        selectedOptionId: t.options[0]?.id,
        message: "Why WhatsApp instead of email?",
      }),
      t.deps
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({
      reply: "Which part matters most?",
      regenerating: false,
      synthesisId: null,
    });
    expect(t.followUps).toHaveLength(1);

    const context = t.followUps[0]?.messages[1]?.content;
    expect(context).toContain(
      `"letter":"A","id":"${t.options.find((o) => o.isPick)?.id}"`
    );
    expect(t.followUps[0]?.messages[0]?.content).toContain(
      '"None of the above" as D'
    );

    const none = await handleOptionsChat(
      post("/api/options/chat", {
        selectedOptionId: "none",
        message: "None of these address quoting.",
      }),
      t.deps
    );
    expect(none.status).toBe(200);
    expect(await none.json()).toEqual({
      reply: "Which part matters most?",
      regenerating: false,
      synthesisId: null,
    });

    const foreign = await handleOptionsChat(
      post("/api/options/chat", {
        selectedOptionId: t.otherOptions[0]?.id,
        message: "Tell me more",
      }),
      t.deps
    );
    expect(foreign.status).toBe(404);
  });

  it("auto-regenerates a new synthesis round when Roald emits [[REGENERATE:...]]", async () => {
    const t = await routeSetup("user-a");
    t.deps.model.complete = (() =>
      Promise.resolve({
        data: undefined,
        text: "Got it — putting together updated options focused on email quoting.\n[[REGENERATE: Replace WhatsApp options with an email-based quoting workspace.]]",
        completionTokens: 1,
        promptTokens: 1,
        costUsd: 0,
        finishReason: "stop",
        latencyMs: 1,
        mismatch: false,
        requestedModel: "m/m",
        servedModel: "m/m",
        servedProvider: "p",
        usageId: null,
      } as CompleteResult<never>)) as OptionsRouteDeps["model"]["complete"];
    const response = await handleOptionsChat(
      post("/api/options/chat", {
        selectedOptionId: "none",
        message: "Focus on email quoting instead of WhatsApp.",
      }),
      t.deps
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      regenerating: boolean;
      reply: string;
      synthesisId: string | null;
    };
    expect(body.reply).toBe(
      "Got it — putting together updated options focused on email quoting."
    );
    expect(body.regenerating).toBe(true);
    expect(body.synthesisId).toBeTruthy();
    const latest = await t.store.latestSynthesis(t.interview.id);
    expect(latest?.round).toBe(2);
    expect(t.kicks()).toBe(1);
  });

  it("runs Parallel pre-search when chat mentions an external tool and degrades gracefully on search errors", async () => {
    const t = await routeSetup("user-a");
    const searched: SearchRequest[] = [];
    t.deps.search = {
      search: (request) => {
        searched.push(request);
        return Promise.resolve({
          provider: "fake",
          searchId: null,
          costUsd: 0,
          results: [
            {
              url: "https://example.com/meta-muse-spaces",
              title: "Meta Muse Spaces",
              publishDate: null,
              excerpts: ["Meta Muse Spaces hosts interactive mini-apps free."],
            },
          ],
        });
      },
    };
    t.deps.model.complete = ((
      input: CallInput & { structured?: Structured<unknown> }
    ) => {
      t.followUps.push(input);
      if (input.structured?.name === "options_chat_search") {
        const mentionsMuse =
          input.messages.at(-1)?.content.includes("Meta Muse") ?? false;
        const data = mentionsMuse
          ? {
              needs_search: true,
              objective: "Check Meta Muse Spaces hosting and multi-user access",
              queries: ["Meta Muse Spaces hosting"],
            }
          : { needs_search: false, objective: null, queries: [] };
        return Promise.resolve({
          data,
          text: JSON.stringify(data),
          completionTokens: 1,
          promptTokens: 1,
          costUsd: 0,
          finishReason: "stop",
          latencyMs: 1,
          mismatch: false,
          requestedModel: "m/m",
          servedModel: "m/m",
          servedProvider: "p",
          usageId: null,
        } as CompleteResult<never>);
      }
      return Promise.resolve({
        data: undefined,
        text: "Good catch on Meta Muse Spaces.",
        completionTokens: 1,
        promptTokens: 1,
        costUsd: 0,
        finishReason: "stop",
        latencyMs: 1,
        mismatch: false,
        requestedModel: "m/m",
        servedModel: "m/m",
        servedProvider: "p",
        usageId: null,
      } as CompleteResult<never>);
    }) as OptionsRouteDeps["model"]["complete"];

    // External tool mention triggers search and injects excerpts into chat prompt.
    const withSearch = await handleOptionsChat(
      post("/api/options/chat", {
        selectedOptionId: t.options[0]?.id,
        message: "Why pay when Meta Muse Spaces hosts this for free?",
      }),
      t.deps
    );
    expect(withSearch.status).toBe(200);
    expect(searched).toHaveLength(1);
    expect(searched[0]?.purpose).toBe("options_chat");
    const chatCall = t.followUps.at(-1);
    expect(
      chatCall?.messages.some((m) =>
        m.content.includes("Meta Muse Spaces hosts interactive mini-apps free.")
      )
    ).toBe(true);

    // Ordinary question skips search.
    const withoutSearch = await handleOptionsChat(
      post("/api/options/chat", {
        selectedOptionId: t.options[0]?.id,
        message: "How long is the trial?",
      }),
      t.deps
    );
    expect(withoutSearch.status).toBe(200);
    expect(searched).toHaveLength(1);

    // Search failure does not break the chat reply.
    t.deps.search = {
      search: () => Promise.reject(new Error("search down")),
    };
    const degraded = await handleOptionsChat(
      post("/api/options/chat", {
        selectedOptionId: t.options[0]?.id,
        message: "What about Meta Muse Spaces?",
      }),
      t.deps
    );
    expect(degraded.status).toBe(200);
    expect(await degraded.json()).toEqual({
      reply: "Good catch on Meta Muse Spaces.",
      regenerating: false,
      synthesisId: null,
    });
  });

  it("passes roundsLeft into optionsChatMessages so the final revision reminds the user", async () => {
    const t = await routeSetup("user-a");
    await handleOptionsChat(
      post("/api/options/chat", {
        selectedOptionId: "none",
        message: "Tell me more about option 1.",
      }),
      t.deps
    );
    expect(t.followUps.at(-1)?.messages[0]?.content).not.toContain(
      "final automated revision"
    );

    // Use 1 of the 2 free rounds.
    await handleFeedback(
      post("/api/options/feedback", { whatIsWrong: "Round 1 feedback" }),
      t.deps
    );
    await handleFeedbackAnswer(
      post("/api/options/feedback/answer", { answer: "Quotes." }),
      t.deps
    );
    const round2 = await t.store.latestSynthesis(t.interview.id);
    await runSynthesis(round2?.id as string, t.runDeps);
    await t.store.send(round2?.id as string, noEmail);

    await handleOptionsChat(
      post("/api/options/chat", {
        selectedOptionId: "none",
        message: "Can we change option 1?",
      }),
      t.deps
    );
    expect(t.followUps.at(-1)?.messages[0]?.content).toContain(
      "final automated revision"
    );
  });

  it("passes customer-applicable pricing terms to options chat, hiding launch discounts when closed", async () => {
    const t = await routeSetup("user-a");
    const previous = process.env.LAUNCH_OFFER_CLOSED;
    try {
      process.env.LAUNCH_OFFER_CLOSED = "1";
      const closed = await handleOptionsChat(
        post("/api/options/chat", {
          selectedOptionId: t.options[0]?.id,
          message: "What will I pay?",
        }),
        t.deps
      );
      expect(closed.status).toBe(200);
      const closedPrompt = t.followUps.at(-1)?.messages[1]?.content ?? "";
      expect(closedPrompt).toContain(
        `"buildPriceHkd":${t.options[0]?.originalPrice}`
      );
      expect(closedPrompt).toContain('"includedFreeMonths":2');
      expect(closedPrompt).not.toContain("originalPriceHkd");

      process.env.LAUNCH_OFFER_CLOSED = "0";
      const open = await handleOptionsChat(
        post("/api/options/chat", {
          selectedOptionId: t.options[0]?.id,
          message: "What will I pay?",
        }),
        t.deps
      );
      expect(open.status).toBe(200);
      const openPrompt = t.followUps.at(-1)?.messages[1]?.content ?? "";
      expect(openPrompt).toContain(
        `"buildPriceHkd":${t.options[0]?.launchPrice}`
      );
      expect(openPrompt).toContain(
        `"originalPriceHkd":${t.options[0]?.originalPrice}`
      );
    } finally {
      if (previous === undefined) {
        Reflect.deleteProperty(process.env, "LAUNCH_OFFER_CLOSED");
      } else {
        process.env.LAUNCH_OFFER_CLOSED = previous;
      }
    }
  });
});
