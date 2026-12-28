import { errorFields, log } from "@repo/log";
import type {
  CallInput,
  CompleteResult,
  ModelStream,
  Structured,
} from "@repo/model/client";
import {
  type BusinessFacts,
  buildRecordMessages,
  buildTurnMessages,
  type TranscriptMessage,
  type TurnTask,
} from "./prompt";
import {
  coverageOf,
  emptyRecord,
  type InterviewRecord,
  interviewRecordSchema,
  readyToConfirm,
} from "./record";
import type {
  Interview,
  InterviewMessage,
  InterviewStore,
  MessageKind,
} from "./types";

// One of the interviewer's turns, from the user's message to the stored reply.
//
// 1. Take the interview's reply lock, so only one reply is written at a time.
// 2. Save the user's message first (idempotent on the browser's message id).
// 3. Stream the interviewer's reply to the browser while reading it to the end, even if
//    the browser goes away, and save it whole when the stream ends. A call
//    that fails part way saves nothing; the user's message stays and the
//    browser offers a retry, which writes the reply once.
// 4. In the background, rewrite the interview record from the transcript.
//    Near the end of the interview the reply waits for that rewrite, because
//    what the interviewer says next (confirm, or "you can finish") depends on it.

/** How long a reply may hold the lock before it expires on its own. */
export const REPLY_LOCK_MS = 3 * 60_000;

/** A return after this long gets a recap from the interviewer. */
export const RECAP_GAP_MS = 30 * 60_000;

export const MAX_MESSAGE_CHARS = 8000;

/**
 * How long a reply near the end waits for the record. The real model took
 * 10 s at the median and 33 s at most in the internal test; the route may
 * run for 120 s in all.
 */
export const RECORD_WAIT_MS = 45_000;

export interface ModelPort {
  complete<T>(
    input: CallInput & { structured: Structured<T> }
  ): Promise<CompleteResult<T>>;
  stream(input: CallInput): ModelStream;
}

export interface TurnDeps {
  model: ModelPort;
  store: InterviewStore;
  /** Keeps work going after the response is sent (Next's `after`). */
  waitUntil: (promise: Promise<unknown>) => void;
}

export interface TurnRequest {
  clientMessageId?: string;
  content?: string;
  /** Ask for a recap after a break. */
  recap?: boolean;
}

export type TurnRefusal =
  | "busy"
  | "not_ready"
  | "nothing_to_do"
  | "complete"
  | "no_business"
  /** The model call failed before the first word: nothing was sent or saved. */
  | "reply_failed";

export type TurnOutcome =
  | { ok: true; stream: ReadableStream<Uint8Array>; task: TurnTask }
  | { ok: false; reason: TurnRefusal };

const toTranscript = (messages: InterviewMessage[]): TranscriptMessage[] =>
  messages.map((m) => ({ role: m.role, content: m.content }));

const businessFacts = async (
  store: InterviewStore,
  interview: Interview
): Promise<BusinessFacts | null> => {
  if (!interview.businessId) {
    return null;
  }
  const business = await store.getBusiness(interview.businessId);
  return business
    ? {
        name: business.name,
        website: business.website,
        description: business.description,
        staffCount: business.staffCount,
        role: business.role,
        roleOther: business.roleOther,
      }
    : null;
};

/** Decides what the interviewer writes now, saving the user's message if there is one. */
const planTurn = async (
  interview: Interview,
  request: TurnRequest,
  store: InterviewStore
): Promise<{ task: TurnTask } | { refusal: TurnRefusal }> => {
  const messages = await store.listMessages(interview.id);
  const last = messages.at(-1);
  const content = request.content?.trim();

  if (content) {
    if (last?.role === "user") {
      // Resent after a dropped connection: reply to it, don't store it twice.
      return last.clientMessageId &&
        last.clientMessageId === request.clientMessageId
        ? { task: "reply" }
        : { refusal: "nothing_to_do" };
    }
    if (!last) {
      return { refusal: "not_ready" };
    }
    const saved = await store.insertMessage(interview.id, {
      role: "user",
      kind: "answer",
      content: content.slice(0, MAX_MESSAGE_CHARS),
      clientMessageId: request.clientMessageId ?? null,
    });
    if (!saved) {
      // Already stored and already answered (the last message is the interviewer's).
      return { refusal: "nothing_to_do" };
    }
    await store.addEvent(interview.id, "message_sent");
    return { task: "reply" };
  }
  if (!last) {
    return { task: "opening" };
  }
  if (last.role === "user") {
    return { task: "reply" };
  }
  if (request.recap && (await store.claimRecap(interview.id, RECAP_GAP_MS))) {
    return { task: "recap" };
  }
  return { refusal: "nothing_to_do" };
};

const KIND: Record<TurnTask, MessageKind> = {
  opening: "opening",
  reply: "reply",
  recap: "recap",
};

/** Resolves when the promise does, or after `ms` if that comes first. */
const settledWithin = async (
  promise: Promise<unknown>,
  ms: number
): Promise<void> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  try {
    await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
};

/** The saved record takes in the user's latest message. */
export const isRecordCurrent = (
  interview: Interview,
  messages: InterviewMessage[]
): boolean => {
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  return !lastUser || lastUser.sequence <= interview.recordThroughSequence;
};

/**
 * The record a reply is written from. The update for the user's new message
 * runs alongside the reply so the chat never waits for it, except once only
 * the confirm pass is left: then the interviewer may be about to say the user can
 * finish, which is true only if the update is saved.
 */
