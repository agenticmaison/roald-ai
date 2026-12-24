import { randomUUID } from "node:crypto";
import { emptyRecord, type InterviewRecord } from "@repo/interview/record";
import { interview as makeInterview } from "@repo/interview/test-helpers";
import type { Interview } from "@repo/interview/types";
import type { CallInput, CompleteResult, Structured } from "@repo/model/client";
import { ModelResponseError } from "@repo/model/errors";
import { createFakeSearch } from "@repo/search/fake";
import type { SearchUsageRow } from "@repo/search/types";
import { synthesisReply } from "../model/dev/fake-synthesis.ts";
import type { Notice, RunDeps, SynthesisModel } from "./run";
import type {
  ChoiceRecord,
  FeedbackRecord,
  OptionRecord,
  SynthesisRecord,
  SynthesisStore,
} from "./types";

// An in-memory SynthesisStore, a scripted model (the fake OpenRouter's
// synthesis replies, so the fake is checked against the real schemas too)
// and the fake search, for unit tests.

export const completeRecord = (): InterviewRecord => {
  const record = emptyRecord();
  record.mandate.in_their_words = "Orders get lost between WhatsApp and Excel.";
  record.number = {
    kind: "operating_number",
    value_as_stated: "about 40 orders a week",
    label: "orders per week",
  };
  record.systems = [
    { name: "Microsoft 365 Excel", plan_or_edition: null, used_for: null },
  ];
  return record;
};

export const finishedInterview = (overrides: Partial<Interview> = {}) =>
  makeInterview({
    status: "complete",
    completedAt: new Date(),
    record: completeRecord(),
    ...overrides,
  });

