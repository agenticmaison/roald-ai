// Pure Stage 1 operator helpers: pipeline statuses, active minutes,
// abandoned rule and deposit paid rule.

/** An interview with no activity for this long, and not finished, is abandoned. */
export const ABANDONED_AFTER_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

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

/** Active seconds as minutes, to one decimal place. */
export const activeMinutes = (seconds: number): number =>
  Math.round(seconds / 6) / 10;

/** Paid: invoiced by Sean and the deposit marked paid. */
export const isPaid = (choice: ChoiceFacts): boolean =>
  choice.status === "invoiced" && choice.paidAt !== null;

// ------------------------------------------------------------ unified pipeline

/** Ordered through the funnel, with error statuses beside the stage that failed. */
export const PIPELINE_STATUSES = [
  "requested",
  "preparing",
  "prep_failed",
  "send_failed",
  "invited",
  "interviewing",
  "synthesizing",
  "synthesis_failed",
  "to_send",
  "scoping",
  "for_review",
  "invoiced",
  "paid",
] as const;

export type PipelineStatus = (typeof PIPELINE_STATUSES)[number];

export const PIPELINE_STATUS_LABEL: Record<PipelineStatus, string> = {
  requested: "Requested",
  preparing: "Preparing",
  prep_failed: "Prep Failed",
  send_failed: "Send Failed",
  invited: "Invited",
  interviewing: "Interviewing",
  synthesizing: "Synthesizing",
  synthesis_failed: "Synthesis Failed",
  to_send: "Ready to send",
  scoping: "Scoping",
  for_review: "For Review",
  invoiced: "Invoiced",
  paid: "Paid",
};

export const PIPELINE_STATUS_ORDER: Record<PipelineStatus, number> =
  Object.fromEntries(
    PIPELINE_STATUSES.map((status, index) => [status, index])
  ) as Record<PipelineStatus, number>;

export interface PipelineStatusInput {
  choice?: ChoiceFacts | null;
  interview?: {
    /** The round's status, or "to_send" when finished but not sent. */
    latestSynthesisStatus: string | null;
    status: InterviewFacts["status"];
  } | null;
  invite?: {
    accepted: boolean;
    preparation: "preparing" | "ready" | "failed";
    sending?: boolean;
    sentAt: Date | null;
  } | null;
}

const interviewStage = (
  interview: NonNullable<PipelineStatusInput["interview"]>
): PipelineStatus => {
  if (interview.status !== "complete") {
    return "interviewing";
  }
  if (interview.latestSynthesisStatus === "failed") {
    return "synthesis_failed";
  }
  if (interview.latestSynthesisStatus === "to_send") {
    return "to_send";
  }
  return interview.latestSynthesisStatus === "complete"
    ? "scoping"
    : "synthesizing";
};

const inviteStage = (
  invite: NonNullable<PipelineStatusInput["invite"]>
): PipelineStatus => {
  if (invite.accepted) {
    return "interviewing";
  }
  if (
    invite.preparation === "preparing" ||
    (invite.preparation === "ready" && !invite.sentAt && invite.sending)
  ) {
    return "preparing";
  }
  if (invite.preparation === "failed" && !invite.sentAt) {
    return "prep_failed";
  }
  return invite.sentAt ? "invited" : "send_failed";
};

/** Derives one unified funnel status from a person's latest state. */
export const pipelineStatusOf = ({
  choice,
  interview,
  invite,
}: PipelineStatusInput): PipelineStatus => {
  if (choice) {
    if (isPaid(choice)) {
      return "paid";
    }
    return choice.status === "invoiced" ? "invoiced" : "for_review";
  }
  if (interview) {
    return interviewStage(interview);
  }
  if (invite) {
    return inviteStage(invite);
  }
  return "requested";
};
