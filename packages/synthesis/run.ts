import type { InterviewStore } from "@repo/interview/types";
import { errorFields, log } from "@repo/log";
import type {
  CallInput,
  ChatMessage,
  CompleteResult,
  Structured,
} from "@repo/model/client";
import { ModelError } from "@repo/model/errors";
import type { Purpose } from "@repo/model/policy";
import {
  customerView,
  OPTION_COUNT,
  type PricingConfig,
  priceScope,
  pricingConfig,
  type Scope,
  type Synthesis,
  scopeResponseFormat,
  scopeSchema,
  synthesisResponseFormat,
  synthesisSchema,
} from "@repo/scope";
import type { SearchClient, SearchResult } from "@repo/search/types";
import type { z } from "zod";
import {
  type Assessed,
  applyGate,
  checkRecord,
  chooseDistinct,
  GATE_LINES,
  indexResearch,
  normalise,
  notChosenLines,
  pickIndex,
  type RecordCheck,
  type Rejected,
  type ResearchIndex,
  rank,
  recordUsable,
} from "./gate";
import { deliveryDate, priceOptions } from "./pricing";
import {
  candidatesMessages,
  type Feedback,
  mapMessages,
  pickReasonMessages,
  researchMessages,
  researchObjective,
  researchQueries,
  type SynthesisInput,
  scopeMessages,
  scopesMessages,
  scoreMessages,
  shrinkMessages,
} from "./prompt";
import {
  type Candidate,
  type CandidateScore,
  type CurrentStateMap,
  candidatesSchema,
  mapSchema,
  pickReasonSchema,
  type Research,
  researchSchema,
  type SystemResearch,
  scoresSchema,
  strict,
} from "./schema";
import type { Step, SynthesisRecord, SynthesisStore } from "./types";

// Synthesis: the interview record in, three priced options out. It runs as
// the `synthesis` job, once per round, over the whole written record.
//
//   record      check the mandate, the number and the systems are there
//   map         how things run today                      (model: synthesis)
//   candidates  every credible candidate, value and shape  (model: synthesis)
//   research    per system: search, then read the results  (search + model: research)
//   score       impact, feasibility, time with reasoning   (model: synthesis)
//               then in code: the gate, the ranking, three different problems, the pick
//   scopes      a structured scope per option              (model: synthesis, strict synthesis format)
//   price       code prices each; over the cap, shrink (twice at most), then
//               replace with the next candidate
//
// Each step's validated output is saved before the next starts, so a retry
// resumes after the last finished step instead of paying for it again. A
// model reply that fails validation is retried once with the problems listed.

export const MAX_SHRINKS = 2;
const MAX_PROBLEMS = 20;

export interface SynthesisModel {
  complete<T>(
    input: CallInput & { structured: Structured<T> }
  ): Promise<CompleteResult<T>>;
}

export interface Notice {
  interviewId: string;
  locale: "en" | "zh-Hant";
  synthesisId: string;
  userId: string;
}

export interface RunDeps {
  config?: PricingConfig;
  interviews: Pick<InterviewStore, "getInterview" | "getBusiness">;
  model: SynthesisModel;
  /** Emails the user that their options are ready. */
  notify: (notice: Notice) => Promise<void>;
  search: SearchClient;
  store: SynthesisStore;
  today?: () => Date;
}

/** A failure with a code that is safe to store and log. */
export class SynthesisFailure extends Error {
  readonly code: string;
  readonly permanent: boolean;

  constructor(code: string, permanent: boolean, options?: ErrorOptions) {
    super(`Synthesis failed: ${code}`, options);
    this.name = "SynthesisFailure";
    this.code = code;
    this.permanent = permanent;
  }
}

// ------------------------------------------------- one validated model call

