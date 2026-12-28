import { randomUUID } from "node:crypto";
import type { CallInput, CallResult, ModelStream } from "@repo/model/client";
import {
  coveredCount,
  type Decision,
  emptyRecord,
  type InterviewRecord,
  type Workflow,
} from "./record";
import { isRecordCurrent, type ModelPort } from "./turn";
import type {
  BusinessForInterview,
  EventKind,
  Interview,
  InterviewMessage,
  InterviewStore,
} from "./types";

// An in-memory InterviewStore, a scripted model and records, for unit tests.

export const workflow = (overrides: Partial<Workflow> = {}): Workflow => ({
  name: "Order taking",
  area: "Sales",
  who_starts_it: "Customer",
  stages: [{ step: "Copy order", owner: "Sales", hands_to: "Warehouse" }],
  where_exceptions_go: "To the owner",
  what_done_looks_like: "Delivered",
  where_time_and_money_pile_up: null,
  systems_touched: ["Excel"],
  data_location_and_form: "A shared spreadsheet",
  who_would_use_a_build: "Sales",
  channel: "WhatsApp",
  how_often: "Daily",
  ...overrides,
});

export const decision = (overrides: Partial<Decision> = {}): Decision => ({
  role: "Sales",
  decision: "Whether stock is available to promise next-day delivery",
  information_used: "Shared spreadsheet",
  decided_by_feel: "Guesses when the sheet hasn't been updated",
  found_out_too_late: "Stockouts discovered after promising the customer",
  information_lacking: "Live warehouse stock counts",
  ...overrides,
});

/** A record with all five end conditions covered. */
export const fullRecord = (): InterviewRecord => {
  const record = emptyRecord();
  record.mandate.in_their_words = "Stop losing orders";
  record.number = {
    kind: "operating_number",
    value_as_stated: "40 orders a week",
    label: "orders per week",
  };
  record.workflows = [workflow()];
  record.decisions = [decision()];
  record.coverage = {
    mandate: true,
    number: true,
    workflows: true,
    feasibility_facts: true,
    confirm_pass: true,
  };
  return record;
};

export const business = (
  overrides: Partial<BusinessForInterview> = {}
): BusinessForInterview => ({
  id: randomUUID(),
  ownerUserId: "user-a",
  name: "Acme Trading",
  description: null,
  website: "acme.com.hk",
  websiteHost: "acme.com.hk",
  staffCount: "6-20",
  role: "owner",
  roleOther: null,
  ...overrides,
});

export const interview = (overrides: Partial<Interview> = {}): Interview => ({
  id: randomUUID(),
  businessId: null,
  userId: "user-a",
  websiteHost: "acme.com.hk",
  status: "in_progress",
  locale: "en",
  websiteStatus: "read",
  websiteSummary: "Acme sells kitchen tools to restaurants in Kowloon.",
  startedAt: new Date(),
  lastActiveAt: new Date(),
  completedAt: null,
  activeSeconds: 0,
  coverage: emptyRecord().coverage,
  record: null,
  recordVersion: 0,
  recordThroughSequence: 0,
  needsWhatsappOrWechat: false,
  questionBank: null,
  replyingUntil: null,
  ...overrides,
});

