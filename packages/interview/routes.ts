import { z } from "zod";
import {
  COVERAGE_KEYS,
  type Coverage,
  coverageOf,
  coveredCount,
  emptyRecord,
  isComplete,
} from "./record";
import { isRecordCurrent, startTurn, type TurnDeps } from "./turn";
import type { Interview, InterviewMessage, InterviewStore } from "./types";

// The bodies of the interview's route handlers. Each one checks the session
// (read from the database by `userId`) and that the interview belongs to the
// signed-in user before doing anything. An interview that isn't theirs gets
// the same 404 as one that doesn't exist. Responses are never cached.

export interface RouteDeps extends TurnDeps {
  /** The signed-in, verified user's id from a database session check, or null. */
  userId: () => Promise<string | null>;
}

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: NO_STORE });

const empty = (status: number): Response =>
  new Response(null, { status, headers: NO_STORE });

const idSchema = z.uuid();

const readJson = async (request: Request): Promise<unknown> => {
  try {
    // sendBeacon posts text/plain, so parse the text whatever the type.
    return JSON.parse(await request.text());
  } catch {
    return null;
  }
};

type Owned =
  | { ok: true; interview: Interview; userId: string }
  | { ok: false; response: Response };

/** The session check and the ownership check, in that order. */
export const ownedInterview = async (
  interviewId: unknown,
  deps: Pick<RouteDeps, "userId" | "store">
): Promise<Owned> => {
  const userId = await deps.userId();
  if (!userId) {
    return { ok: false, response: json({ error: "unauthorized" }, 401) };
  }
  const id = idSchema.safeParse(interviewId);
  const interview = id.success ? await deps.store.getInterview(id.data) : null;
  if (!interview || interview.userId !== userId) {
    return { ok: false, response: json({ error: "not_found" }, 404) };
  }
  return { ok: true, interview, userId };
};

export interface ClientMessage {
  /** The id the browser gave the user's message, to tell whether it was saved. */
  clientMessageId: string | null;
  content: string;
  id: string;
  role: InterviewMessage["role"];
  sequence: number;
}

export interface InterviewState {
  coverage: Coverage;
  covered: number;
  id: string;
  messages: ClientMessage[];
  /** All five end conditions are covered and saved: the user may finish. */
  ready: boolean;
  /** The record reflects the latest user message. */
  recordCurrent: boolean;
  replying: boolean;
  status: Interview["status"];
  total: number;
  websiteStatus: Interview["websiteStatus"];
}

export const interviewState = async (
  interview: Interview,
  store: InterviewStore
): Promise<InterviewState> => {
  const messages = await store.listMessages(interview.id);
  const coverage = coverageOf(interview.record ?? emptyRecord());
  const recordCurrent = isRecordCurrent(interview, messages);
  return {
    id: interview.id,
    status: interview.status,
    websiteStatus: interview.websiteStatus,
    messages: messages.map((m) => ({
      id: m.id,
      clientMessageId: m.clientMessageId,
      sequence: m.sequence,
      role: m.role,
      content: m.content,
    })),
    coverage,
    covered: coveredCount(coverage),
    total: COVERAGE_KEYS.length,
    ready: recordCurrent && isComplete(coverage),
    recordCurrent,
    replying:
      interview.replyingUntil !== null &&
      interview.replyingUntil.getTime() > Date.now(),
  };
};

const turnSchema = z.object({
  interviewId: z.string(),
  content: z.string().max(20_000).optional(),
  clientMessageId: z.string().min(8).max(100).optional(),
  recap: z.boolean().optional(),
});

/** POST /api/interview/turn: streams Roald's next turn as plain text. */
export const handleTurn = async (
  request: Request,
  deps: RouteDeps
): Promise<Response> => {
  const body = turnSchema.safeParse(await readJson(request));
  const owned = await ownedInterview(
    body.success ? body.data.interviewId : null,
    deps
  );
  if (!owned.ok) {
    return owned.response;
  }
  if (!body.success) {
    return json({ error: "bad_request" }, 400);
  }
  const outcome = await startTurn(owned.interview, body.data, deps);
  if (!outcome.ok) {
    return json(
      { error: outcome.reason },
      outcome.reason === "reply_failed" ? 502 : 409
    );
  }
  return new Response(outcome.stream, {
    headers: {
      ...NO_STORE,
      "Content-Type": "text/plain; charset=utf-8",
      "X-Accel-Buffering": "no",
      "X-Roald-Task": outcome.task,
    },
  });
};

/** GET /api/interview/state?id=...: the transcript and progress. */
export const handleState = async (
  request: Request,
  deps: Pick<RouteDeps, "userId" | "store">
): Promise<Response> => {
  const owned = await ownedInterview(
    new URL(request.url).searchParams.get("id"),
    deps
  );
  if (!owned.ok) {
    return owned.response;
  }
  return json(await interviewState(owned.interview, deps.store));
};

const activitySchema = z.object({
  interviewId: z.string(),
  seconds: z.number().int().min(0).max(600),
});

/** POST /api/interview/activity: a heartbeat of active seconds. */
export const handleActivity = async (
  request: Request,
  deps: Pick<RouteDeps, "userId" | "store">
): Promise<Response> => {
  const body = activitySchema.safeParse(await readJson(request));
  const owned = await ownedInterview(
    body.success ? body.data.interviewId : null,
    deps
  );
  if (!owned.ok) {
    return owned.response;
  }
  if (!body.success) {
    return json({ error: "bad_request" }, 400);
  }
  await deps.store.addActiveTime(owned.interview.id, body.data.seconds);
  return empty(204);
};

const eventSchema = z.object({
  interviewId: z.string(),
  kind: z.enum(["opened", "left", "resumed"]),
});

/** POST /api/interview/event: opened, left (tab hidden) or resumed. */
export const handleEvent = async (
  request: Request,
  deps: Pick<RouteDeps, "userId" | "store">
): Promise<Response> => {
  const body = eventSchema.safeParse(await readJson(request));
  const owned = await ownedInterview(
    body.success ? body.data.interviewId : null,
    deps
  );
  if (!owned.ok) {
    return owned.response;
  }
  if (!body.success) {
    return json({ error: "bad_request" }, 400);
  }
  await deps.store.addEvent(owned.interview.id, body.data.kind);
  return empty(204);
};

/**
 * POST /api/interview/complete: the user confirms the end once all five end
 * conditions are covered, read again from the record. The store refuses
 * when the record has changed since, or while a message is still being
 * answered or isn't in the record yet. Marks
 * it complete and enqueues synthesis.
 */
export const handleComplete = async (
  request: Request,
  deps: Pick<RouteDeps, "userId" | "store"> & { afterComplete?: () => void }
): Promise<Response> => {
  const body = z
    .object({ interviewId: z.string() })
    .safeParse(await readJson(request));
  const owned = await ownedInterview(
    body.success ? body.data.interviewId : null,
    deps
  );
  if (!owned.ok) {
    return owned.response;
  }
  const { interview } = owned;
  if (interview.status === "complete") {
    return json({ ok: true });
  }
  if (!isComplete(coverageOf(interview.record ?? emptyRecord()))) {
    return json({ error: "not_covered" }, 409);
  }
  if (!(await deps.store.complete(interview.id, interview.recordVersion))) {
    return json({ error: "not_in_progress" }, 409);
  }
  await deps.store.addEvent(interview.id, "completed");
  deps.afterComplete?.();
  return json({ ok: true });
};