const issuesOf = (error: unknown): string[] => {
  const cause = (error as { cause?: unknown }).cause;
  const issues = (cause as { issues?: { path: unknown[]; message: string }[] })
    ?.issues;
  if (Array.isArray(issues)) {
    return issues.map(
      (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`
    );
  }
  return ["The reply was not valid JSON."];
};

interface StepCall<T> {
  jsonSchema: Record<string, unknown>;
  messages: ChatMessage[];
  name: string;
  purpose: Purpose;
  schema: z.ZodType<T>;
  signal?: AbortSignal;
  subjectId: string;
  /** Checks beyond the schema; returns problems in plain words. */
  validate?: (data: T) => string[];
}

/**
 * One structured model call. When the reply fails the schema or `validate`,
 * it is asked once more with the problems listed; a second bad reply fails
 * the attempt (the job retries later).
 */
export const callStep = async <T>(
  model: SynthesisModel,
  call: StepCall<T>
): Promise<T> => {
  let messages = call.messages;
  for (let attempt = 1; ; attempt++) {
    let problems: string[];
    try {
      const result = await model.complete({
        purpose: call.purpose,
        subject: { type: "synthesis", id: call.subjectId },
        signal: call.signal,
        messages,
        structured: {
          name: call.name,
          schema: call.schema,
          jsonSchema: call.jsonSchema,
        },
      });
      problems = call.validate?.(result.data) ?? [];
      if (problems.length === 0) {
        return result.data;
      }
    } catch (error) {
      if (
        !(error instanceof ModelError && error.code === "bad_structured_output")
      ) {
        throw error;
      }
      problems = issuesOf(error);
    }
    log.warn("synthesis.invalid_output", {
      synthesis_id: call.subjectId,
      step: call.name,
      attempt,
      problems: problems.length,
    });
    if (attempt >= 2) {
      throw new SynthesisFailure("invalid_output", false);
    }
    messages = [
      ...call.messages,
      {
        role: "user",
        content: `Your previous reply was not valid:\n- ${problems
          .slice(0, MAX_PROBLEMS)
          .join("\n- ")}\nReply again with JSON that fixes every problem.`,
      },
    ];
  }
};

// ---------------------------------------------------------------- validators

const duplicateIds = (ids: string[]) =>
  ids.filter((id, i) => ids.indexOf(id) !== i);

export const validateCandidates = (data: { candidates: Candidate[] }) => {
  const dupes = duplicateIds(data.candidates.map((c) => c.id));
  return dupes.length > 0
    ? [`Candidate ids must be unique; repeated: ${dupes.join(", ")}.`]
    : [];
};

export const validateScores =
  (candidates: Candidate[]) =>
  (data: { candidates: CandidateScore[] }): string[] => {
    const wanted = new Set(candidates.map((c) => c.id));
    const got = data.candidates.map((c) => c.id);
    const problems: string[] = [];
    const missing = [...wanted].filter((id) => !got.includes(id));
    if (missing.length > 0) {
      problems.push(`Score every candidate; missing: ${missing.join(", ")}.`);
    }
    const unknown = got.filter((id) => !wanted.has(id));
    if (unknown.length > 0) {
      problems.push(`Unknown candidate ids: ${unknown.join(", ")}.`);
    }
    const dupes = duplicateIds(got);
    if (dupes.length > 0) {
      problems.push(
        `Score each candidate once; repeated: ${dupes.join(", ")}.`
      );
    }
    return problems;
  };

export const validateResearch =
  (results: SearchResult[]) =>
  (data: Research): string[] => {
    const urls = new Set(results.map((r) => r.url));
    const invented = data.sources.filter((s) => !urls.has(s.url));
    const problems = invented.map(
      (s) => `Source ${s.url} is not in the search results.`
    );
    if (data.documented && data.sources.length === 0) {
      problems.push("documented is true but no source backs it.");
    }
    return problems;
  };

/** Every connection must be to a system research found documented. */
export const connectionProblems = (
  scope: Scope,
  research: ResearchIndex
): string[] =>
  scope.pricingInputs.connections
    .filter((c) => !research.get(normalise(c.system))?.documented)
    .map(
      (c) =>
        `${scope.name}: ${c.system} has no documented way to connect in the research; remove the connection or use a documented system.`
    );

export const validateDraft =
  (research: ResearchIndex) =>
  (data: Synthesis): string[] =>
    data.options.flatMap((scope) => connectionProblems(scope, research));

// ------------------------------------------------------------- code-applied

/**
 * What code owns in a scope: the delivery date, the research sources for
 * each connection and the scores (from the scoring step).
 */
export const settleScope = (
  scope: Scope,
  item: Assessed,
  research: ResearchIndex,
  date: string
): Scope => ({
  ...scope,
  deliveryDate: date,
  pricingInputs: {
    ...scope.pricingInputs,
    connections: scope.pricingInputs.connections.map((connection) => {
      const found = research.get(normalise(connection.system));
      const urls = found?.sources.map((s) => s.url) ?? [];
      return urls.length > 0 ? { ...connection, sourceUrls: urls } : connection;
    }),
  },
  review: {
    ...scope.review,
    valueType: item.candidate.value_type,
    scores: {
      impact: item.score.impact,
      feasibility: item.score.feasibility,
      time: item.score.time,
    },
  },
});

// ---------------------------------------------------------------- the run

interface Slot {
  candidateId: string;
  scope: Scope;
  shrinks: number;
}

const loadInput = async (
  synthesis: SynthesisRecord,
  deps: RunDeps
): Promise<{
  input: SynthesisInput;
  userId: string;
  locale: "en" | "zh-Hant";
}> => {
  const interview = await deps.interviews.getInterview(synthesis.interviewId);
  if (!interview?.userId) {
    throw new SynthesisFailure("no_interview", true);
  }
  if (interview.status !== "complete") {
    throw new SynthesisFailure("interview_not_complete", true);
  }
  const business = interview.businessId
    ? await deps.interviews.getBusiness(interview.businessId)
    : null;
  const check: RecordCheck = checkRecord(interview.record);
  const feedback: Feedback[] = (await deps.store.listFeedback(interview.id))
    .filter(
      (f) =>
        f.afterRound < synthesis.round &&
        f.answer !== null &&
        f.followUp !== null
    )
    .map((f) => ({
      round: f.afterRound,
      whatIsWrong: f.whatIsWrong,
      followUp: f.followUp as string,
      answer: f.answer as string,
    }));
  const previousOptions = (await deps.store.listSyntheses(interview.id))
    .filter((s) => s.round < synthesis.round && s.result)
    .flatMap((s) => s.result?.options.map((o) => o.name) ?? []);
  return {
    userId: interview.userId,
    locale: interview.locale,
    input: {
      round: synthesis.round,
      locale: interview.locale,
      business: {
        name: business?.name ?? "",
        staffCount: business?.staffCount ?? "",
        role: business?.role ?? "",
      },
      record: interview.record as NonNullable<typeof interview.record>,
      check,
      websiteSummary: interview.websiteSummary,
      feedback,
      previousOptions,
    },
  };
};

interface FitContext {
  byId: Map<string, Assessed>;
  config: PricingConfig;
  overCap: Rejected[];
  ranked: Assessed[];
  replace: (next: Assessed) => Promise<Scope>;
  save: () => Promise<void>;
  shrink: (scope: Scope, originalPrice: number) => Promise<Scope>;
  slots: Slot[];
  synthesisId: string;
}

/** The next ranked candidate for slot `i`: not used, not over the cap, a different problem. */
const nextCandidate = (ctx: FitContext, i: number): Assessed | undefined => {
  const taken = new Set(ctx.slots.map((s) => s.candidateId));
  const out = new Set(ctx.overCap.map((r) => r.id));
  const problems = new Set(
    ctx.slots
      .filter((_, j) => j !== i)
      .map((s) =>
        normalise((ctx.byId.get(s.candidateId) as Assessed).candidate.problem)
      )
  );
  return ctx.ranked.find(
    (a) =>
      !(
        taken.has(a.candidate.id) ||
        out.has(a.candidate.id) ||
        problems.has(normalise(a.candidate.problem))
      )
  );
};

/**
 * Prices each slot. Over the cap: ask for a smaller first build (twice at
 * most), then drop the candidate and take the next one that solves a
 * different problem. Saves after every change so a retry resumes.
 */
const fitUnderCap = async (ctx: FitContext): Promise<void> => {
  for (let i = 0; i < ctx.slots.length; i++) {
    for (;;) {
      const slot = ctx.slots[i] as Slot;
      const price = priceScope(slot.scope, ctx.config);
      if (!price.outOfBounds) {
        break;
      }
      if (slot.shrinks < MAX_SHRINKS) {
        log.info("synthesis.shrink", {
          synthesis_id: ctx.synthesisId,
          slot: i + 1,
          shrink: slot.shrinks + 1,
        });
        const smaller = await ctx.shrink(slot.scope, price.originalPrice);
        ctx.slots[i] = { ...slot, scope: smaller, shrinks: slot.shrinks + 1 };
        await ctx.save();
        continue;
      }
      const item = ctx.byId.get(slot.candidateId) as Assessed;
      ctx.overCap.push({
        id: item.candidate.id,
        name: item.candidate.name,
        reason: GATE_LINES.over_cap,
      });
      const next = nextCandidate(ctx, i);
      if (!next) {
        await ctx.save();
        throw new SynthesisFailure("too_few_options", true);
      }
      log.info("synthesis.replace", {
        synthesis_id: ctx.synthesisId,
        slot: i + 1,
      });
      const scope = await ctx.replace(next);
      ctx.slots[i] = { candidateId: next.candidate.id, scope, shrinks: 0 };
      await ctx.save();
    }
  }
};

/** Runs (or resumes) one synthesis round to the end. */
export const runSynthesis = async (
  synthesisId: string,
  deps: RunDeps,
  signal?: AbortSignal
): Promise<{ status: string }> => {
  const { store, model } = deps;
  const config = deps.config ?? pricingConfig;
  const synthesis = await store.getSynthesis(synthesisId);
  if (!synthesis) {
    throw new SynthesisFailure("no_synthesis", true);
  }
  const loaded = await loadInput(synthesis, deps);
  const notice: Notice = {
    synthesisId,
    interviewId: synthesis.interviewId,
    userId: loaded.userId,
    locale: loaded.locale,
  };
  if (synthesis.status === "complete") {
    await notifyOnce(synthesis, notice, deps);
    return { status: "already_complete" };
  }
  if (synthesis.status === "failed") {
    return { status: "already_failed" };
  }
  await store.startRun(synthesisId);
  const steps = { ...synthesis.steps };
  const { input } = loaded;

  /** A step's stored output, or runs it and stores the output. */
  const step = async <T>(
    key: string,
    current: Step,
    run: () => Promise<T>
  ): Promise<T> => {
    if (key in steps) {
      return steps[key] as T;
    }
    await store.setStep(synthesisId, current);
    const value = await run();
    steps[key] = value;
    await store.saveStep(synthesisId, key, value);
    return value;
  };

  // 1. The record. The mandate and the number must be there.
  await step("record", "record", () => Promise.resolve(input.check));
  if (!recordUsable(input.check)) {
    throw new SynthesisFailure("record_incomplete", true);
  }

  // 2. How things run today.
  const map = await step<CurrentStateMap>("map", "map", () =>
    callStep(model, {
      purpose: "synthesis",
      name: "synthesis_map",
      schema: mapSchema,
      jsonSchema: strict.map,
      messages: mapMessages(input),
      subjectId: synthesisId,
      signal,
    })
  );

  // 3-4. Candidates, with value and shape.
  const { candidates } = await step<{ candidates: Candidate[] }>(
    "candidates",
    "candidates",
    () =>
      callStep(model, {
        purpose: "synthesis",
        name: "synthesis_candidates",
        schema: candidatesSchema,
        jsonSchema: strict.candidates,
        messages: candidatesMessages(input, map),
        subjectId: synthesisId,
        signal,
        validate: validateCandidates,
      })
  );

  // 5. Research each system a candidate touches, once.
  const systems = [
    ...new Map(
      candidates.flatMap((c) => c.systems).map((s) => [normalise(s), s.trim()])
    ).entries(),
  ];
  const research: SystemResearch[] = [];
  for (const [key, name] of systems) {
    research.push(
      await step<SystemResearch>(`research/${key}`, "research", async () => {
        const queries = researchQueries(name);
        const found = await deps.search.search({
          purpose: "system_connection_docs",
          objective: researchObjective(name),
          queries,
          subject: { type: "synthesis", id: synthesisId },
        });
        const read = await callStep(model, {
          purpose: "research",
          name: "synthesis_research",
          schema: researchSchema,
          jsonSchema: strict.research,
          messages: researchMessages(name, found.results),
          subjectId: synthesisId,
          signal,
          validate: validateResearch(found.results),
        });
        return { ...read, system: name, queries };
      })
    );
  }
  const researchIndex = indexResearch(research);

  // 6. Scores.
  const scores = await step<{ candidates: CandidateScore[] }>(
    "score",
    "score",
    () =>
      callStep(model, {
        purpose: "synthesis",
        name: "synthesis_score",
        schema: scoresSchema,
        jsonSchema: strict.scores,
        messages: scoreMessages(input, candidates, research),
        subjectId: synthesisId,
        signal,
        validate: validateScores(candidates),
      })
  );

  // 7-9. In code: the gate, the ranking, three different problems, the pick.
  const scoreById = new Map(scores.candidates.map((s) => [s.id, s]));
  const assessed: Assessed[] = candidates.map((candidate) => ({
    candidate,
    score: scoreById.get(candidate.id) as CandidateScore,
  }));
  const gate = applyGate(assessed, researchIndex);
  const ranked = rank(gate.passed);
  const byId = new Map(ranked.map((a) => [a.candidate.id, a]));
  const firstChoice = chooseDistinct(ranked, OPTION_COUNT);
  if (firstChoice.length < OPTION_COUNT) {
    log.warn("synthesis.too_few_candidates", {
      synthesis_id: synthesisId,
      candidates: candidates.length,
      passed: gate.passed.length,
      distinct: firstChoice.length,
    });
    throw new SynthesisFailure("too_few_options", true);
  }
  const firstPick = pickIndex(firstChoice);
  const date = deliveryDate((deps.today ?? (() => new Date()))());

  // 10. Scopes for the three, in one strict call.
  const draft = await step<Synthesis>("scopes", "scopes", () =>
    callStep(model, {
      purpose: "synthesis",
      name: "synthesis",
      schema: synthesisSchema,
      jsonSchema: synthesisResponseFormat.json_schema.schema,
      messages: scopesMessages(input, firstChoice, firstPick, research, date),
      subjectId: synthesisId,
      signal,
      validate: validateDraft(researchIndex),
    })
  );

  // Price each; shrink an over-cap scope, then replace the candidate.
  await store.setStep(synthesisId, "price");
  const slots: Slot[] = (steps.slots as Slot[] | undefined) ?? [
    ...firstChoice.map((item, i) => ({
      candidateId: item.candidate.id,
      scope: draft.options[i] as Scope,
      shrinks: 0,
    })),
  ];
  const overCap: Rejected[] = (steps.over_cap as Rejected[] | undefined) ?? [];
  const saveSlots = async () => {
    steps.slots = slots;
    steps.over_cap = overCap;
    await store.saveStep(synthesisId, "slots", slots);
    await store.saveStep(synthesisId, "over_cap", overCap);
  };

  const scopeCall = (messages: ChatMessage[], name: string) =>
    callStep(model, {
      purpose: "synthesis",
      name,
      schema: scopeSchema,
      jsonSchema: scopeResponseFormat.json_schema.schema,
      messages,
      subjectId: synthesisId,
      signal,
      validate: (scope) => connectionProblems(scope, researchIndex),
    });

  await fitUnderCap({
    synthesisId,
    slots,
    overCap,
    ranked,
    byId,
    config,
    save: saveSlots,
    shrink: (scope, originalPrice) =>
      scopeCall(shrinkMessages(input, scope, originalPrice, research), "scope"),
    replace: (next) =>
      scopeCall(scopeMessages(input, next, research, date), "scope"),
  });

  const finalItems = slots.map((s) => byId.get(s.candidateId) as Assessed);
  const scopes = slots.map((s, i) =>
    settleScope(s.scope, finalItems[i] as Assessed, researchIndex, date)
  );
  const pick = pickIndex(finalItems);
  const samePick =
    finalItems[pick]?.candidate.id === firstChoice[firstPick]?.candidate.id &&
    draft.pick.option === firstPick + 1;
  const pickReason = samePick
    ? draft.pick.reason
    : (
        await step<{ reason: string }>("pick", "price", () =>
          callStep(model, {
            purpose: "synthesis",
            name: "synthesis_pick",
            schema: pickReasonSchema,
            jsonSchema: strict.pickReason,
            messages: pickReasonMessages(input, scopes.map(customerView), pick),
            subjectId: synthesisId,
            signal,
          })
        )
      ).reason;

  // 11. The rejected candidates, one line each.
  const outIds = new Set(overCap.map((r) => r.id));
  const rejected: Rejected[] = [
    ...gate.rejected,
    ...overCap,
    ...notChosenLines(ranked, finalItems, outIds),
  ];
  const result = synthesisSchema.parse({
    options: scopes,
    pick: { option: pick + 1, reason: pickReason },
    rejectedCandidates: rejected.map(({ name, reason }) => ({ name, reason })),
  });

  await store.finish(synthesisId, {
    result,
    rejected,
    research,
    options: priceOptions(scopes, { index: pick, reason: pickReason }, config),
  });
  log.info("synthesis.complete", {
    synthesis_id: synthesisId,
    round: synthesis.round,
    candidates: candidates.length,
    rejected: rejected.length,
    systems: research.length,
  });
  const finished = await store.getSynthesis(synthesisId);
  if (finished) {
    await notifyOnce(finished, notice, deps);
  }
  return { status: "complete" };
};

const notifyOnce = async (
  synthesis: SynthesisRecord,
  notice: Notice,
  deps: RunDeps
) => {
  if (synthesis.notifiedAt) {
    return;
  }
  await deps.notify(notice);
  await deps.store.markNotified(synthesis.id);
};

/** Error code safe to store and log. */
export const failureCode = (error: unknown): string => {
  if (error instanceof SynthesisFailure) {
    return error.code;
  }
  if (error instanceof ModelError) {
    return `model_${error.summary}`;
  }
  const code = (error as { summary?: unknown; code?: unknown }).summary;
  if (typeof code === "string") {
    return `search_${code}`;
  }
  return "error";
};

export const logFailure = (
  synthesis: SynthesisRecord,
  error: unknown,
  final: boolean
) => {
  const fields = {
    synthesis_id: synthesis.id,
    interview_id: synthesis.interviewId,
    round: synthesis.round,
    ...errorFields(error),
    code: failureCode(error),
  };
  if (final) {
    // No real alerting yet: this error line is what tells Sean.
    log.error("synthesis.failed", { ...fields, alert: "sean" });
  } else {
    log.warn("synthesis.attempt_failed", fields);
  }
};
