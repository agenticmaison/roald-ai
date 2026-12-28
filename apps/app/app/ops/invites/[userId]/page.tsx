import { logOps, requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import { pipelineStatusOf } from "@repo/ops/stats";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Facts,
  None,
  OpsShell,
  opsMetadata,
  PipelineStatusTag,
  roleLabel,
  Section,
  STAFF,
  when,
} from "@/components/ops/ui";
import { FailedActions, SendActions, Waiting } from "./actions";
import { ReviewForm } from "./review-form";

// One invitation: status, resend/retry actions, and what Roald prepared.
// Operator only; never cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Invite");

const InvitePage = async ({
  params,
}: {
  readonly params: Promise<{ userId: string }>;
}) => {
  const operator = await requireOperator();
  const { userId } = await params;
  const invite = await opsStore().inviteDetail(userId);
  if (!invite) {
    notFound();
  }
  logOps(operator, "view", { page: "invite" });
  const sent = invite.sentAt !== null;
  const status = pipelineStatusOf({ invite });

  return (
    <OpsShell current="/ops" label="Invite" title={invite.businessName}>
      <Facts
        items={[
          [
            "Status",
            <span className="flex flex-wrap items-center gap-2" key="status">
              <PipelineStatusTag status={status} />
              {sent && !invite.accepted && invite.expired ? (
                <span className="text-destructive text-xs">Link expired</span>
              ) : null}
            </span>,
          ],
          ["Email", invite.email],
          ["Name", invite.name || <None key="name" />],
          [
            invite.website ? "Website" : "What they do",
            invite.website ?? invite.description,
          ],
          ["Role", roleLabel(invite.role, invite.roleOther)],
          ["Staff", invite.staffCount ? STAFF[invite.staffCount] : null],
          ["Last email", when(invite.sentAt)],
        ]}
      />
      {invite.interviewId ? (
        <p>
          The interview has started.{" "}
          <Link
            className="underline underline-offset-4"
            href={`/ops/interviews/${invite.interviewId}`}
          >
            Open the interview
          </Link>
        </p>
      ) : (
        <InviteStatusActions invite={invite} sent={sent} userId={userId} />
      )}
      {invite.preparation === "ready" &&
      invite.opening &&
      invite.questionBank ? (
        <PreparedDetails
          accepted={invite.accepted}
          findings={invite.findings}
          interviewId={invite.interviewId}
          opening={invite.opening}
          questionBank={invite.questionBank}
          sent={sent}
          userId={userId}
          websiteSummary={invite.websiteSummary}
        />
      ) : null}
    </OpsShell>
  );
};

const InviteStatusActions = ({
  invite,
  sent,
  userId,
}: {
  readonly invite: {
    readonly accepted: boolean;
    readonly expired: boolean;
    readonly preparation: "preparing" | "ready" | "failed";
    readonly sending: boolean;
    readonly stuck: boolean;
  };
  readonly sent: boolean;
  readonly userId: string;
}) => {
  if (
    invite.preparation === "preparing" ||
    (invite.preparation === "ready" && !sent && invite.sending)
  ) {
    return <Waiting sent={sent} stuck={invite.stuck} userId={userId} />;
  }
  if (invite.sending) {
    return null;
  }
  if (invite.preparation === "failed") {
    return (
      <div className="flex max-w-2xl flex-col items-start gap-4">
        <p>
          {sent
            ? "Roald couldn't prepare, and the invite was sent without it. Retry preparation before they start, or he will read the website when they start without a question bank."
            : "Roald couldn't prepare. Retry preparation, or send the invite anyway (he will read the website when they start)."}
        </p>
        <FailedActions accepted={invite.accepted} sent={sent} userId={userId} />
      </div>
    );
  }
  return (
    <div className="flex max-w-2xl flex-col items-start gap-3">
      {sent || invite.accepted ? null : (
        <p className="text-destructive">
          Preparation finished, but the invite email didn't send. Try sending it
          now.
        </p>
      )}
      <SendActions
        accepted={invite.accepted}
        expired={invite.expired}
        sent={sent}
        userId={userId}
      />
    </div>
  );
};

const PreparedDetails = ({
  accepted,
  findings,
  interviewId,
  opening,
  questionBank,
  sent,
  userId,
  websiteSummary,
}: {
  readonly accepted: boolean;
  readonly findings: { finding: string; url: string }[];
  readonly interviewId: string | null;
  readonly opening: string;
  readonly questionBank: string;
  readonly sent: boolean;
  readonly userId: string;
  readonly websiteSummary: string | null;
}) => (
  <>
    <Section id="opening" title="Roald's opening message">
      <p className="max-w-3xl whitespace-pre-wrap">{opening}</p>
    </Section>
    <Section id="website" title="What the website says">
      <p className="max-w-3xl whitespace-pre-wrap">
        {websiteSummary ??
          "Roald couldn't read the website. His opening message says so."}
      </p>
    </Section>
    <Section id="findings" title="What the web search found">
      {findings.length === 0 ? (
        <p className="text-muted-foreground">Nothing useful.</p>
      ) : (
        <ul className="flex max-w-3xl list-disc flex-col gap-2 pl-5">
          {findings.map(({ finding, url }) => (
            <li key={`${url} ${finding}`}>
              {finding}{" "}
              <a
                className="break-all text-sm underline underline-offset-4"
                href={url}
                rel="noopener noreferrer"
                target="_blank"
              >
                {new URL(url).hostname}
              </a>
            </li>
          ))}
        </ul>
      )}
    </Section>
    <details className="flex max-w-3xl flex-col gap-4">
      <summary className="cursor-pointer text-sm">
        {interviewId
          ? "View question bank"
          : "View or edit opening & question bank"}
      </summary>
      <div className="mt-4">
        <ReviewForm
          accepted={accepted}
          locked={interviewId !== null}
          opening={opening}
          questionBank={questionBank}
          sent={sent}
          userId={userId}
        />
      </div>
    </details>
  </>
);

export default InvitePage;
