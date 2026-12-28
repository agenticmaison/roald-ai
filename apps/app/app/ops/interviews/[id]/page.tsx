import { logOps, requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import {
  ABANDONED_AFTER_DAYS,
  activeMinutes,
  pipelineStatusOf,
  progressOf,
} from "@repo/ops/stats";
import type { InterviewDetail, Round } from "@repo/ops/store";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import {
  BackLink,
  Facts,
  None,
  OpsHeading,
  opsMetadata,
  PipelineStatusTag,
  roleLabel,
  Section,
  STAFF,
  Tag,
  when,
} from "@/components/ops/ui";
import { Page } from "@/components/page";
import { RecordView } from "./record";
import { RoundView } from "./round";
import { ChoiceSection, UsageSection } from "./sections";

// One interview, everything Sean needs to review it: status & scoping details,
// the choice with invoice/payment marks, transcript, record, website summary,
// synthesis rounds, feedback rounds and usage. Operator only; never cached.
export const dynamic = "force-dynamic";
export const metadata: Metadata = opsMetadata("Interview");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CONTENTS = [
  ["scoping", "Scoping"],
  ["choice", "Choice"],
  ["transcript", "Transcript"],
  ["record", "Record"],
  ["website", "Website"],
  ["rounds", "Synthesis"],
  ["feedback", "Feedback"],
  ["usage", "Usage"],
] as const;

const InterviewPage = async ({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}) => {
  const operator = await requireOperator();
  const { id } = await params;
  if (!UUID.test(id)) {
    notFound();
  }
  const detail = await opsStore().interviewDetail(id);
  if (!detail) {
    notFound();
  }
  logOps(operator, "view", { page: "interview", interview_id: id });
  const { interview, summary, messages, rounds, feedback, choice } = detail;
  const now = new Date();
  const progress = progressOf(summary, now);
  const status = pipelineStatusOf({
    interview: {
      status: summary.status,
      latestSynthesisStatus: summary.latestSynthesis?.status ?? null,
    },
    choice: summary.choice,
  });
  const questionsAnswered = messages.filter((m) => m.role === "user").length;
  const latestRound = rounds.at(-1);

  return (
    <Page className="gap-8 pt-13 pb-16">
      <div className="flex flex-col">
        <BackLink
          href={interview.userId ? `/ops/people/${interview.userId}` : "/ops"}
        >
          Back
        </BackLink>
        <OpsHeading>
          {summary.businessName ?? summary.websiteHost ?? "No name"}
        </OpsHeading>
      </div>
      <div className="grid gap-6 lg:grid-cols-2" data-testid="interview-facts">
        <Facts
          items={[
            ["Account", summary.userEmail],
            ["Website", summary.websiteHost],
            ["Role", roleLabel(summary.role, summary.roleOther)],
            ["Staff", summary.staffCount ? STAFF[summary.staffCount] : null],
            ["Language", interview.locale],
          ]}
        />
        <Facts
          items={[
            [
              "Status",
              <span className="flex flex-wrap items-center gap-2" key="status">
                <PipelineStatusTag status={status} />
                {progress === "abandoned" ? (
                  <span className="text-muted-foreground text-xs">
                    idle {ABANDONED_AFTER_DAYS}+ days
                  </span>
                ) : null}
                {interview.status === "reading_website" ? (
                  <span className="text-muted-foreground text-xs">
                    reading website
                  </span>
                ) : null}
              </span>,
            ],
            ["Questions answered", String(questionsAnswered)],
            ["Covered", `${summary.coveredCount} of 5`],
            ["Messages", String(summary.messageCount)],
            ["Last active", when(interview.lastActiveAt)],
            ["Active time", `${activeMinutes(interview.activeSeconds)} min`],
            ["Started", when(interview.startedAt)],
            [
              "Finished",
              interview.completedAt ? when(interview.completedAt) : null,
            ],
            [
              "WhatsApp / WeChat",
              interview.needsWhatsappOrWechat ? "yes" : "no",
            ],
          ]}
        />
      </div>

      <nav aria-label="On this page">
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {CONTENTS.map(([anchor, label]) => (
            <li key={anchor}>
              <a
                className="text-sm underline underline-offset-4"
                href={`#${anchor}`}
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {latestRound ? (
        <ScopingSection
          choiceOptionId={choice?.optionId ?? null}
          feedback={feedback}
          round={latestRound}
        />
      ) : null}

      <ChoiceSection detail={detail} />

      <Section id="transcript" title={`Transcript (${messages.length})`}>
        <ol className="flex flex-col gap-3">
          {messages.map((m) => (
            <li
              className={
                m.role === "roald"
                  ? "border-border border-l-2 pl-3"
                  : "border-foreground border-l-2 bg-muted/50 py-1 pl-3"
              }
              data-role={m.role}
              key={m.id}
            >
              <p className="text-muted-foreground text-sm">
                #{m.sequence} · {m.role === "roald" ? "Roald" : "User"}
                {m.kind === "answer" ? "" : ` · ${m.kind}`} ·{" "}
                {when(m.createdAt)}
              </p>
              <p className="whitespace-pre-wrap break-words">{m.content}</p>
            </li>
          ))}
        </ol>
        {messages.length === 0 ? <None /> : null}
      </Section>

      <Section
        id="record"
        title={`Interview record (v${interview.recordVersion})`}
      >
        <RecordView record={interview.record} />
      </Section>

      <Section
        id="website"
        title={`Website summary (${interview.websiteStatus})`}
      >
        {interview.websiteSummary ? (
          <p className="max-w-prose whitespace-pre-wrap">
            {interview.websiteSummary}
          </p>
        ) : (
          <None />
        )}
      </Section>

      <div className="flex flex-col gap-10" id="rounds">
        {rounds.length === 0 ? (
          <Section title="Synthesis">
            <None />
          </Section>
        ) : null}
        {rounds.map((round) => (
          <RoundView
            chosenOptionId={choice?.optionId ?? null}
            key={round.synthesis.id}
            round={round}
          />
        ))}
      </div>

      <Section id="feedback" title={`“Not right?” rounds (${feedback.length})`}>
        {feedback.length === 0 ? <None /> : null}
        {feedback.map((f) => (
          <div className="border-border border-t pt-2" key={f.id}>
            <Facts
              items={[
                ["After round", String(f.afterRound)],
                ["What's wrong", f.whatIsWrong],
                ["Roald asked", f.followUp],
                ["They answered", f.answer],
              ]}
            />
          </div>
        ))}
      </Section>

      <UsageSection detail={detail} />
    </Page>
  );
};

const optionOriginTag = (carriedFrom: string | null, roundNumber: number) => {
  if (carriedFrom) {
    return <Tag>Kept from earlier round</Tag>;
  }
  if (roundNumber > 1) {
    return <Tag tone="accent">Iterated</Tag>;
  }
  return null;
};

const ScopingSection = ({
  choiceOptionId,
  feedback,
  round,
}: {
  readonly choiceOptionId: string | null;
  readonly feedback: InterviewDetail["feedback"];
  readonly round: Round;
}) => {
  const { synthesis, options } = round;
  const items: [string, ReactNode][] = [
    [
      "Latest round",
      `Round ${synthesis.round} · ${synthesis.status}${synthesis.status === "complete" ? "" : ` (${synthesis.currentStep})`}`,
    ],
    [
      "Current options",
      options.length === 0 ? (
        <None key="no-options" />
      ) : (
        <ul className="flex flex-col gap-1" key="current-options">
          {options.map((o) => (
            <li className="flex flex-wrap items-center gap-2" key={o.id}>
              <span className="font-medium">{o.scope.name}</span>
              {o.id === choiceOptionId ? <Tag tone="ink">Chosen</Tag> : null}
              {optionOriginTag(o.carriedFrom, synthesis.round)}
            </li>
          ))}
        </ul>
      ),
    ],
  ];

  if (synthesis.rescope) {
    items.push(
      [
        "Rejected / objected",
        synthesis.rescope.objected.length === 0 ? (
          <None key="no-objected" />
        ) : (
          <ul className="list-disc pl-5" key="objected">
            {synthesis.rescope.objected.map((o) => (
              <li key={`${o.name}-${o.why}`}>
                <strong>{o.name}</strong>: {o.why}
              </li>
            ))}
          </ul>
        ),
      ],
      ["Iterating toward", synthesis.rescope.wants || <None key="no-wants" />]
    );
  } else if (feedback.length > 0) {
    items.push([
      "Latest feedback",
      feedback.at(-1)?.whatIsWrong ?? <None key="no-feedback" />,
    ]);
  }

  return (
    <Section id="scoping" title={`Scoping status (round ${synthesis.round})`}>
      <Facts items={items} />
    </Section>
  );
};

export default InterviewPage;
