import type { Price, Scope } from "@repo/scope";
import type { Rejected } from "./gate";
import type { SystemResearch } from "./schema";
import type { Step } from "./steps";

export { STEPS, type Step } from "./steps";

export type SynthesisStatus = "queued" | "running" | "complete" | "failed";

/**
 * A finished round. Round 1 always has three options. A rescoping round
 * ("Not right? Tell Roald") may have fewer when Roald found no workable
 * replacement for an option the user objected to; with none, no pick.
 */
export interface RoundResult {
  options: Scope[];
  pick: { option: number; reason: string } | null;
  rejectedCandidates: { name: string; reason: string }[];
}

/** What a rescoping round did with the round before it. */
export interface RescopeRecord {
  /** The round it rescoped. */
  fromRound: number;
  /** Options of that round carried over unchanged: where from, where now. */
  kept: { fromPosition: number; name: string; position: number }[];
  /**
   * Why Roald found nothing workable for part of the request, in plain
   * words in the interview's language. Null when every objection was
   * replaced.
   */
  note: string | null;
  /** The options the user objected to, with why (English, for the reviewer). */
  objected: { name: string; position: number; why: string }[];
  /** New options proposed in their place. */
  replaced: number;
  /** Objected options Roald found no workable replacement for. */
  unfilled: number;
  /** What the user wants instead (English, for the reviewer). */
  wants: string;
}

export interface SynthesisRecord {
  attempts: number;
  completedAt: Date | null;
  createdAt: Date;
  currentStep: Step;
  /** An error code, never text from the interview. */
  error: string | null;
  id: string;
  interviewId: string;
  notifiedAt: Date | null;
  rejectedCandidates: Rejected[];
  /** Set by a finished rescoping round (round 2 on). */
  rescope: RescopeRecord | null;
  researchSources: SystemResearch[];
  result: RoundResult | null;
  round: number;
  status: SynthesisStatus;
  /** Each finished step's output, so a retry resumes. */
  steps: Record<string, unknown>;
}

export interface OptionRecord {
  /**
   * The option this one was copied from unchanged, price included, by a
   * rescoping round: always the first round's row it came from.
   */
  carriedFrom: string | null;
  createdAt: Date;
  id: string;
  isPick: boolean;
  launchPrice: number;
  monthlyFeeIntroductory: number;
  monthlyFeeStandard: number;
  originalPrice: number;
  pickReason: string | null;
  position: number;
  price: Price;
  pricingConfigVersion: string;
  scope: Scope;
  synthesisId: string;
}

export type NewOption = Omit<OptionRecord, "id" | "createdAt" | "synthesisId">;

export interface ChoiceRecord {
  chosenAt: Date;
  depositPayerPhone: string | null;
  depositReferenceNote: string | null;
  depositReportedAt: Date | null;
  id: string;
  interviewId: string;
  optionId: string;
  paidAt: Date | null;
  /** The chosen option's original row (its carriedFrom, or itself). */
  rootOptionId: string;
  status: "chosen" | "invoiced";
}

export interface FeedbackRecord {
  afterRound: number;
  answer: string | null;
  answeredAt: Date | null;
  followUp: string | null;
  id: string;
  interviewId: string;
  whatIsWrong: string;
}

export type ChooseResult = "ok" | "locked" | "not_found";
export type ReportDepositResult = "ok" | "not_found" | "already_paid";

/** Everything synthesis needs from the database. */
export interface SynthesisStore {
  /**
   * Saves the answer to the follow-up and adds the next synthesis round,
   * with its job, in one transaction. Null if already answered.
   */
  answerFeedback(
    feedbackId: string,
    answer: string
  ): Promise<SynthesisRecord | null>;
  /** Records the user's choice; refused once Sean has sent the invoice. */
  choose(
    interviewId: string,
    userId: string,
    optionId: string
  ): Promise<ChooseResult>;
  /** Round 1 for an interview, created if it isn't there yet. */
  ensureFirstRound(interviewId: string): Promise<SynthesisRecord>;
  /** Marks it failed for good, with an error code. */
  fail(synthesisId: string, code: string): Promise<void>;
  /** Stores the result and the options, in one transaction. */
  finish(
    synthesisId: string,
    done: {
      options: NewOption[];
      rejected: Rejected[];
      rescope?: RescopeRecord | null;
      research: SystemResearch[];
      result: RoundResult;
    }
  ): Promise<boolean>;
  getChoice(interviewId: string): Promise<ChoiceRecord | null>;
  getOption(optionId: string): Promise<OptionRecord | null>;
  getSynthesis(synthesisId: string): Promise<SynthesisRecord | null>;
  /** Adds what the user says is wrong with a round. Null if already there. */
  insertFeedback(
    interviewId: string,
    afterRound: number,
    whatIsWrong: string
  ): Promise<FeedbackRecord | null>;
  latestSynthesis(interviewId: string): Promise<SynthesisRecord | null>;
  listFeedback(interviewId: string): Promise<FeedbackRecord[]>;
  listOptions(synthesisId: string): Promise<OptionRecord[]>;
  listSyntheses(interviewId: string): Promise<SynthesisRecord[]>;
  /** A failed attempt that will be retried. */
  recordError(synthesisId: string, code: string): Promise<void>;
  /** Records the user's self-reported deposit transfer details. */
  reportDeposit(
    interviewId: string,
    input: { payerPhone: string; referenceNote: string | null }
  ): Promise<ReportDepositResult>;
  /**
   * Puts a failed round back in the queue, with a new job, and records who
   * asked, in one transaction. It resumes from its saved steps. Null if the
   * round isn't failed (or doesn't exist).
   */
  requeue(
    synthesisId: string,
    operatorEmail: string
  ): Promise<SynthesisRecord | null>;
  /** Saves one step's output and moves the current step on. */
  saveStep(
    synthesisId: string,
    key: string,
    value: unknown,
    currentStep?: Step
  ): Promise<void>;
  /**
   * Shows a finished round to the customer: runs `email`, then marks it sent,
   * holding the row so two presses send one email. A failed email leaves it
   * unsent. False if the round isn't finished or was already sent.
   */
  send(
    synthesisId: string,
    email: (synthesis: SynthesisRecord) => Promise<void>
  ): Promise<boolean>;
  setFollowUp(
    feedbackId: string,
    followUp: string,
    usageId: string | null
  ): Promise<void>;
  setStep(synthesisId: string, step: Step): Promise<void>;
  startRun(synthesisId: string): Promise<void>;
  /** The account's email address, for the options-ready email. */
  userEmail(userId: string): Promise<string | null>;
}
