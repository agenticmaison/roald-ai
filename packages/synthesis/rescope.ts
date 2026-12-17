import { OPTION_COUNT } from "@repo/scope";
import {
  type Assessed,
  applyGate,
  chooseDistinct,
  indexResearch,
  rank,
} from "./gate";
import type {
  Candidate,
  CandidateScore,
  FeedbackClass,
  SystemResearch,
} from "./schema";
import type { NewOption, OptionRecord, SynthesisRecord } from "./types";

// A rescoping round ("Not right? Tell Roald") in code: which options of the
// round before carry over, where the new ones go, and the copies that keep
// their stored prices. Pure functions, for the run and its tests.

/** Each option's candidate and scores, by position, saved by every round. */
export const FINAL_STEP = "final";

interface SavedSlot {
  candidateId: string;
}

/**
 * The candidate and scores behind each of a finished round's options, in
 * position order. Rounds save them as the `final` step; older rounds are
 * rebuilt from their saved slots, or, when pricing changed nothing (no
 * slots saved), from the same gate, ranking and choice of three the round
 * made. Null when they can't be.
 */
export const finalItemsOf = (synthesis: SynthesisRecord): Assessed[] | null => {
  const saved = synthesis.steps[FINAL_STEP] as Assessed[] | undefined;
  if (Array.isArray(saved)) {
    return saved;
  }
  const slots = synthesis.steps.slots as SavedSlot[] | undefined;
  const candidates = (
    synthesis.steps.candidates as { candidates: Candidate[] } | undefined
  )?.candidates;
  const scores = (
    synthesis.steps.score as { candidates: CandidateScore[] } | undefined
  )?.candidates;
  if (!(candidates && scores)) {
    return null;
  }
  if (!slots) {
    const research = Object.entries(synthesis.steps)
      .filter(([key]) => key.startsWith("research/"))
      .map(([, value]) => value as SystemResearch);
    const byId = new Map(scores.map((s) => [s.id, s]));
    const assessed = candidates.flatMap((candidate) => {
      const score = byId.get(candidate.id);
      return score ? [{ candidate, score }] : [];
    });
    const { passed } = applyGate(assessed, indexResearch(research));
    const chosen = chooseDistinct(rank(passed), OPTION_COUNT);
    return chosen.length === OPTION_COUNT ? chosen : null;
  }
  const items = slots.map((slot) => {
    const candidate = candidates.find((c) => c.id === slot.candidateId);
    const score = scores.find((c) => c.id === slot.candidateId);
    return candidate && score ? { candidate, score } : null;
  });
  return items.every(Boolean) ? (items as Assessed[]) : null;
};

/** Problems with the feedback step's reply, in plain words. */
export const feedbackProblems =
  (optionCount: number) =>
  (data: FeedbackClass): string[] => {
    const problems: string[] = [];
    const numbers = data.objections.map((o) => o.option);
    const unknown = numbers.filter((n) => n > optionCount);
    if (unknown.length > 0) {
      problems.push(
        `There ${optionCount === 1 ? "is 1 option" : `are ${optionCount} options`}; no option ${unknown.join(", ")}.`
      );
    }
    const repeated = numbers.filter((n, i) => numbers.indexOf(n) !== i);
    if (repeated.length > 0) {
      problems.push(`List each option once; repeated: ${repeated.join(", ")}.`);
    }
    return problems;
  };

export interface CarryPlan {
  /** The options that carry over unchanged, in position order. */
  kept: OptionRecord[];
  /** New options needed to get back to three. */
  needed: number;
  /** The objected options of the round before, by position. */
  objected: { option: OptionRecord; why: string }[];
}

/**
 * Splits the round before's options into kept and objected. When the
 * feedback names none while there are three, all of them count as objected:
 * the user asked for something different, so something must change.
 */
export const planCarry = (
  previous: OptionRecord[],
  feedback: FeedbackClass
): CarryPlan & { objectedAll: boolean } => {
  const why = new Map<number, string>(
    feedback.objections.map((o) => [o.option, o.why])
  );
  const objectedAll = why.size === 0 && previous.length >= OPTION_COUNT;
  const objected = previous
    .filter((o) => objectedAll || why.has(o.position))
    .map((option) => ({
      option,
      why: why.get(option.position) ?? feedback.wants,
    }));
  const objectedIds = new Set(objected.map((o) => o.option.id));
  const kept = previous.filter((o) => !objectedIds.has(o.id));
  return {
    objected,
    kept,
    needed: Math.max(0, OPTION_COUNT - kept.length),
    objectedAll,
  };
};

export type Placed<K, N> =
  | { kind: "kept"; value: K; fromPosition: number }
  | { kind: "new"; value: N };

/**
 * The new round's options in order. Kept options stay where they were; new
 * ones take the objected options' places first, then go at the end. Places
 * nothing filled close up, so positions run 1, 2, 3.
 */
export const arrange = <K extends { position: number }, N>(
  previousCount: number,
  kept: K[],
  added: N[]
): Placed<K, N>[] => {
  const byPosition = new Map(kept.map((k) => [k.position, k]));
  const queue = [...added];
  const placed: Placed<K, N>[] = [];
  const places = Math.max(previousCount, OPTION_COUNT);
  for (let position = 1; position <= places; position++) {
    const keep = byPosition.get(position);
    if (keep) {
      placed.push({ kind: "kept", value: keep, fromPosition: position });
      continue;
    }
    const next = queue.shift();
    if (next !== undefined) {
      placed.push({ kind: "new", value: next });
    }
  }
  return placed.slice(0, OPTION_COUNT);
};

/**
 * An option carried into a new round: the stored row as it was, prices and
 * pricing config version included. Only its place and the pick can change.
 */
export const copyOption = (
  option: OptionRecord,
  position: number,
  pick: { isPick: boolean; reason: string | null }
): NewOption => ({
  position,
  isPick: pick.isPick,
  pickReason: pick.isPick ? pick.reason : null,
  scope: option.scope,
  price: option.price,
  originalPrice: option.originalPrice,
  launchPrice: option.launchPrice,
  monthlyFeeIntroductory: option.monthlyFeeIntroductory,
  monthlyFeeStandard: option.monthlyFeeStandard,
  pricingConfigVersion: option.pricingConfigVersion,
  carriedFrom: option.carriedFrom ?? option.id,
});
