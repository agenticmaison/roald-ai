import { setLogWriter } from "@repo/log";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { emptyRecord } from "./record";
import {
  handleActivity,
  handleComplete,
  handleEvent,
  handleState,
  handleTurn,
  type RouteDeps,
} from "./routes";
import { memoryStore, scriptedModel } from "./test-helpers";

let restore: ReturnType<typeof setLogWriter>;
beforeAll(() => {
  restore = setLogWriter(() => undefined);
});
afterAll(() => {
  setLogWriter(restore);
});

const setup = (
  signedInAs: string | null = "user-a",
  model = scriptedModel()
) => {
  const memory = memoryStore();
  const background: Promise<unknown>[] = [];
  const deps: RouteDeps = {
    userId: () => Promise.resolve(signedInAs),
    store: memory.store,
    model: model.model,
    waitUntil: (promise) => {
      background.push(promise);
    },
  };
  const settle = () => Promise.all(background);
  return { ...memory, deps, model, settle };
};

const post = (path: string, body: unknown) =>
  new Request(`http://app.test${path}`, {
    method: "POST",
    body: JSON.stringify(body),
  });

const allRoutes = (interviewId: string) => [
  (deps: RouteDeps) =>
    handleTurn(post("/api/interview/turn", { interviewId }), deps),
  (deps: RouteDeps) =>
    handleState(
      new Request(`http://app.test/api/interview/state?id=${interviewId}`),
      deps
    ),
  (deps: RouteDeps) =>
    handleActivity(
      post("/api/interview/activity", { interviewId, seconds: 15 }),
      deps
    ),
  (deps: RouteDeps) =>
    handleEvent(
      post("/api/interview/event", { interviewId, kind: "left" }),
      deps
    ),
  (deps: RouteDeps) =>
    handleComplete(post("/api/interview/complete", { interviewId }), deps),
];

