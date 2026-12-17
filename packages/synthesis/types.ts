import type { Price, Scope, Synthesis } from "@repo/scope";
import type { Rejected } from "./gate";
import type { SystemResearch } from "./schema";
import type { Step } from "./steps";

export { STEPS, type Step } from "./steps";

export type SynthesisStatus = "queued" | "running" | "complete" | "failed";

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
  researchSources: SystemResearch[];
  result: Synthesis | null;
  round: number;
  status: SynthesisStatus;
  /** Each finished step's output, so a retry resumes. */
  steps: Record<string, unknown>;
}

export interface OptionRecord {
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
  interviewId: string;
  optionId: string;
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
  /** Stores the result and the three options, in one transaction. */
  finish(
    synthesisId: string,
    done: {
      options: NewOption[];
      rejected: Rejected[];
      research: SystemResearch[];
      result: Synthesis;
    }
  ): Promise<boolean>;
  getChoice(interviewId: string): Promise<ChoiceRecord | null>;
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
  markNotified(synthesisId: string): Promise<void>;
  /** A failed attempt that will be retried. */
  recordError(synthesisId: string, code: string): Promise<void>;
  /** Saves one step's output and moves the current step on. */
  saveStep(
    synthesisId: string,
    key: string,
    value: unknown,
    currentStep?: Step
  ): Promise<void>;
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