export const memorySynthesisStore = () => {
  const syntheses = new Map<string, SynthesisRecord>();
  const options: OptionRecord[] = [];
  const choices = new Map<
    string,
    Omit<ChoiceRecord, "rootOptionId"> & { userId: string }
  >();
  const feedback: FeedbackRecord[] = [];
  const emails = new Map<string, string>();
  const enqueued: { interviewId: string; synthesisId: string }[] = [];
  const retries: {
    operatorEmail: string;
    previousError: string | null;
    synthesisId: string;
  }[] = [];

  const create = (interviewId: string, round: number): SynthesisRecord => {
    const record: SynthesisRecord = {
      id: randomUUID(),
      interviewId,
      round,
      status: "queued",
      currentStep: "record",
      steps: {},
      result: null,
      rejectedCandidates: [],
      rescope: null,
      researchSources: [],
      error: null,
      attempts: 0,
      completedAt: null,
      notifiedAt: null,
      createdAt: new Date(),
    };
    syntheses.set(record.id, record);
    return record;
  };

  const get = (id: string) => syntheses.get(id) as SynthesisRecord;
  const forInterview = (interviewId: string) =>
    [...syntheses.values()]
      .filter((s) => s.interviewId === interviewId)
      .sort((a, b) => a.round - b.round);
  const clone = <T>(value: T): T => structuredClone(value);

  const store: SynthesisStore = {
    getSynthesis: (id) =>
      Promise.resolve(syntheses.has(id) ? clone(get(id)) : null),
    latestSynthesis: (interviewId) =>
      Promise.resolve(clone(forInterview(interviewId).at(-1) ?? null)),
    listSyntheses: (interviewId) =>
      Promise.resolve(clone(forInterview(interviewId))),
    ensureFirstRound: (interviewId) =>
      Promise.resolve(
        clone(
          forInterview(interviewId).find((s) => s.round === 1) ??
            create(interviewId, 1)
        )
      ),
    startRun: (id) => {
      const s = get(id);
      if (s.status === "queued" || s.status === "running") {
        s.status = "running";
        s.attempts++;
      }
      return Promise.resolve();
    },
    setStep: (id, step) => {
      get(id).currentStep = step;
      return Promise.resolve();
    },
    saveStep: (id, key, value, step) => {
      const s = get(id);
      s.steps = { ...s.steps, [key]: clone(value) };
      if (step) {
        s.currentStep = step;
      }
      return Promise.resolve();
    },
    requeue: (id, operatorEmail) => {
      const s = syntheses.get(id);
      if (s?.status !== "failed") {
        return Promise.resolve(null);
      }
      retries.push({
        synthesisId: id,
        operatorEmail,
        previousError: s.error,
      });
      s.status = "queued";
      s.error = null;
      enqueued.push({ interviewId: s.interviewId, synthesisId: id });
      return Promise.resolve(clone(s));
    },
    recordError: (id, code) => {
      get(id).error = code;
      return Promise.resolve();
    },
    fail: (id, code) => {
      const s = get(id);
      if (s.status !== "complete") {
        s.status = "failed";
        s.error = code;
      }
      return Promise.resolve();
    },
    finish: (id, done) => {
      const s = get(id);
      if (s.status === "complete" || s.status === "failed") {
        return Promise.resolve(false);
      }
      Object.assign(s, {
        status: "complete",
        currentStep: "done",
        completedAt: new Date(),
        result: clone(done.result),
        rejectedCandidates: clone(done.rejected),
        researchSources: clone(done.research),
        rescope: clone(done.rescope ?? null),
        error: null,
      });
      for (const option of done.options) {
        options.push({
          ...clone(option),
          id: randomUUID(),
          synthesisId: id,
          createdAt: new Date(),
        });
      }
      return Promise.resolve(true);
    },
    markNotified: (id) => {
      get(id).notifiedAt ??= new Date();
      return Promise.resolve();
    },
    listOptions: (synthesisId) =>
      Promise.resolve(
        clone(
          options
            .filter((o) => o.synthesisId === synthesisId)
            .sort((a, b) => a.position - b.position)
        )
      ),
    getOption: (optionId) => {
      const found = options.find((o) => o.id === optionId);
      return Promise.resolve(found ? clone(found) : null);
    },
    getChoice: (interviewId) => {
      const found = choices.get(interviewId);
      if (!found) {
        return Promise.resolve(null);
      }
      const { userId: _userId, ...choice } = found;
      const option = options.find((o) => o.id === choice.optionId);
      return Promise.resolve(
        clone({
          ...choice,
          rootOptionId: option?.carriedFrom ?? choice.optionId,
        })
      );
    },
    choose: (interviewId, userId, optionId) => {
      const option = options.find((o) => o.id === optionId);
      if (!option || get(option.synthesisId).interviewId !== interviewId) {
        return Promise.resolve("not_found" as const);
      }
      const existing = choices.get(interviewId);
      if (
        existing &&
        (existing.status !== "chosen" || existing.depositReportedAt !== null)
      ) {
        return Promise.resolve("locked" as const);
      }
      choices.set(interviewId, {
        id: existing?.id ?? randomUUID(),
        interviewId,
        userId,
        optionId,
        status: "chosen",
        chosenAt: new Date(),
        paidAt: null,
        depositReportedAt: null,
        depositPayerPhone: null,
        depositReferenceNote: null,
      });
      return Promise.resolve("ok" as const);
    },
    reportDeposit: (interviewId, input) => {
      const found = choices.get(interviewId);
      if (!found) {
        return Promise.resolve("not_found" as const);
      }
      if (found.paidAt !== null) {
        return Promise.resolve("already_paid" as const);
      }
      found.depositReportedAt = new Date();
      found.depositPayerPhone = input.payerPhone;
      found.depositReferenceNote = input.referenceNote;
      return Promise.resolve("ok" as const);
    },
    listFeedback: (interviewId) =>
      Promise.resolve(
        clone(
          feedback
            .filter((f) => f.interviewId === interviewId)
            .sort((a, b) => a.afterRound - b.afterRound)
        )
      ),
    insertFeedback: (interviewId, afterRound, whatIsWrong) => {
      if (
        feedback.some(
          (f) => f.interviewId === interviewId && f.afterRound === afterRound
        )
      ) {
        return Promise.resolve(null);
      }
      const row: FeedbackRecord = {
        id: randomUUID(),
        interviewId,
        afterRound,
        whatIsWrong,
        followUp: null,
        answer: null,
        answeredAt: null,
      };
      feedback.push(row);
      return Promise.resolve(clone(row));
    },
    setFollowUp: (id, followUp) => {
      const row = feedback.find((f) => f.id === id);
      if (row && row.followUp === null) {
        row.followUp = followUp;
      }
      return Promise.resolve();
    },
    answerFeedback: (id, answer) => {
      const row = feedback.find((f) => f.id === id);
      if (!row || row.answer !== null || row.followUp === null) {
        return Promise.resolve(null);
      }
      row.answer = answer;
      row.answeredAt = new Date();
      const next = create(row.interviewId, row.afterRound + 1);
      enqueued.push({ interviewId: row.interviewId, synthesisId: next.id });
      return Promise.resolve(clone(next));
    },
    userEmail: (userId) => Promise.resolve(emails.get(userId) ?? null),
  };

  /** Sets a choice's status as Sean would after sending the invoice. */
  const invoice = (interviewId: string) => {
    const found = choices.get(interviewId);
    if (found) {
      found.status = "invoiced";
    }
  };

  return {
    store,
    syntheses,
    options,
    feedback,
    emails,
    enqueued,
    retries,
    invoice,
  };
};