export const memoryStore = () => {
  const interviews = new Map<string, Interview>();
  const businesses = new Map<string, BusinessForInterview>();
  const messages = new Map<string, InterviewMessage[]>();
  const events: { interviewId: string; kind: EventKind }[] = [];
  const completed: string[] = [];

  const store: InterviewStore = {
    getInterview: (id) => Promise.resolve(interviews.get(id) ?? null),
    getInterviewForUser: (userId) =>
      Promise.resolve(
        [...interviews.values()].find((i) => i.userId === userId) ?? null
      ),
    isHostTakenByOther: (host, userId) =>
      Promise.resolve(
        [...interviews.values()].some(
          (i) => host && i.websiteHost === host && i.userId !== userId
        )
      ),
    getBusiness: (id) => Promise.resolve(businesses.get(id) ?? null),
    startInterview: (b, userId, locale) => {
      const existing = [...interviews.values()].find(
        (i) => i.websiteHost === b.websiteHost
      );
      if (existing) {
        return Promise.resolve(
          existing.userId === userId
            ? { ok: true as const, interview: existing, created: false }
            : { ok: false as const, reason: "taken" as const }
        );
      }
      const created = interview({
        businessId: b.id,
        userId,
        websiteHost: b.websiteHost,
        locale,
        status: "reading_website",
        websiteStatus: "pending",
        websiteSummary: null,
      });
      interviews.set(created.id, created);
      return Promise.resolve({
        ok: true as const,
        interview: created,
        created: true,
      });
    },
    saveWebsiteRead: (id, summary) => {
      const found = interviews.get(id);
      if (!found || found.websiteStatus !== "pending") {
        return Promise.resolve(false);
      }
      found.websiteSummary = summary;
      found.websiteStatus = summary === null ? "unreadable" : "read";
      if (found.status === "reading_website") {
        found.status = "in_progress";
      }
      return Promise.resolve(true);
    },
    listMessages: (id) => Promise.resolve([...(messages.get(id) ?? [])]),
    insertMessage: (id, message) => {
      const list = messages.get(id) ?? [];
      if (
        message.clientMessageId &&
        list.some((m) => m.clientMessageId === message.clientMessageId)
      ) {
        return Promise.resolve(null);
      }
      const saved: InterviewMessage = {
        id: randomUUID(),
        sequence: list.length + 1,
        role: message.role,
        kind: message.kind,
        content: message.content,
        clientMessageId: message.clientMessageId ?? null,
        createdAt: new Date(),
      };
      list.push(saved);
      messages.set(id, list);
      return Promise.resolve(saved);
    },
    claimReply: (id) => {
      const found = interviews.get(id);
      if (!found || (found.replyingUntil && found.replyingUntil > new Date())) {
        return Promise.resolve(false);
      }
      found.replyingUntil = new Date(Date.now() + 60_000);
      return Promise.resolve(true);
    },
    releaseReply: (id) => {
      const found = interviews.get(id);
      if (found) {
        found.replyingUntil = null;
      }
      return Promise.resolve();
    },
    claimRecap: (id, gapMs) => {
      const found = interviews.get(id);
      if (!found || Date.now() - found.lastActiveAt.getTime() <= gapMs) {
        return Promise.resolve(false);
      }
      found.lastActiveAt = new Date();
      return Promise.resolve(true);
    },
    touch: () => Promise.resolve(),
    saveRecord: (id, record, coverage, through) => {
      const found = interviews.get(id);
      if (!found || found.recordThroughSequence >= through) {
        return Promise.resolve(false);
      }
      found.record = record;
      found.coverage = coverage;
      found.recordThroughSequence = through;
      found.recordVersion += 1;
      found.needsWhatsappOrWechat = record.needs_whatsapp_or_wechat;
      return Promise.resolve(true);
    },
    addActiveTime: (id, seconds) => {
      const found = interviews.get(id);
      if (found) {
        found.activeSeconds += Math.min(seconds, 30);
      }
      return Promise.resolve();
    },
    addEvent: (interviewId, kind) => {
      events.push({ interviewId, kind });
      return Promise.resolve();
    },
    complete: (id, recordVersion) => {
      const found = interviews.get(id);
      if (
        !found ||
        found.status !== "in_progress" ||
        found.recordVersion !== recordVersion ||
        (found.replyingUntil && found.replyingUntil > new Date()) ||
        !isRecordCurrent(found, messages.get(id) ?? [])
      ) {
        return Promise.resolve(false);
      }
      found.status = "complete";
      found.completedAt = new Date();
      completed.push(id);
      return Promise.resolve(true);
    },
  };

  /** Adds an in-progress interview with its business for `userId`. */
  const seed = (userId = "user-a", overrides: Partial<Interview> = {}) => {
    const b = business({ ownerUserId: userId });
    businesses.set(b.id, b);
    const i = interview({ userId, businessId: b.id, ...overrides });
    interviews.set(i.id, i);
    return i;
  };

  return { store, interviews, messages, events, completed, seed };
};

/** A model that streams `reply` and returns `record` for structured calls. */
export const scriptedModel = (
  opts: {
    reply?: string;
    record?: InterviewRecord;
    /** Fail before the first word, or after it. */
    failStream?: "start" | "middle";
    /** The stream waits for this before its second chunk. */
    gate?: Promise<void>;
    /** The record call fails. */
    failRecord?: boolean;
    /** The record call waits for this. */
    recordGate?: Promise<void>;
  } = {}
) => {
  const calls: CallInput[] = [];
  const result = (text: string): CallResult => ({
    text,
    usageId: null,
    requestedModel: "testmaker/test-model",
    servedModel: "testmaker/test-model",
    servedProvider: "TestCloud",
    promptTokens: 1,
    completionTokens: 1,
    costUsd: 0,
    finishReason: "stop",
    latencyMs: 1,
    mismatch: false,
  });
  const model: ModelPort = {
    stream: (input): ModelStream => {
      calls.push(input);
      const text = opts.reply ?? "What made you come to Roald?";
      const fail = opts.failStream !== undefined;
      async function* run() {
        if (opts.failStream === "start") {
          throw new Error("provider down");
        }
        yield text.slice(0, 5);
        await opts.gate;
        if (fail) {
          throw new Error("provider down");
        }
        yield text.slice(5);
      }
      const iterator = run();
      const done = fail
        ? Promise.reject(new Error("provider down"))
        : (opts.gate ?? Promise.resolve()).then(() => result(text));
      done.catch(() => undefined);
      return { result: done, [Symbol.asyncIterator]: () => iterator };
    },
    complete: async <T>(input: CallInput) => {
      calls.push(input);
      await opts.recordGate;
      if (opts.failRecord) {
        throw new Error("provider down");
      }
      const data = (opts.record ?? emptyRecord()) as T;
      return { ...result(JSON.stringify(data)), data };
    },
  };
  return { model, calls };
};

/** Reads a whole response body as text. */
export const readAll = async (response: Response): Promise<string> =>
  response.text();

export const coverageCount = (i: Interview) => coveredCount(i.coverage);
