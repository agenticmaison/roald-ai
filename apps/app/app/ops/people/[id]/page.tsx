import { Button } from "@repo/design-system/components/ui/button";
import { logOps, requireOperator } from "@repo/ops/access";
import type { PersonDetail } from "@repo/ops/people";
import { opsStore } from "@repo/ops/server";
import { statusOf } from "@repo/ops/status";
import { dayMonthOf, momentOf, timeOf } from "@repo/ops/when";
import { proposalsStore } from "@repo/proposals/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { BackLink, OpsHeading, opsMetadata } from "@/components/ops/ui";
import { givenAnswers } from "@/lib/answers";
import { siteOf, titleOf } from "@/lib/person";
import { openQuestion } from "@/lib/transcript";
import { capitalised } from "../../people-table";
import { ActionButtons } from "./action-buttons";
import { Details } from "./details";
import { Headline } from "./headline";
import { ProposalsSection } from "./proposals";
import { PersonSection } from "./section";

// One person: where they are, what Sean can do now, their interview, their
// details and what they have cost. Operator only; never cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Person");

const PersonPage = async ({
  params,
  searchParams,
}: {
  readonly params: Promise<{ id: string }>;
  readonly searchParams: Promise<{ upload?: string }>;
}) => {
  const operator = await requireOperator();
  const { id } = await params;
  const store = opsStore();
  const person = await store.person(id);
  if (!person) {
    notFound();
  }
  logOps(operator, "view", { page: "person", subject_user_id: id });
  const now = new Date();
  const status = statusOf(person, now);
  const asked = status === "wants_call" || status === "code_sent";
  const finished = person.interviewStatus === "complete";
  const proposals =
    finished && person.interviewId
      ? await proposalsStore().get(person.interviewId)
      : null;

  return (
    <main className="mx-auto grid w-full max-w-[90rem] flex-1 lg:grid-cols-[minmax(0,1fr)_27.5rem]">
      <div className="px-5 pt-10.5 pb-14 lg:px-12">
        <BackLink href="/ops">Dashboard</BackLink>
        <OpsHeading>{titleOf(person)}</OpsHeading>
        <Headline now={now} person={person} />
        {asked ? (
          <AfterCall code={await store.openCode()} person={person} />
        ) : null}
        {status === "not_prepared" ? (
          <NotPrepared now={now} person={person} />
        ) : null}
        {status === "not_told" ? <NotTold id={id} /> : null}
        <Call now={now} person={person} />
        {finished ? (
          <ProposalsSection
            now={now}
            person={person}
            proposals={proposals}
            uploading={(await searchParams).upload !== undefined}
          />
        ) : null}
        {person.messages.length > 0 ? (
          <Interview finished={finished} person={person} />
        ) : null}
      </div>
      {/* The panel's colour runs on to the edge of a wider screen. */}
      <aside className="bg-card px-5 pt-12.5 pb-14 shadow-[0_0_0_100vmax_var(--card)] [clip-path:inset(0_-100vmax_0_0)] lg:px-10">
        <Details now={now} person={person} topics={status === "interviewing"} />
      </aside>
    </main>
  );
};

const Say = ({ children }: { readonly children: ReactNode }) => (
  <p className="mt-5.5 max-w-[42.5rem] text-pretty text-[1.25rem]/[1.5]">
    {children}
  </p>
);

/** For someone who asked for a call: the code that lets them start. */
const AfterCall = ({
  code,
  person,
}: {
  readonly code: string | null;
  readonly person: PersonDetail;
}) => (
  <PersonSection title="After you’ve spoken">
    {code ? (
      <>
        <Say>
          If you’d like to work with them, email them the invite code{" "}
          <b className="whitespace-nowrap">{code}</b>. They can start the
          interview straight away.
        </Say>
        <ActionButtons
          actions={[
            {
              body: { id: person.id },
              label: person.codeSentAt ? "Email it again" : "Email the code",
              path: "code",
            },
          ]}
        />
      </>
    ) : (
      <Say>
        If you’d like to work with them, email them an invite code. None of your
        codes can be used now: turn one on or make a new one on the{" "}
        <Link className="underline underline-offset-6" href="/ops">
          dashboard
        </Link>{" "}
        first.
      </Say>
    )}
  </PersonSection>
);

