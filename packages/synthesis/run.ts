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
  pickStrength,
  type RecordCheck,
  type Rejected,
  type ResearchIndex,
  rank,
  recordUsable,
} from "./gate";
import { deliveryDate, priceOption, priceOptions } from "./pricing";
import {
  candidatesMessages,
  critiqueMessages,
  type Feedback,
  feedbackMessages,
  mapMessages,
  pickReasonMessages,
  type RescopeBrief,
  rescopeNoteMessages,
  researchMessages,
  researchObjective,
  researchQueries,
  reviseScopeMessages,
  type SynthesisInput,
  scopeMessages,
  scopesMessages,
  scoreMessages,
  shrinkMessages,
} from "./prompt";
import {
  arrange,
  copyOption,
  FINAL_STEP,
  feedbackProblems,
  finalItemsOf,
  planCarry,
} from "./rescope";
import {
  type Candidate,
  type CandidateScore,
  type CurrentStateMap,
  candidatesSchema,
  type FeedbackClass,
  feedbackClassSchema,
  mapSchema,
  pickReasonSchema,
  type Research,
  rescopeNoteSchema,
  researchSchema,
  type ScopeCritique,
  type SystemResearch,
  scopeCritiqueSchema,
  scoresSchema,
  strict,
} from "./schema";
import type {
  NewOption,
  OptionRecord,
  RescopeRecord,
  RoundResult,
  Step,
  SynthesisRecord,
  SynthesisStore,
} from "./types";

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

const MAX_LABEL_CHARS = 60;
const SCRATCHPAD_LABEL = /\?|\b(?:wait,|let's|split\b|or two roles)/i;

/** Checks for bloated or scratchpad-leaked userRole / dataSource names. */
export const scopeQualityProblems = (scope: Scope): string[] => {
  const problems: string[] = [];
  for (const role of scope.pricingInputs.userRoles) {
    const name = role.name.trim();
    if (name.length > MAX_LABEL_CHARS || SCRATCHPAD_LABEL.test(name)) {
      problems.push(
        `${scope.name}: userRole name "${name.slice(0, 40)}" must be a crisp 2-5 word role label (max ${MAX_LABEL_CHARS} chars) with no notes, questions, or reasoning.`
      );
    }
  }
  for (const source of scope.pricingInputs.dataSources) {
    const name = source.name.trim();
    if (name.length > MAX_LABEL_CHARS || SCRATCHPAD_LABEL.test(name)) {
      problems.push(
        `${scope.name}: dataSource name "${name.slice(0, 40)}" must be a crisp 2-5 word label (max ${MAX_LABEL_CHARS} chars) with no notes, questions, or reasoning.`
      );
    }
  }
  return problems;
};

/** Every connection must be documented, and pricing labels must be clean. */
export const scopeProblems = (
  scope: Scope,
  research: ResearchIndex
): string[] => [
  ...connectionProblems(scope, research),
  ...scopeQualityProblems(scope),
];

export const validateDraft =
  (research: ResearchIndex) =>
  (data: Synthesis): string[] =>
    data.options.flatMap((scope) => scopeProblems(scope, research));

export const validateCritique =
  (count: number) =>
  (data: ScopeCritique): string[] => {
    const problems: string[] = [];
    const got = data.reviews.map((r) => r.index);
    const seen = new Set<number>();
    for (const review of data.reviews) {
      if (review.index < 0 || review.index >= count) {
        problems.push(`Unknown scope index: ${review.index}.`);
      }
      if (seen.has(review.index)) {
        problems.push(
          `Review each scope once; repeated index ${review.index}.`
        );
      }
      seen.add(review.index);
      if (!(review.pass || review.revision_brief?.trim())) {
        problems.push(
          `Scope ${review.index}: provide revision_brief when pass is false.`
        );
      }
    }
    for (let i = 0; i < count; i++) {
      if (!got.includes(i)) {
        problems.push(`Review every scope; missing index ${i}.`);
      }
    }
    return problems;
  };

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
  /** A rescoping round's slot nothing workable could fill. */
  dropped?: boolean;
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
  /** Problems already solved by options kept from the round before. */
  reserved: ReadonlySet<string>;
  save: () => Promise<void>;
  shrink: (scope: Scope, originalPrice: number) => Promise<Scope>;
  slots: Slot[];
  synthesisId: string;
  /** Round 1 fails without three options; a rescoping round drops the slot. */
  whenExhausted: "fail" | "drop";
}

