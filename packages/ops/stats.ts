// The Stage 1 numbers for the operator dashboard, as pure functions so the
// rules can be tested: what counts as abandoned, the median active time,
// where users stop, and the gate (paid deposits).

/** An interview with no activity for this long, and not finished, is abandoned. */
export const ABANDONED_AFTER_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The plan's Stage 1 gate: of the 5 to 10 invited users, 3 pay the deposit. */
export const GATE_INVITED = 10;
export const GATE_TARGET = 3;

export type Progress = "finished" | "abandoned" | "in_progress";

export interface InterviewFacts {
  activeSeconds: number;
  coveredCount: number;
  lastActiveAt: Date;
  /** The state at the most recent `left` event, if any. */
  lastLeft: { coveredCount: number; messageCount: number } | null;
  messageCount: number;
  needsWhatsappOrWechat: boolean;
  /** Rounds of options the user was shown (complete synthesis rounds). */
  optionRounds: number;
  status: "reading_website" | "in_progress" | "complete" | "abandoned";
}

export interface ChoiceFacts {
  invoicedAt: Date | null;
  paidAt: Date | null;
  status: "chosen" | "invoiced";
}

/**
 * Finished: the interview is complete. Abandoned: not complete, and no
 * activity (a message, a heartbeat, a visit) for ABANDONED_AFTER_DAYS days,
 * or marked abandoned. Anything else is still in progress.
 */
export const progressOf = (
  interview: Pick<InterviewFacts, "status" | "lastActiveAt">,
  now: Date
): Progress => {
  if (interview.status === "complete") {
    return "finished";
  }
  if (
    interview.status === "abandoned" ||
    now.getTime() - interview.lastActiveAt.getTime() >=
      ABANDONED_AFTER_DAYS * DAY_MS
  ) {
    return "abandoned";
  }
  return "in_progress";
};

/** The median, or null for no values. */
export const median = (values: readonly number[]): number | null => {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] as number)
    : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
};

/** Active seconds as minutes, to one decimal place. */
export const activeMinutes = (seconds: number): number =>
  Math.round(seconds / 6) / 10;

/** Paid: invoiced by Sean and the deposit marked paid. */
export const isPaid = (choice: ChoiceFacts): boolean =>
  choice.status === "invoiced" && choice.paidAt !== null;

export interface Gate {
  invited: number;
  met: boolean;
  paid: number;
  target: number;
}

export const gateOf = (choices: readonly ChoiceFacts[]): Gate => {
  const paid = choices.filter(isPaid).length;
  return {
    paid,
    invited: GATE_INVITED,
    target: GATE_TARGET,
    met: paid >= GATE_TARGET,
  };
};

export interface StopPoint {
  coveredCount: number;
  messageCount: number;
}

/**
 * Where an unfinished interview stopped: the coverage and message count at
 * its last `left` event, or its current state when it has none.
 */
export const stopPointOf = (interview: InterviewFacts): StopPoint =>
  interview.lastLeft ?? {
    coveredCount: interview.coveredCount,
    messageCount: interview.messageCount,
  };

export interface Dashboard {
  abandoned: number;
  choicesInvoiced: number;
  choicesMade: number;
  finished: number;
  gate: Gate;
  inProgress: number;
  inviteRequests: number;
  /** Median active minutes over finished interviews. */
  medianActiveMinutesFinished: number | null;
  /** Median active minutes over every started interview. */
  medianActiveMinutesStarted: number | null;
  /** Rounds of options shown, all interviews. */
  optionRoundsShown: number;
  /** Interviews shown at least one round of options. */
  optionsShown: number;
  /** Browsers that clicked the public site's "Sign up / Log in" button. */
  signUpClickBrowsers: number;
  signUpClicks: number;
  signUps: number;
  started: number;
  /** Abandoned interviews' message count at the stop, in order. */
  stopMessageCounts: number[];
  /** Abandoned interviews by covered count (0 to 5) at the stop. */
  stopsByCoverage: number[];
  verified: number;
  /** Verified accounts no operator has approved yet. */
  waitingForApproval: number;
  whatsappOrWechat: number;
}

export const summarize = (
  input: {
    choices: readonly ChoiceFacts[];
    interviews: readonly InterviewFacts[];
    inviteRequests: number;
    signUpClickBrowsers: number;
    signUpClicks: number;
    signUps: number;
    verified: number;
    waitingForApproval: number;
  },
  now: Date
): Dashboard => {
  const { interviews, choices } = input;
  const progress = interviews.map((i) => progressOf(i, now));
  const count = (p: Progress) => progress.filter((x) => x === p).length;
  const abandoned = interviews.filter((_, i) => progress[i] === "abandoned");
  const stops = abandoned.map(stopPointOf);
  const stopsByCoverage = [0, 0, 0, 0, 0, 0];
  for (const stop of stops) {
    const bucket = Math.min(5, Math.max(0, stop.coveredCount));
    stopsByCoverage[bucket] = (stopsByCoverage[bucket] as number) + 1;
  }
  return {
    inviteRequests: input.inviteRequests,
    signUps: input.signUps,
    verified: input.verified,
    signUpClicks: input.signUpClicks,
    signUpClickBrowsers: input.signUpClickBrowsers,
    waitingForApproval: input.waitingForApproval,
    started: interviews.length,
    finished: count("finished"),
    abandoned: count("abandoned"),
    inProgress: count("in_progress"),
    medianActiveMinutesFinished: nullableMinutes(
      median(
        interviews
          .filter((_, i) => progress[i] === "finished")
          .map((i) => i.activeSeconds)
      )
    ),
    medianActiveMinutesStarted: nullableMinutes(
      median(interviews.map((i) => i.activeSeconds))
    ),
    stopsByCoverage,
    stopMessageCounts: stops.map((s) => s.messageCount).sort((a, b) => a - b),
    optionsShown: interviews.filter((i) => i.optionRounds > 0).length,
    optionRoundsShown: interviews.reduce((sum, i) => sum + i.optionRounds, 0),
    choicesMade: choices.length,
    choicesInvoiced: choices.filter((c) => c.status === "invoiced").length,
    whatsappOrWechat: interviews.filter((i) => i.needsWhatsappOrWechat).length,
    gate: gateOf(choices),
  };
};

const nullableMinutes = (seconds: number | null): number | null =>
  seconds === null ? null : activeMinutes(seconds);
