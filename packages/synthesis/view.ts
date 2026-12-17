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
export const FREE_ROUNDS = 3;

export interface OptionView {
  id: string;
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

export const toOptionView = (option: OptionRecord): OptionView => ({
  id: option.id,
  position: option.position,
  isPick: option.isPick,
  pickReason: option.pickReason,
  name: option.scope.name,
  originalPrice: option.originalPrice,
  launchPrice: option.launchPrice,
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

export const statusView = (synthesis: SynthesisRecord | null): StatusView =>
  synthesis
    ? {
        round: synthesis.round,
        status: synthesis.status,
        step: synthesis.currentStep,
      }
    : { round: 1, status: "queued", step: "record" };

/** The Stage 1 deposit, paid by manual invoice. */
export const DEPOSIT_HKD = 3000;

export interface OptionsPageData {
  choice: { optionId: string; locked: boolean } | null;
  contactEmail: string;
  depositHkd: number;
  launchOffer: boolean;
  options: OptionView[];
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
  synthesis: SynthesisRecord;
}): OptionsPageData => {
  const options = input.options.map(toOptionView);
  const choice =
    input.choice && options.some((o) => o.id === input.choice?.optionId)
      ? {
          optionId: input.choice.optionId,
          locked: input.choice.status !== "chosen",
        }
      : null;
  return {
    synthesisId: input.synthesis.id,
    round: input.synthesis.round,
    options,
    choice,
    rounds: roundsView(input.feedback),
    launchOffer: input.launchOffer,
    contactEmail: input.contactEmail,
    depositHkd: DEPOSIT_HKD,
  };
};