/** The next ranked candidate for slot `i`: not used, not over the cap, a different problem. */
const nextCandidate = (ctx: FitContext, i: number): Assessed | undefined => {
  const taken = new Set(ctx.slots.map((s) => s.candidateId));
  const out = new Set(ctx.overCap.map((r) => r.id));
  const problems = new Set([
    ...ctx.reserved,
    ...ctx.slots
      .filter((s, j) => j !== i && !s.dropped)
      .map((s) =>
        normalise((ctx.byId.get(s.candidateId) as Assessed).candidate.problem)
      ),
  ]);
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
      if (slot.dropped) {
        break;
      }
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
        if (ctx.whenExhausted === "drop") {
          ctx.slots[i] = { ...slot, dropped: true };
          await ctx.save();
          break;
        }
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

/** What a finished round stores. */
interface Done {
  candidates: number;
  options: NewOption[];
  rejected: Rejected[];
  rescope: RescopeRecord | null;
  research: SystemResearch[];
  result: RoundResult;
}

interface Round {
  config: PricingConfig;
  date: string;
  deps: RunDeps;
  input: SynthesisInput;
  signal?: AbortSignal;
  /** A step's stored output, or runs it and stores the output. */
  step: <T>(key: string, current: Step, run: () => Promise<T>) => Promise<T>;
  steps: Record<string, unknown>;
  synthesisId: string;
}

const mapStep = (round: Round, current: Step, reuse?: CurrentStateMap) =>
  round.step<CurrentStateMap>("map", current, () =>
    reuse
      ? Promise.resolve(reuse)
      : callStep(round.deps.model, {
          purpose: "synthesis",
          name: "synthesis_map",
          schema: mapSchema,
          jsonSchema: strict.map,
          messages: mapMessages(round.input),
          subjectId: round.synthesisId,
          signal: round.signal,
        })
  );

const candidatesStep = async (
  round: Round,
  map: CurrentStateMap,
  brief?: RescopeBrief
): Promise<Candidate[]> =>
  (
    await round.step<{ candidates: Candidate[] }>(
      "candidates",
      "candidates",
      () =>
        callStep(round.deps.model, {
          purpose: "synthesis",
          name: "synthesis_candidates",
          schema: candidatesSchema,
          jsonSchema: strict.candidates,
          messages: candidatesMessages(round.input, map, brief),
          subjectId: round.synthesisId,
          signal: round.signal,
          validate: validateCandidates,
        })
    )
  ).candidates;

/**
 * Researches each system a candidate touches, once. A system an earlier
 * round of the same interview already researched is reused, with no new
 * search or model call.
 */
const researchStep = async (
  round: Round,
  candidates: Candidate[],
  reuse: ReadonlyMap<string, SystemResearch> = new Map()
): Promise<SystemResearch[]> => {
  const systems = [
    ...new Map(
      candidates.flatMap((c) => c.systems).map((s) => [normalise(s), s.trim()])
    ).entries(),
  ];
  const research: SystemResearch[] = [];
  for (const [key, name] of systems) {
    research.push(
      await round.step<SystemResearch>(
        `research/${key}`,
        "research",
        async () => {
          const earlier = reuse.get(key);
          if (earlier) {
            return earlier;
          }
          const queries = researchQueries(name);
          const found = await round.deps.search.search({
            purpose: "system_connection_docs",
            objective: researchObjective(name),
            queries,
            subject: { type: "synthesis", id: round.synthesisId },
          });
          const read = await callStep(round.deps.model, {
            purpose: "research",
            name: "synthesis_research",
            schema: researchSchema,
            jsonSchema: strict.research,
            messages: researchMessages(name, found.results),
            subjectId: round.synthesisId,
            signal: round.signal,
            validate: validateResearch(found.results),
          });
          return { ...read, system: name, queries };
        }
      )
    );
  }
  return research;
};

/** Scores, then in code the gate (with its sanity check) and the ranking. */
const scoreAndGate = async (
  round: Round,
  candidates: Candidate[],
  research: SystemResearch[]
) => {
  const scores = await round.step<{ candidates: CandidateScore[] }>(
    "score",
    "score",
    () =>
      callStep(round.deps.model, {
        purpose: "synthesis",
        name: "synthesis_score",
        schema: scoresSchema,
        jsonSchema: strict.scores,
        messages: scoreMessages(round.input, candidates, research),
        subjectId: round.synthesisId,
        signal: round.signal,
        validate: validateScores(candidates),
      })
  );
  const scoreById = new Map(scores.candidates.map((s) => [s.id, s]));
  const assessed: Assessed[] = candidates.map((candidate) => ({
    candidate,
    score: scoreById.get(candidate.id) as CandidateScore,
  }));
  const researchIndex = indexResearch(research);
  const gate = applyGate(assessed, researchIndex);
  if (gate.flagged.length > 0) {
    // For the reviewer: a low feasibility score the rubric doesn't explain.
    log.warn("synthesis.feasibility_flagged", {
      synthesis_id: round.synthesisId,
      flagged: gate.flagged.length,
    });
  }
  const ranked = rank(gate.passed);
  return {
    gate,
    ranked,
    researchIndex,
    byId: new Map(ranked.map((a) => [a.candidate.id, a])),
  };
};

const scopeCall =
  (round: Round, researchIndex: ResearchIndex) =>
  (messages: ChatMessage[], name: string) =>
    callStep(round.deps.model, {
      purpose: "synthesis",
      name,
      schema: scopeSchema,
      jsonSchema: scopeResponseFormat.json_schema.schema,
      messages,
      subjectId: round.synthesisId,
      signal: round.signal,
      validate: (scope) => scopeProblems(scope, researchIndex),
    });

/**
 * Adversarial buyer-skeptic pass over drafted scopes before pricing. Any
 * scope flagged as too thin/vibe-codeable, downgraded, misaligned, or sloppy
 * gets one targeted rewrite against already-verified research.
 */
const critiqueAndReviseScopes = async (
  round: Round,
  items: Assessed[],
  scopes: Scope[],
  research: SystemResearch[],
  researchIndex: ResearchIndex
): Promise<Scope[]> => {
  if (scopes.length === 0) {
    return scopes;
  }
  const critique = await round.step<ScopeCritique>("critique", "scopes", () =>
    callStep(round.deps.model, {
      purpose: "synthesis",
      name: "synthesis_critique",
      schema: scopeCritiqueSchema,
      jsonSchema: strict.scopeCritique,
      messages: critiqueMessages(
        round.input,
        scopes.map((scope, index) => {
          const priced = priceScope(scope, round.config);
          return {
            index,
            candidate: (items[index] as Assessed).candidate,
            scope,
            originalPrice: priced.originalPrice,
            launchPrice: priced.launchPrice,
          };
        }),
        research
      ),
      subjectId: round.synthesisId,
      signal: round.signal,
      validate: validateCritique(scopes.length),
    })
  );
  const byIndex = new Map(critique.reviews.map((r) => [r.index, r]));
  const call = scopeCall(round, researchIndex);
  const revised: Scope[] = [];
  for (let i = 0; i < scopes.length; i++) {
    const scope = scopes[i] as Scope;
    const item = items[i] as Assessed;
    const review = byIndex.get(i);
    const brief = review?.pass === false ? review.revision_brief?.trim() : "";
    if (!brief) {
      revised.push(scope);
      continue;
    }
    log.info("synthesis.revise_scope", {
      synthesis_id: round.synthesisId,
      slot: i + 1,
    });
    revised.push(
      await round.step<Scope>(`revise/${item.candidate.id}`, "scopes", () =>
        call(
          reviseScopeMessages(
            round.input,
            item,
            scope,
            brief,
            research,
            round.date
          ),
          "scope"
        )
      )
    );
  }
  return revised;
};

/** Prices the slots, shrinking or replacing over-cap ones; saved as it goes. */
const priceSlots = async (
  round: Round,
  initial: () => Slot[],
  fit: Omit<
    FitContext,
    "slots" | "overCap" | "save" | "shrink" | "replace" | "synthesisId"
  > & { research: SystemResearch[]; researchIndex: ResearchIndex }
): Promise<{ slots: Slot[]; overCap: Rejected[] }> => {
  const { steps, synthesisId, input, date } = round;
  await round.deps.store.setStep(synthesisId, "price");
  const slots: Slot[] = (steps.slots as Slot[] | undefined) ?? initial();
  const overCap: Rejected[] = (steps.over_cap as Rejected[] | undefined) ?? [];
  const save = async () => {
    steps.slots = slots;
    steps.over_cap = overCap;
    await round.deps.store.saveStep(synthesisId, "slots", slots);
    await round.deps.store.saveStep(synthesisId, "over_cap", overCap);
  };
  const call = scopeCall(round, fit.researchIndex);
  await fitUnderCap({
    ...fit,
    synthesisId,
    slots,
    overCap,
    save,
    shrink: (scope, originalPrice) =>
      call(shrinkMessages(input, scope, originalPrice, fit.research), "scope"),
    replace: (next) =>
      call(scopeMessages(input, next, fit.research, date), "scope"),
  });
  return { slots, overCap };
};

const pickReasonStep = async (
  round: Round,
  scopes: Scope[],
  pick: number
): Promise<string> =>
  (
    await round.step<{ reason: string }>("pick", "price", () =>
      callStep(round.deps.model, {
        purpose: "synthesis",
        name: "synthesis_pick",
        schema: pickReasonSchema,
        jsonSchema: strict.pickReason,
        messages: pickReasonMessages(
          round.input,
          scopes.map(customerView),
          pick
        ),
        subjectId: round.synthesisId,
        signal: round.signal,
      })
    )
  ).reason;

/** Round 1 (and any round with no finished round before it): three options. */
const firstRound = async (round: Round): Promise<Done> => {
  const { input, synthesisId, date, config } = round;
  const map = await mapStep(round, "map");
  const candidates = await candidatesStep(round, map);
  const research = await researchStep(round, candidates);
  const { gate, ranked, byId, researchIndex } = await scoreAndGate(
    round,
    candidates,
    research
  );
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

  // Scopes for the three, in one strict call.
  const draft = await round.step<Synthesis>("scopes", "scopes", () =>
    callStep(round.deps.model, {
      purpose: "synthesis",
      name: "synthesis",
      schema: synthesisSchema,
      jsonSchema: synthesisResponseFormat.json_schema.schema,
      messages: scopesMessages(input, firstChoice, firstPick, research, date),
      subjectId: synthesisId,
      signal: round.signal,
      validate: validateDraft(researchIndex),
    })
  );

  // Buyer-skeptic critique: strengthen any thin or downgraded scope once.
  const reviewed = await critiqueAndReviseScopes(
    round,
    firstChoice,
    draft.options,
    research,
    researchIndex
  );

  // Price each; shrink an over-cap scope, then replace the candidate.
  const { slots, overCap } = await priceSlots(
    round,
    () =>
      firstChoice.map((item, i) => ({
        candidateId: item.candidate.id,
        scope: reviewed[i] as Scope,
        shrinks: 0,
      })),
    {
      ranked,
      byId,
      config,
      reserved: new Set(),
      whenExhausted: "fail",
      research,
      researchIndex,
    }
  );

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
    : await pickReasonStep(round, scopes, pick);
  await round.step(FINAL_STEP, "price", () => Promise.resolve(finalItems));

  // The rejected candidates, one line each.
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
  return {
    candidates: candidates.length,
    result,
    rejected,
    research,
    rescope: null,
    options: priceOptions(scopes, { index: pick, reason: pickReason }, config),
  };
};

interface Previous {
  /** Every earlier round, for research to reuse. */
  earlier: SynthesisRecord[];
  options: OptionRecord[];
  synthesis: SynthesisRecord;
}

/** The finished round this one rescopes, or null for round 1. */
const previousRound = async (
  synthesis: SynthesisRecord,
  store: SynthesisStore
): Promise<Previous | null> => {
  if (synthesis.round <= 1) {
    return null;
  }
  const earlier = (await store.listSyntheses(synthesis.interviewId)).filter(
    (s) => s.round < synthesis.round
  );
  const previous = earlier.find(
    (s) => s.round === synthesis.round - 1 && s.status === "complete"
  );
  if (!previous) {
    return null;
  }
  return {
    synthesis: previous,
    earlier,
    options: await store.listOptions(previous.id),
  };
};

/** Research saved by earlier rounds, by normalised system name. */
const earlierResearch = (
  earlier: SynthesisRecord[]
): Map<string, SystemResearch> => {
  const found = new Map<string, SystemResearch>();
  for (const s of earlier) {
    const saved = [
      ...s.researchSources,
      ...Object.entries(s.steps)
        .filter(([key]) => key.startsWith("research/"))
        .map(([, value]) => value as SystemResearch),
    ];
    for (const r of saved) {
      found.set(normalise(r.system), r);
    }
  }
  return found;
};

/**
 * Roald's pick among a round's options. When the pick of the round before
 * is still there and as strong as any, it stays the pick.
 */
export const stablePick = (
  items: (Assessed | null)[],
  keep: number
): number | null => {
  if (items.length === 0) {
    return null;
  }
  if (!items.every(Boolean)) {
    return keep >= 0 ? keep : Math.max(0, items.findIndex(Boolean));
  }
  const known = items as Assessed[];
  const best = pickIndex(known);
  if (
    keep >= 0 &&
    pickStrength(known[keep] as Assessed) ===
      pickStrength(known[best] as Assessed)
  ) {
    return keep;
  }
  return best;
};

/**
 * A rescoping round: the user's feedback says which options of the round
 * before they object to. The rest carry over unchanged, stored price
 * included; only the objected ones are replaced, by new candidates that
 * address the feedback. What nothing workable can replace is left out,
 * with a note to the user saying why.
 */
const rescopeRound = async (
  round: Round,
  previous: Previous
): Promise<Done> => {
  const { input, synthesisId, date, config } = round;
  const before = previous.options;

  // 1. Which options the user objects to, and what they want instead.
  const feedback = await round.step<FeedbackClass>("feedback", "feedback", () =>
    callStep(round.deps.model, {
      purpose: "synthesis",
      name: "synthesis_feedback",
      schema: feedbackClassSchema,
      jsonSchema: strict.feedback,
      messages: feedbackMessages(
        input,
        before.map((o) => ({
          option: o.position,
          name: o.scope.name,
          whatItDoes: o.scope.whatItDoes,
        }))
      ),
      subjectId: synthesisId,
      signal: round.signal,
      validate: feedbackProblems(before.length),
    })
  );
  const plan = planCarry(before, feedback);
  if (plan.objectedAll) {
    log.warn("synthesis.rescope_objected_all", { synthesis_id: synthesisId });
  }
  const previousItems = finalItemsOf(previous.synthesis);
  const itemAt = (position: number) => previousItems?.[position - 1] ?? null;
  const reserved = new Set(
    plan.kept.flatMap((o) => {
      const item = itemAt(o.position);
      return item ? [normalise(item.candidate.problem)] : [];
    })
  );

  // 2-6. The same steps as round 1 for the replacements, reusing the map
  // and any research earlier rounds already paid for.
  const map = await mapStep(
    round,
    "feedback",
    previous.synthesis.steps.map as CurrentStateMap | undefined
  );
  const candidates = await candidatesStep(round, map, {
    kept: plan.kept.map((o) => ({
      name: o.scope.name,
      problem: itemAt(o.position)?.candidate.problem ?? null,
    })),
    objected: plan.objected.map((o) => ({
      name: o.option.scope.name,
      why: o.why,
    })),
    wants: feedback.wants,
    needed: plan.needed,
  });
  const research = await researchStep(
    round,
    candidates,
    earlierResearch(previous.earlier)
  );
  const { gate, ranked, byId, researchIndex } = await scoreAndGate(
    round,
    candidates,
    research
  );
  const chosen = chooseDistinct(ranked, plan.needed, new Set(), reserved);

  // 7. A scope for each replacement.
  const call = scopeCall(round, researchIndex);
  const drafted: Scope[] = [];
  for (const item of chosen) {
    drafted.push(
      await round.step(`scope/${item.candidate.id}`, "scopes", () =>
        call(scopeMessages(input, item, research, date), "scope")
      )
    );
  }

  const reviewed = await critiqueAndReviseScopes(
    round,
    chosen,
    drafted,
    research,
    researchIndex
  );

  // 8. Price; over the cap, shrink, replace, or leave the slot empty.
  const { slots, overCap } = await priceSlots(
    round,
    () =>
      chosen.map((item, i) => ({
        candidateId: item.candidate.id,
        scope: reviewed[i] as Scope,
        shrinks: 0,
      })),
    {
      ranked,
      byId,
      config,
      reserved,
      whenExhausted: "drop",
      research,
      researchIndex,
    }
  );
  const live = slots.filter((s) => !s.dropped);
  const added = live.map((s) => {
    const item = byId.get(s.candidateId) as Assessed;
    return { item, scope: settleScope(s.scope, item, researchIndex, date) };
  });
  const unfilled = plan.needed - added.length;

  // 9. The options in order, and the pick.
  const placed = arrange(before.length, plan.kept, added);
  const items = placed.map((p) =>
    p.kind === "kept" ? itemAt(p.fromPosition) : p.value.item
  );
  const scopes = placed.map((p) => p.value.scope);
  const oldPick = placed.findIndex((p) => p.kind === "kept" && p.value.isPick);
  const pick = stablePick(items, oldPick);
  let pickReason: string | null = null;
  if (pick !== null) {
    const picked = placed[pick];
    pickReason =
      pick === oldPick && picked?.kind === "kept" && picked.value.pickReason
        ? picked.value.pickReason
        : await pickReasonStep(round, scopes, pick);
  }
  if (items.every(Boolean)) {
    await round.step(FINAL_STEP, "price", () => Promise.resolve(items));
  }

  // 10. The rejected candidates, and why some of the request couldn't be met.
  const outIds = new Set(overCap.map((r) => r.id));
  const rejected: Rejected[] = [
    ...gate.rejected,
    ...overCap,
    ...notChosenLines(
      ranked,
      added.map((a) => a.item),
      outIds,
      new Map(
        plan.kept.flatMap((o) => {
          const item = itemAt(o.position);
          return item
            ? [[normalise(item.candidate.problem), o.scope.name] as const]
            : [];
        })
      )
    ),
  ];
  const note =
    unfilled > 0
      ? (
          await round.step<{ note: string }>("note", "price", () =>
            callStep(round.deps.model, {
              purpose: "synthesis",
              name: "synthesis_rescope_note",
              schema: rescopeNoteSchema,
              jsonSchema: strict.rescopeNote,
              messages: rescopeNoteMessages(
                input,
                {
                  objected: plan.objected.map((o) => o.option.scope.name),
                  wants: feedback.wants,
                  unfilled,
                },
                rejected.map(({ name, reason }) => ({ name, reason }))
              ),
              subjectId: synthesisId,
              signal: round.signal,
            })
          )
        ).note
      : null;

  const options: NewOption[] = placed.map((p, i) =>
    p.kind === "kept"
      ? copyOption(p.value, i + 1, {
          isPick: i === pick,
          reason: pickReason,
        })
      : priceOption(
          p.value.scope,
          i + 1,
          i === pick ? (pickReason as string) : null,
          config
        )
  );
  log.info("synthesis.rescoped", {
    synthesis_id: synthesisId,
    from_round: previous.synthesis.round,
    objected: plan.objected.length,
    kept: plan.kept.length,
    replaced: added.length,
    unfilled,
  });
  return {
    candidates: candidates.length,
    research,
    rejected,
    options,
    result: {
      options: scopes,
      pick:
        pick === null
          ? null
          : { option: pick + 1, reason: pickReason as string },
      rejectedCandidates: rejected.map(({ name, reason }) => ({
        name,
        reason,
      })),
    },
    rescope: {
      fromRound: previous.synthesis.round,
      objected: plan.objected.map((o) => ({
        position: o.option.position,
        name: o.option.scope.name,
        why: o.why,
      })),
      wants: feedback.wants,
      kept: placed.flatMap((p, i) =>
        p.kind === "kept"
          ? [
              {
                fromPosition: p.fromPosition,
                position: i + 1,
                name: p.value.scope.name,
              },
            ]
          : []
      ),
      replaced: added.length,
      unfilled,
      note,
    },
  };
};

/** Runs (or resumes) one synthesis round to the end. */
export const runSynthesis = async (
  synthesisId: string,
  deps: RunDeps,
  signal?: AbortSignal
): Promise<{ status: string }> => {
  const { store } = deps;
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
  const round: Round = {
    deps,
    config: deps.config ?? pricingConfig,
    input: loaded.input,
    synthesisId,
    signal,
    steps,
    date: deliveryDate((deps.today ?? (() => new Date()))()),
    step: async <T>(key: string, current: Step, run: () => Promise<T>) => {
      if (key in steps) {
        return steps[key] as T;
      }
      await store.setStep(synthesisId, current);
      const value = await run();
      steps[key] = value;
      await store.saveStep(synthesisId, key, value);
      return value;
    },
  };

  // 1. The record. The mandate and the number must be there.
  await round.step("record", "record", () =>
    Promise.resolve(loaded.input.check)
  );
  if (!recordUsable(loaded.input.check)) {
    throw new SynthesisFailure("record_incomplete", true);
  }

  const previous = await previousRound(synthesis, store);
  const done = previous
    ? await rescopeRound(round, previous)
    : await firstRound(round);

  await store.finish(synthesisId, {
    result: done.result,
    rejected: done.rejected,
    research: done.research,
    rescope: done.rescope,
    options: done.options,
  });
  log.info("synthesis.complete", {
    synthesis_id: synthesisId,
    round: synthesis.round,
    candidates: done.candidates,
    rejected: done.rejected.length,
    systems: done.research.length,
    options: done.options.length,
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