/** When their call is, whether they kept the 50% off, and the way in. */
const Call = ({
  now,
  person: { callEndsAt, callSaved, callStartsAt, callVideoUrl, ...person },
}: {
  readonly now: Date;
  readonly person: PersonDetail;
}) => {
  if (!(callStartsAt && callEndsAt)) {
    return null;
  }
  const minutes = (callEndsAt.getTime() - callStartsAt.getTime()) / 60_000;
  return (
    <PersonSection title="The call">
      <div className="flex items-center justify-between gap-6 border-border border-b py-6">
        <div>
          <p className="font-[650] text-[2.125rem]/[1.2] tracking-[-0.03em]">
            {capitalised(momentOf(callStartsAt, now))}
          </p>
          <p className="mt-1.5 text-[1.25rem]/[1.5] text-muted-foreground">
            {Math.round(minutes)} minutes with{" "}
            {person.contactName ?? person.email}.{" "}
            {callSaved
              ? "They booked in time, so the 50% off is saved."
              : "They booked after the 50% off ended, so the full price applies."}
          </p>
        </div>
        {callVideoUrl ? (
          <Button asChild className="shrink-0">
            <a href={callVideoUrl} rel="noreferrer" target="_blank">
              Join the call
            </a>
          </Button>
        ) : null}
      </div>
    </PersonSection>
  );
};

const stoppedAt = (person: PersonDetail): string => {
  if (person.preparationStep === "reading" && person.website) {
    return `We stopped while reading their website, ${siteOf(person.website)}.`;
  }
  return person.preparationStep === "searching"
    ? "We stopped while searching the web for their business."
    : "We stopped while writing the questions.";
};

const attempts = (person: PersonDetail, now: Date): string => {
  const last = person.preparationFailedAt;
  if (person.preparation !== "failed" || !last) {
    return `This started at ${momentOf(person.preparationStartedAt ?? now, now)}, and never finished.`;
  }
  return `We tried three times, most recently at ${
    dayMonthOf(last, now) === "today" ? timeOf(last) : momentOf(last, now)
  }.`;
};

const NotPrepared = ({
  now,
  person,
}: {
  readonly now: Date;
  readonly person: PersonDetail;
}) => (
  <PersonSection title="What happened">
    <Say>
      {stoppedAt(person)} {attempts(person, now)} They have been told that we’ll
      email them when their questions are ready.
    </Say>
    <ActionButtons
      actions={[
        { body: { id: person.id }, label: "Try again", path: "prepare" },
        ...(person.website
          ? [
              {
                body: { id: person.id, withoutWebsite: true },
                label: "Prepare without the website",
                path: "prepare" as const,
              },
            ]
          : []),
      ]}
    />
  </PersonSection>
);

const NotTold = ({ id }: { readonly id: string }) => (
  <PersonSection title="What happened">
    <Say>
      We tried to email them three times. They can start if they open the app,
      but they don’t know that yet.
    </Say>
    <ActionButtons
      actions={[{ body: { id }, label: "Email them again", path: "questions" }]}
    />
  </PersonSection>
);

const Answer = ({
  children,
  question,
  waiting = false,
}: {
  readonly children: string;
  readonly question: string;
  readonly waiting?: boolean;
}) => (
  <li className="whitespace-pre-line border-border border-b pt-5.5 pb-6">
    <p className="max-w-[51.25rem] text-pretty text-muted-foreground">
      {question}
    </p>
    <p
      className={`mt-2 max-w-[51.25rem] text-pretty text-[1.3125rem]/[1.4] [overflow-wrap:anywhere] ${waiting ? "text-muted-foreground" : ""}`}
    >
      {children}
    </p>
  </li>
);

const Interview = ({
  finished,
  person,
}: {
  readonly finished: boolean;
  readonly person: PersonDetail;
}) => {
  const open = openQuestion(person);
  return (
    <PersonSection
      action={
        <Button asChild variant="outline">
          <a download href={`/api/ops/people/${person.id}/transcript`}>
            Download transcript
          </a>
        </Button>
      }
      title={finished ? "Interview" : "Interview so far"}
    >
      <ol>
        {givenAnswers(person.messages).map(({ answer, id, question }) => (
          <Answer key={id} question={question}>
            {answer}
          </Answer>
        ))}
        {open ? (
          <Answer question={open} waiting>
            Waiting for their answer.
          </Answer>
        ) : null}
      </ol>
    </PersonSection>
  );
};

export default PersonPage;
