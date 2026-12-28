import {
  type CustomerScope,
  customerView,
  launchOfferApplies,
  pricingConfig,
} from "@repo/scope";
import type {
  ChoiceRecord,
  FeedbackRecord,
  OptionRecord,
  Step,
  SynthesisRecord,
  SynthesisStatus,
} from "./types";

// What the browser gets. Built only from stored rows: prices as stored when
// the options were created, scopes through customerView() so scores, value
// types and rejected candidates never leave the server.

/** "Not right? Tell Roald" rounds that cost nothing. */
export const FREE_ROUNDS = 2;

export interface OptionView {
  /** Carried over unchanged from the round before. */
  carried: boolean;
  id: string;
  /** Initial monthly-fee months baked into the stored build price (0 for legacy offers). */
  includedMonths: number;
  isPick: boolean;
  launchPrice: number;
  monthlyFeeIntroductory: number;
  monthlyFeeStandard: number;
  name: string;
  originalPrice: number;
  pickReason: string | null;
  position: number;
  scope: CustomerScope;
}

const includedMonthsOf = (option: OptionRecord): number => {
  const item = option.price.breakdown.find((b) => b.kind === "includedMonths");
  if (!item || option.monthlyFeeStandard <= 0) {
    return 0;
  }
  return Math.round(item.amount / option.monthlyFeeStandard);
};

export const toOptionView = (option: OptionRecord): OptionView => ({
  id: option.id,
  carried: option.carriedFrom !== null,
  position: option.position,
  isPick: option.isPick,
  pickReason: option.pickReason,
  name: option.scope.name,
  originalPrice: option.originalPrice,
  launchPrice: option.launchPrice,
  includedMonths: includedMonthsOf(option),
  monthlyFeeIntroductory: option.monthlyFeeIntroductory,
  monthlyFeeStandard: option.monthlyFeeStandard,
  scope: customerView(option.scope),
});

export interface RoundsView {
  /** Another round may be asked for. */
  canAsk: boolean;
  free: number;
  used: number;
}

export const roundsView = (feedback: FeedbackRecord[]): RoundsView => {
  const used = feedback.filter((f) => f.answer !== null).length;
  return { used, free: FREE_ROUNDS, canAsk: used < FREE_ROUNDS };
};

/** The launch offer: customer count 0 for now, closed by env. */
export const launchOfferOpen = (
  env: Readonly<Record<string, string | undefined>> = process.env
): boolean =>
  launchOfferApplies(
    {
      customersSoFar: 0,
      closed: ["1", "true"].includes(
        (env.LAUNCH_OFFER_CLOSED ?? "").trim().toLowerCase()
      ),
    },
    pricingConfig
  );

export interface StatusView {
  round: number;
  status: SynthesisStatus;
  step: Step;
}

/** The customer may see a round only after Sean has sent it. */
export const isSent = (
  synthesis: Pick<SynthesisRecord, "notifiedAt" | "status"> | null | undefined
): boolean => synthesis?.status === "complete" && synthesis.notifiedAt !== null;

/** What the customer is told: a finished round Sean hasn't sent is still running. */
export const statusView = (synthesis: SynthesisRecord | null): StatusView => {
  if (!synthesis) {
    return { round: 1, status: "queued", step: "record" };
  }
  const { currentStep: step, round, status } = synthesis;
  return status === "complete" && !isSent(synthesis)
    ? { round, status: "running", step: "price" }
    : { round, status, step };
};

/** The Stage 1 deposit, paid by FPS or bank transfer against an invoice. */
export const DEPOSIT_HKD = 3000;

/** Short deterministic reference code for bank/FPS payment notes, e.g. RLD-A1B2C3. */
export const invoiceNumberOf = (choiceId: string): string =>
  `RLD-${choiceId.replaceAll("-", "").slice(0, 6).toUpperCase()}`;

/**
 * What a rescoping round did, for the options page: no reviewer notes, only
 * counts and the note to the user.
 */
export interface RescopeView {
  fromRound: number;
  kept: number;
  /** Why Roald found nothing workable for part of the request. */
  note: string | null;
  replaced: number;
  unfilled: number;
}

export interface PendingSynthesisView {
  id: string;
  round: number;
  status: SynthesisStatus;
  step: Step;
}

const optionLetter = (index: number) => String.fromCharCode(65 + index);

// Assign letters after moving Roald’s pick first, in both the list and chat.
export const proposalList = (records: OptionRecord[]) => {
  const options = records
    .map(toOptionView)
    .sort(
      (a, b) => Number(b.isPick) - Number(a.isPick) || a.position - b.position
    )
    .map((option, index) => ({ ...option, letter: optionLetter(index) }));
  return { options, noneLetter: optionLetter(options.length) };
};

export interface ChoiceView {
  depositReported: boolean;
  invoiceNumber: string;
  locked: boolean;
  optionId: string;
  paid: boolean;
}

export interface OptionsPageData {
  choice: ChoiceView | null;
  contactEmail: string;
  depositHkd: number;
  launchCustomerLimit: number;
  launchDiscountPercent: number;
  launchOffer: boolean;
  noneLetter: string;
  options: (OptionView & { letter: string })[];
  /** Non-null when a newer rescoping round is still queued or running. */
  pendingSynthesis: PendingSynthesisView | null;
  /** Null for round 1. */
  rescope: RescopeView | null;
  round: number;
  rounds: RoundsView;
  synthesisId: string;
}

/**
 * Everything the options page sends to the browser, from stored rows only.
 * Nothing reviewer-only: no scores, value types, research or rejected
 * candidates.
 */
export const optionsPageData = (input: {
  choice: ChoiceRecord | null;
  contactEmail: string;
  feedback: FeedbackRecord[];
  launchOffer: boolean;
  options: OptionRecord[];
  pendingSynthesis?: SynthesisRecord | null;
  synthesis: SynthesisRecord;
}): OptionsPageData => {
  // A choice follows the option it was made on into later rounds, where it
  // is carried over as a copy.
  const chosen = input.choice
    ? input.options.find(
        (o) =>
          o.id === input.choice?.optionId ||
          (o.carriedFrom ?? o.id) === input.choice?.rootOptionId
      )
    : undefined;
  const choice: ChoiceView | null =
    input.choice && chosen
      ? {
          optionId: chosen.id,
          locked:
            input.choice.status !== "chosen" ||
            input.choice.depositReportedAt !== null,
          invoiceNumber: invoiceNumberOf(input.choice.id),
          depositReported: input.choice.depositReportedAt !== null,
          paid: input.choice.paidAt !== null,
        }
      : null;
  const rescope = input.synthesis.rescope;
  return {
    synthesisId: input.synthesis.id,
    round: input.synthesis.round,
    ...proposalList(input.options),
    choice,
    pendingSynthesis: input.pendingSynthesis
      ? {
          id: input.pendingSynthesis.id,
          ...statusView(input.pendingSynthesis),
        }
      : null,
    rescope: rescope
      ? {
          fromRound: rescope.fromRound,
          kept: rescope.kept.length,
          replaced: rescope.replaced,
          unfilled: rescope.unfilled,
          note: rescope.note,
        }
      : null,
    rounds: roundsView(input.feedback),
    launchOffer: input.launchOffer,
    launchDiscountPercent: pricingConfig.launchDiscountPercent,
    launchCustomerLimit: pricingConfig.launchCustomerLimit,
    contactEmail: input.contactEmail,
    depositHkd: DEPOSIT_HKD,
  };
};
