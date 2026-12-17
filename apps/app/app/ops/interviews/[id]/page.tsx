import { logOps, requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import { activeMinutes, progressOf } from "@repo/ops/stats";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  Facts,
  None,
  OpsShell,
  opsMetadata,
  roleLabel,
  Section,
  STAFF,
  when,
} from "@/components/ops/ui";
import { RecordView } from "./record";
import { RoundView } from "./round";
import { ChoiceSection, UsageSection } from "./sections";

// One interview, everything Sean needs to review it: the transcript, the
// record, the website summary, every synthesis round in full (reviewer-only
// fields and research sources included), the feedback rounds, the model and
// search usage, and the choice with his invoice and payment marks.
// Operator only; never cached.
export const dynamic = "force-dynamic";
export const metadata: Metadata = opsMetadata("Interview");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CONTENTS = [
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

  return (
    <OpsShell
      current="/ops/interviews"
      label={`Interview · ${summary.websiteHost}`}
      title={summary.businessName ?? summary.websiteHost}
    >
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
              `${progressOf(summary, new Date()).replace("_", " ")} (${interview.status})`,
            ],
            ["Started", when(interview.startedAt)],
            [
              "Finished",
              interview.completedAt ? when(interview.completedAt) : null,
            ],
            ["Last active", when(interview.lastActiveAt)],
            ["Active time", `${activeMinutes(interview.activeSeconds)} min`],
            ["Covered", `${summary.coveredCount} of 5`],
            ["Messages", String(summary.messageCount)],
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
                className="label-caps underline underline-offset-4"
                href={`#${anchor}`}
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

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
              <p className="label-caps text-muted-foreground">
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
                ["Answer", f.answer],
                ["Answered", f.answeredAt ? when(f.answeredAt) : null],
              ]}
            />
          </div>
        ))}
      </Section>

      <UsageSection detail={detail} />
    </OpsShell>
  );
};

export default InterviewPage;