describe("ownership checks on every interview route", () => {
  it("answers 401 when signed out", async () => {
    const { deps, seed } = setup(null);
    const interview = seed("user-a");
    for (const route of allRoutes(interview.id)) {
      const response = await route(deps);
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it("answers 404 for another user's interview, and touches nothing", async () => {
    const { deps, seed, messages, events, model } = setup("user-b");
    const interview = seed("user-a");
    for (const route of allRoutes(interview.id)) {
      const response = await route(deps);
      expect(response.status).toBe(404);
    }
    expect(messages.size).toBe(0);
    expect(events).toEqual([]);
    expect(model.calls).toEqual([]);
  });

  it("answers 404 for an id that isn't a uuid or doesn't exist", async () => {
    const { deps } = setup("user-a");
    for (const id of ["nope", "00000000-0000-4000-8000-000000000000"]) {
      const response = await handleState(
        new Request(`http://app.test/api/interview/state?id=${id}`),
        deps
      );
      expect(response.status).toBe(404);
    }
  });

  it("serves the owner", async () => {
    const { deps, seed } = setup("user-a");
    const interview = seed("user-a");
    const response = await handleState(
      new Request(`http://app.test/api/interview/state?id=${interview.id}`),
      deps
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = (await response.json()) as { covered: number; total: number };
    expect(body).toMatchObject({ covered: 0, total: 5 });
  });
});

describe("turns", () => {
  it("streams the opening and saves it", async () => {
    const { deps, seed, messages, settle } = setup();
    const interview = seed();
    const response = await handleTurn(
      post("/api/interview/turn", { interviewId: interview.id }),
      deps
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("x-roald-task")).toBe("opening");
    expect(await response.text()).toBe("What made you come to Roald?");
    await settle();
    expect(messages.get(interview.id)?.map((m) => [m.role, m.kind])).toEqual([
      ["roald", "opening"],
    ]);
  });

  it("saves the user's message before the model call, once", async () => {
    const record = emptyRecord();
    record.mandate.in_their_words = "Orders get lost";
    record.coverage.mandate = true;
    const { deps, seed, messages, settle, model, events, interviews } = setup(
      "user-a",
      scriptedModel({ reply: "How many orders a week?", record })
    );
    const interview = seed();
    await deps.store.insertMessage(interview.id, {
      role: "roald",
      kind: "opening",
      content: "Why did you come?",
    });
    const body = {
      interviewId: interview.id,
      content: "Orders get lost",
      clientMessageId: "client-message-1",
    };
    const response = await handleTurn(post("/api/interview/turn", body), deps);
    expect(await response.text()).toBe("How many orders a week?");
    await settle();

    const streamCall = model.calls.find((c) => c.purpose === "interview");
    expect(streamCall?.messages.at(-1)).toEqual({
      role: "user",
      content: "Orders get lost",
    });
    expect(model.calls.some((c) => c.purpose === "interview_record")).toBe(
      true
    );
    expect(messages.get(interview.id)?.map((m) => m.role)).toEqual([
      "roald",
      "user",
      "roald",
    ]);
    expect(events.map((e) => e.kind)).toEqual(["message_sent"]);
    expect(interviews.get(interview.id)?.coverage.mandate).toBe(true);
    expect(interviews.get(interview.id)?.recordThroughSequence).toBe(2);

    // Sent again (a dropped connection): nothing new is stored.
    const again = await handleTurn(post("/api/interview/turn", body), deps);
    expect(again.status).toBe(409);
    expect(messages.get(interview.id)).toHaveLength(3);
  });

  it("refuses a second reply while one is being written", async () => {
    let open: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const { deps, seed } = setup("user-a", scriptedModel({ gate }));
    const interview = seed();
    const first = await handleTurn(
      post("/api/interview/turn", { interviewId: interview.id }),
      deps
    );
    const second = await handleTurn(
      post("/api/interview/turn", { interviewId: interview.id }),
      deps
    );
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ error: "busy" });
    open();
    await first.text();
  });

  it("keeps the user's message when the reply fails, and a retry answers it", async () => {
    const failing = setup("user-a", scriptedModel({ failStream: "start" }));
    const interview = failing.seed();
    await failing.store.insertMessage(interview.id, {
      role: "roald",
      kind: "opening",
      content: "Why did you come?",
    });
    const response = await handleTurn(
      post("/api/interview/turn", {
        interviewId: interview.id,
        content: "Orders get lost",
        clientMessageId: "client-message-2",
      }),
      failing.deps
    );
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "reply_failed" });
    await failing.settle();
    const stored = failing.messages.get(interview.id) ?? [];
    expect(stored.map((m) => m.role)).toEqual(["roald", "user"]);
    expect(interview.replyingUntil).toBeNull();

    // Retry with a working model: replies to the saved message.
    const retryDeps = { ...failing.deps, model: scriptedModel().model };
    const retry = await handleTurn(
      post("/api/interview/turn", { interviewId: interview.id }),
      retryDeps
    );
    expect(retry.headers.get("x-roald-task")).toBe("reply");
    await retry.text();
    await failing.settle();
    expect(failing.messages.get(interview.id)?.map((m) => m.role)).toEqual([
      "roald",
      "user",
      "roald",
    ]);
  });

  it("breaks the stream when the reply fails part way, and saves no half reply", async () => {
    const { deps, seed, messages, settle } = setup(
      "user-a",
      scriptedModel({ failStream: "middle" })
    );
    const interview = seed();
    const response = await handleTurn(
      post("/api/interview/turn", { interviewId: interview.id }),
      deps
    );
    expect(response.status).toBe(200);
    await expect(response.text()).rejects.toThrow();
    await settle();
    expect(messages.get(interview.id) ?? []).toEqual([]);
    expect(interview.replyingUntil).toBeNull();
  });

  it("recaps only after a break", async () => {
    const { deps, seed, messages, settle } = setup();
    const interview = seed();
    await deps.store.insertMessage(interview.id, {
      role: "roald",
      kind: "opening",
      content: "Why did you come?",
    });
    const fresh = await handleTurn(
      post("/api/interview/turn", { interviewId: interview.id, recap: true }),
      deps
    );
    expect(fresh.status).toBe(409);

    interview.lastActiveAt = new Date(Date.now() - 2 * 60 * 60_000);
    const later = await handleTurn(
      post("/api/interview/turn", { interviewId: interview.id, recap: true }),
      deps
    );
    expect(later.headers.get("x-roald-task")).toBe("recap");
    await later.text();
    await settle();
    expect(messages.get(interview.id)?.at(-1)?.kind).toBe("recap");
  });

  it("won't start before the website is read", async () => {
    const { deps, seed } = setup();
    const interview = seed("user-a", { status: "reading_website" });
    const response = await handleTurn(
      post("/api/interview/turn", { interviewId: interview.id }),
      deps
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "not_ready" });
  });
});

describe("completing", () => {
  it("needs all five covered, then completes once", async () => {
    const { deps, seed, completed, events } = setup();
    const interview = seed();
    const request = () =>
      handleComplete(
        post("/api/interview/complete", { interviewId: interview.id }),
        deps
      );
    expect((await request()).status).toBe(409);
    interview.coverage = {
      mandate: true,
      number: true,
      workflows: true,
      feasibility_facts: true,
      confirm_pass: true,
    };
    expect((await request()).status).toBe(200);
    expect((await request()).status).toBe(200);
    expect(completed).toEqual([interview.id]);
    expect(events.map((e) => e.kind)).toEqual(["completed"]);
  });
});
