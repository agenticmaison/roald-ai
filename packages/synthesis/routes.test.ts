import { randomUUID } from "node:crypto";
import type { Interview } from "@repo/interview/types";
import { setLogWriter } from "@repo/log";
import type { CallInput } from "@repo/model/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  handleChoose,
  handleFeedback,
  handleFeedbackAnswer,
  handleStatus,
  type OptionsRouteDeps,
} from "./routes";
import { runSynthesis } from "./run";
import { finishedInterview, setup } from "./test-helpers";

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

const routeSetup = async (signedInAs: string | null = "user-a") => {
  const t = setup();
  const other = finishedInterview({ userId: "user-b", websiteHost: "b.hk" });
  t.interviews.set(other.id, other);
  const synthesis = await t.store.ensureFirstRound(t.interview.id);
  await runSynthesis(synthesis.id, t.deps);
  const otherSynthesis = await t.store.ensureFirstRound(other.id);
  await runSynthesis(otherSynthesis.id, t.deps);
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
      complete: (input) => {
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
        });
      },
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
      handleFeedback(
        post("/api/options/feedback", { whatIsWrong: "No." }),
        t.deps
      ),
      handleFeedbackAnswer(
        post("/api/options/feedback/answer", { answer: "Quotes." }),
        t.deps
      ),
    ]);
    expect(responses.map((r) => r.status)).toEqual([401, 401, 401, 401]);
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

describe("choosing a build", () => {
  it("records the choice and lets the user change it until invoiced", async () => {
    const t = await routeSetup();
    const first = t.options[0]?.id as string;
    const second = t.options[1]?.id as string;
    const one = await handleChoose(
      post("/api/options/choose", { optionId: first }),
      t.deps
    );
    expect(one.status).toBe(200);
    const two = await handleChoose(
      post("/api/options/choose", { optionId: second }),
      t.deps
    );
    expect(two.status).toBe(200);
    expect((await t.store.getChoice(t.interview.id))?.optionId).toBe(second);
    t.invoice(t.interview.id);
    const locked = await handleChoose(
      post("/api/options/choose", { optionId: first }),
      t.deps
    );
    expect(locked.status).toBe(409);
    expect((await t.store.getChoice(t.interview.id))?.optionId).toBe(second);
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

  it("allows three free rounds, then refuses", async () => {
    const t = await routeSetup();
    for (let round = 1; round <= 3; round++) {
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
    }
    expect((await t.store.latestSynthesis(t.interview.id))?.round).toBe(4);
    const fourth = await handleFeedback(
      post("/api/options/feedback", { whatIsWrong: "Still no." }),
      t.deps
    );
    expect(fourth.status).toBe(409);
    expect(await fourth.json()).toEqual({ error: "no_rounds_left" });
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