export type Override = (
  name: string,
  messages: CallInput["messages"],
  call: number
) => unknown | undefined;

/**
 * A model that answers each structured call with the fake OpenRouter's
 * scripted reply, unless `override` returns something for it. An override
 * that returns an Error is thrown.
 */
export const scriptedSynthesisModel = (override?: Override) => {
  const calls: {
    name: string;
    purpose: string;
    messages: CallInput["messages"];
  }[] = [];
  const model: SynthesisModel = {
    complete<T>(
      input: CallInput & { structured: Structured<T> }
    ): Promise<CompleteResult<T>> {
      const name = input.structured.name;
      calls.push({ name, purpose: input.purpose, messages: input.messages });
      const count = calls.filter((c) => c.name === name).length;
      const value =
        override?.(name, input.messages, count) ??
        synthesisReply(name, input.messages);
      if (value instanceof Error) {
        return Promise.reject(value);
      }
      const parsed = input.structured.schema.safeParse(value);
      if (!parsed.success) {
        return Promise.reject(
          new ModelResponseError(
            "Structured output does not match the schema",
            "bad_structured_output",
            { cause: parsed.error }
          )
        );
      }
      return Promise.resolve({
        data: parsed.data,
        text: JSON.stringify(value),
        completionTokens: 1,
        promptTokens: 1,
        costUsd: 0,
        finishReason: "stop",
        latencyMs: 1,
        mismatch: false,
        requestedModel: "fakemaker/test",
        servedModel: "fakemaker/test",
        servedProvider: "Fake",
        usageId: randomUUID(),
      });
    },
  };
  return { model, calls };
};

export const setup = (
  options: { interview?: Interview; override?: Override } = {}
) => {
  const memory = memorySynthesisStore();
  const interview = options.interview ?? finishedInterview();
  const interviews = new Map([[interview.id, interview]]);
  const scripted = scriptedSynthesisModel(options.override);
  const searchUsage: SearchUsageRow[] = [];
  const notices: Notice[] = [];
  const deps: RunDeps = {
    store: memory.store,
    interviews: {
      getInterview: (id) => Promise.resolve(interviews.get(id) ?? null),
      getBusiness: () => Promise.resolve(null),
    },
    model: scripted.model,
    search: createFakeSearch({
      recordUsage: (row) => {
        searchUsage.push(row);
        return Promise.resolve();
      },
    }),
    notify: (notice) => {
      notices.push(notice);
      return Promise.resolve();
    },
    today: () => new Date("2026-12-17T04:00:00Z"),
  };
  return {
    ...memory,
    interview,
    interviews,
    deps,
    calls: scripted.calls,
    searchUsage,
    notices,
  };
};
