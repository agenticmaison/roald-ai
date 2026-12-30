import type { PersonDetail } from "@repo/ops/people";
import { type PersonStatus, statusOf } from "@repo/ops/status";
import { agoOf, dayOf, dueAt, momentOf, timeOf } from "@repo/ops/when";
import type { ReactNode } from "react";

const answered = (person: PersonDetail) =>
  person.messages.some((message) => message.role === "user");

const Due = ({
  by,
  label,
  now,
  person,
}: {
  /** "Needs proposals by …", in one sentence. */
  readonly by?: boolean;
  readonly label: string;
  readonly now: Date;
  readonly person: PersonDetail;
}) => {
  const deadline = dueAt(person.finishedAt ?? now);
  const late = deadline.getTime() < now.getTime();
  const when = by ? "by" : "Due";
  return (
    <>
      <b>{by && !late ? label : `${label}.`}</b> {late ? "They were due" : when}{" "}
      <b className={late ? "text-destructive" : undefined}>
        {momentOf(deadline, now)}
      </b>
    </>
  );
};

const OfferEnds = ({ at, now }: { readonly at: Date; readonly now: Date }) =>
  at.getTime() > now.getTime() ? (
    <>
      The 50% off ends at{" "}
      <b>
        {timeOf(at)} {dayOf(at, now)}
      </b>
      .
    </>
  ) : (
    `The 50% off ended ${dayOf(at, now)} at ${timeOf(at)}.`
  );

/** The line under someone's name: where they are, and since when. */
export const Headline = ({
  now,
  person,
}: {
  readonly now: Date;
  readonly person: PersonDetail;
}) => {
  const lines: Record<PersonStatus, () => ReactNode> = {
    needs_proposals: () => (
      <Due by label="Needs proposals" now={now} person={person} />
    ),
    ready_to_send: () => (
      <Due label="Ready to send" now={now} person={person} />
    ),
    wants_call: () => (
      <>
        <b>Wants a call.</b> They signed up{" "}
        {dayOf(person.askedAt ?? person.joinedAt, now)} without an invite code.
      </>
    ),
    not_prepared: () => (
      <b className="text-destructive">We couldn’t prepare their questions.</b>
    ),
    not_told: () => (
      <b className="text-destructive">
        Their questions are ready, but our email didn’t go out.
      </b>
    ),
    interviewing: () => (
      <>
        <b>Interviewing.</b>{" "}
        {answered(person)
          ? `They last answered ${agoOf(person.lastActiveAt, now)}.`
          : "They haven’t answered a question yet."}
      </>
    ),
    preparing: () => (
      <>
        <b>Preparing their questions.</b> This started{" "}
        {agoOf(person.preparationStartedAt ?? now, now)}. We’ll email them when
        the questions are ready.
      </>
    ),
    questions_ready: () => (
      <>
        <b>Questions ready.</b>{" "}
        {person.toldAt
          ? `We emailed them ${dayOf(person.toldAt, now)}. `
          : null}
        They haven’t started yet.
      </>
    ),
    code_sent: () => (
      <>
        <b>Has a code.</b> You emailed it {dayOf(person.codeSentAt ?? now, now)}
        . They haven’t used it yet.
      </>
    ),
    signed_up: () => (
      <>
        <b>Signed up.</b>{" "}
        {person.codeUsed
          ? "They have entered their code, but haven’t told us about their business yet."
          : "They haven’t entered an invite code yet."}
      </>
    ),
    call_booked: () => {
      const at = person.callStartsAt ?? now;
      return (
        <>
          <b>Call booked</b> for <b>{momentOf(at, now)}</b>
          {at.getTime() > now.getTime()
            ? null
            : ". It has started, or is over."}
        </>
      );
    },
    sent: () => (
      <>
        <b>Proposals sent</b>
        {person.proposalsSentAt
          ? ` ${dayOf(person.proposalsSentAt, now)} at ${timeOf(person.proposalsSentAt)}. `
          : ". "}
        {person.offerEndsAt ? (
          <OfferEnds at={person.offerEndsAt} now={now} />
        ) : null}
      </>
    ),
  };
  return (
    <p className="mt-3.5 text-pretty text-[1.4375rem]/[1.4] text-muted-foreground [&>b:not(.text-destructive)]:text-foreground">
      {lines[statusOf(person, now)]()}
    </p>
  );
};
