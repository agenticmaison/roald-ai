import type { PreparationStep } from "@repo/interview/types";
import { agoOf, dayOf, dueAt, momentOf, timeOf } from "./when";

// Where someone is, and what the dashboard says about it. Pure.

/** Longer than the job's three attempts take, with their waits. */
export const STUCK_AFTER_MINUTES = 15;

export interface PersonFacts {
  /** They asked for a call, or joined the waitlist. */
  askedAt: Date | null;
  /** Their call with Sean, once they've booked one. */
  callStartsAt: Date | null;
  /** Sean emailed them an invite code. */
  codeSentAt: Date | null;
  codeUsed: string | null;
  coveredCount: number;
  finishedAt: Date | null;
  hasBusiness: boolean;
  interviewStatus:
    | "reading_website"
    | "in_progress"
    | "complete"
    | "abandoned"
    | null;
  joinedAt: Date;
  lastActiveAt: Date;
  /** When their 50% off ends. */
  offerEndsAt: Date | null;
  preparation: "preparing" | "ready" | "failed" | null;
  preparationStartedAt: Date | null;
  preparationStep: PreparationStep | null;
  /** Whether there is a draft, and whether Sean has sent it. */
  proposals: "none" | "to_send" | "sent";
  proposalsSentAt: Date | null;
  /** The email that says their questions are ready is about to go. */
  telling: boolean;
  /** That email went out. */
  toldAt: Date | null;
}

/** In the order the dashboard lists them. */
export const PERSON_STATUSES = [
  "needs_proposals",
  "ready_to_send",
  "wants_call",
  "not_prepared",
  "not_told",
  "interviewing",
  "preparing",
  "questions_ready",
  "code_sent",
  "signed_up",
  "sent",
  "call_booked",
] as const;
export type PersonStatus = (typeof PERSON_STATUSES)[number];

/** These wait for Sean. Everyone else is getting on with it. */
const NEEDS_SEAN = new Set<PersonStatus>([
  "needs_proposals",
  "ready_to_send",
  "wants_call",
  "not_prepared",
  "not_told",
]);
export const needsSean = (status: PersonStatus) => NEEDS_SEAN.has(status);

const preparationStatus = (person: PersonFacts, now: Date): PersonStatus => {
  if (person.preparation === "failed") {
    return "not_prepared";
  }
  if (person.preparation === "preparing") {
    const started = person.preparationStartedAt?.getTime() ?? 0;
    return now.getTime() - started > STUCK_AFTER_MINUTES * 60_000
      ? "not_prepared"
      : "preparing";
  }
  if (person.preparation === null || person.toldAt) {
    return "questions_ready";
  }
  return person.telling ? "preparing" : "not_told";
};

export const statusOf = (person: PersonFacts, now: Date): PersonStatus => {
  if (person.interviewStatus === "complete") {
    if (person.proposals === "sent") {
      return person.callStartsAt ? "call_booked" : "sent";
    }
    return person.proposals === "to_send" ? "ready_to_send" : "needs_proposals";
  }
  if (person.interviewStatus) {
    return "interviewing";
  }
  if (person.hasBusiness) {
    return preparationStatus(person, now);
  }
  if (person.codeUsed || !person.askedAt) {
    return "signed_up";
  }
  return person.codeSentAt ? "code_sent" : "wants_call";
};

export interface StatusText {
  detail: string;
  label: string;
  /** Something went wrong, or is late. */
  problem?: boolean;
}

const due = (person: PersonFacts, now: Date, label: string): StatusText => {
  const deadline = dueAt(person.finishedAt ?? now);
  const late = deadline.getTime() < now.getTime();
  return {
    detail: `${late ? "Was due" : "Due"} ${momentOf(deadline, now, "short")}`,
    label,
    problem: late,
  };
};

const NOT_PREPARED: Record<PreparationStep, string> = {
  reading: "Stopped at their website",
  searching: "Stopped at the web search",
  writing: "Stopped at writing them",
};

const callText = (startsAt: Date, now: Date) => {
  const moment = momentOf(startsAt, now, "short");
  return startsAt.getTime() > now.getTime() ? moment : `Was ${moment}`;
};

const offerText = (endsAt: Date, now: Date) =>
  endsAt.getTime() > now.getTime()
    ? `50% off ends ${timeOf(endsAt)} ${dayOf(endsAt, now)}`
    : `50% off ended ${dayOf(endsAt, now)}`;

/** The two lines of the dashboard's Status column. */
export const statusText = (person: PersonFacts, now: Date): StatusText => {
  const text: Record<PersonStatus, () => StatusText> = {
    needs_proposals: () => due(person, now, "Needs proposals"),
    ready_to_send: () => due(person, now, "Ready to send"),
    wants_call: () => ({
      detail: `Asked ${dayOf(person.askedAt ?? person.joinedAt, now)}, no code`,
      label: "Wants a call",
    }),
    not_prepared: () => ({
      detail: NOT_PREPARED[person.preparationStep ?? "writing"],
      label: "Couldn’t prepare questions",
      problem: true,
    }),
    not_told: () => ({
      detail: "Our email didn’t go out",
      label: "Questions ready",
      problem: true,
    }),
    interviewing: () => ({
      detail: `${person.coveredCount} of 5 topics done`,
      label: "Interviewing",
    }),
    preparing: () => ({
      detail: `Started ${agoOf(person.preparationStartedAt ?? now, now)}`,
      label: "Preparing questions",
    }),
    questions_ready: () => ({
      detail: person.toldAt
        ? `Emailed ${dayOf(person.toldAt, now)}`
        : "Not started yet",
      label: "Questions ready",
    }),
    code_sent: () => ({
      detail: `Emailed ${dayOf(person.codeSentAt ?? now, now)}`,
      label: "Has a code",
    }),
    signed_up: () => ({
      detail: person.codeUsed
        ? "Hasn’t told us about the business"
        : "Hasn’t entered a code",
      label: "Signed up",
    }),
    sent: () => ({
      detail: person.offerEndsAt ? offerText(person.offerEndsAt, now) : "",
      label: "Proposals sent",
    }),
    call_booked: () => ({
      detail: person.callStartsAt ? callText(person.callStartsAt, now) : "",
      label: "Call booked",
    }),
  };
  return text[statusOf(person, now)]();
};