const recordForReply = async (
  interview: Interview,
  messages: InterviewMessage[],
  deps: TurnDeps
): Promise<{ record: InterviewRecord; recordCurrent: boolean }> => {
  const update = updateRecord(interview.id, deps);
  deps.waitUntil(update);
  let latest = interview;
  if (readyToConfirm(coverageOf(interview.record ?? emptyRecord()))) {
    await settledWithin(update, RECORD_WAIT_MS);
    latest = (await deps.store.getInterview(interview.id)) ?? interview;
  }
  return {
    record: latest.record ?? emptyRecord(),
    recordCurrent: isRecordCurrent(latest, messages),
  };
};

/**
 * Starts one of the interviewer's turns for an interview the caller has already
 * checked belongs to the signed-in user.
 */
export const startTurn = async (
  interview: Interview,
  request: TurnRequest,
  deps: TurnDeps
): Promise<TurnOutcome> => {
  if (interview.status === "complete" || interview.status === "abandoned") {
    return { ok: false, reason: "complete" };
  }
  if (interview.status !== "in_progress") {
    return { ok: false, reason: "not_ready" };
  }
  const business = await businessFacts(deps.store, interview);
  if (!business) {
    return { ok: false, reason: "no_business" };
  }
  if (!(await deps.store.claimReply(interview.id, REPLY_LOCK_MS))) {
    return { ok: false, reason: "busy" };
  }

  let plan: Awaited<ReturnType<typeof planTurn>>;
  try {
    plan = await planTurn(interview, request, deps.store);
  } catch (error) {
    await deps.store.releaseReply(interview.id);
    throw error;
  }
  if ("refusal" in plan) {
    await deps.store.releaseReply(interview.id);
    return { ok: false, reason: plan.refusal };
  }
  const { task } = plan;
  let messages: InterviewMessage[];
  let notes: Awaited<ReturnType<typeof recordForReply>>;
  try {
    messages = await deps.store.listMessages(interview.id);
    notes =
      task === "reply"
        ? await recordForReply(interview, messages, deps)
        : { record: interview.record ?? emptyRecord(), recordCurrent: true };
  } catch (error) {
    await deps.store.releaseReply(interview.id);
    throw error;
  }

  const modelStream = deps.model.stream({
    purpose: "interview",
    subject: { type: "interview", id: interview.id },
    messages: buildTurnMessages({
      business,
      locale: interview.locale,
      questionBank: interview.questionBank,
      ...notes,
      task,
      transcript: toTranscript(messages),
      websiteSummary: interview.websiteSummary,
    }),
    // No request signal: the reply is read to the end and saved even if the
    // browser disconnects, so it is there when the user comes back.
  });

  const encoder = new TextEncoder();
  let browserGone = false;
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const send = (chunk: string) => {
    if (browserGone || !controller) {
      return;
    }
    try {
      controller.enqueue(encoder.encode(chunk));
    } catch {
      browserGone = true;
    }
  };

  // The response starts with the interviewer's first words, so a call that fails
  // before any arrive is answered with a plain error status instead of a
  // stream that breaks before its first byte (which browsers may resend).
  let markStarted: (started: boolean) => void = () => undefined;
  const firstWords = new Promise<boolean>((resolve) => {
    markStarted = resolve;
  });

  const pump = async () => {
    const started = Date.now();
    try {
      let text = "";
      for await (const delta of modelStream) {
        text += delta;
        markStarted(true);
        send(delta);
      }
      const result = await modelStream.result;
      const reply = text.trim();
      if (!reply) {
        throw new Error("Empty reply");
      }
      await deps.store.insertMessage(interview.id, {
        role: "interviewer",
        kind: KIND[task],
        content: reply,
        modelUsageId: result.usageId,
      });
      log.info("interview.turn", {
        interview_id: interview.id,
        task,
        duration_ms: Date.now() - started,
        browser_gone: browserGone,
      });
      markStarted(true);
      if (!browserGone) {
        controller?.close();
      }
    } catch (error) {
      log.error("interview.turn.failed", {
        interview_id: interview.id,
        task,
        ...errorFields(error),
      });
      markStarted(false);
      if (!browserGone) {
        try {
          controller?.error(new Error("reply_failed"));
        } catch {
          // Already closed.
        }
      }
    } finally {
      await deps.store.releaseReply(interview.id);
    }
  };

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
      deps.waitUntil(pump());
    },
    cancel() {
      browserGone = true;
    },
  });
  if (!(await firstWords)) {
    browserGone = true;
    await stream.cancel().catch(() => undefined);
    return { ok: false, reason: "reply_failed" };
  }
  return { ok: true, stream, task };
};

/**
 * Rewrites the interview record from the transcript up to the latest user
 * message. Skipped when the stored record already covers it; a slower,
 * older update never overwrites a newer one. Never throws.
 */
export const updateRecord = async (
  interviewId: string,
  deps: Pick<TurnDeps, "model" | "store">
): Promise<void> => {
  try {
    const interview = await deps.store.getInterview(interviewId);
    if (!interview) {
      return;
    }
    const messages = await deps.store.listMessages(interviewId);
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser || lastUser.sequence <= interview.recordThroughSequence) {
      return;
    }
    const through = messages.filter((m) => m.sequence <= lastUser.sequence);
    const business = await businessFacts(deps.store, interview);
    if (!business) {
      return;
    }
    const result = await deps.model.complete({
      purpose: "interview_record",
      subject: { type: "interview", id: interviewId },
      structured: { name: "interview_record", schema: interviewRecordSchema },
      messages: buildRecordMessages({
        business,
        record: interview.record ?? emptyRecord(),
        transcript: toTranscript(through),
        websiteSummary: interview.websiteSummary,
      }),
    });
    const record: InterviewRecord = result.data;
    const coverage = coverageOf(record);
    await deps.store.saveRecord(
      interviewId,
      record,
      coverage,
      lastUser.sequence
    );
  } catch (error) {
    log.error("interview.record.failed", {
      interview_id: interviewId,
      ...errorFields(error),
    });
  }
};
