import { logOps, requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import Link from "next/link";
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
import { InviteStatus } from "../status";
import { FailedActions, Waiting } from "./actions";
import { ReviewForm } from "./review-form";

// One invitation: what Roald prepared, the opening message and question bank
// to edit, and sending it. Operator only; never cached.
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

  return (
    <OpsShell current="/ops/invites" label="Invite" title={invite.businessName}>
      <Facts
        items={[
          ["Status", <InviteStatus invite={invite} key="status" />],
          ["Email", invite.email],
          ["Name", invite.name || <None key="name" />],
          ["Website", invite.website],
          ["Role", roleLabel(invite.role, invite.roleOther)],
          ["Staff", invite.staffCount ? STAFF[invite.staffCount] : null],
          ["Last email", when(invite.sentAt)],
        ]}
      />
      {invite.interviewId ? (
        <p>
          The interview has started, so this can't be changed any more.{" "}
          <Link
            className="underline underline-offset-4"
            href={`/ops/interviews/${invite.interviewId}`}
          >
            Open the interview
          </Link>
        </p>
      ) : null}
      {invite.preparation === "preparing" ? (
        <Waiting stuck={invite.stuck} userId={userId} />
      ) : null}
      {invite.preparation === "failed" && !invite.interviewId ? (
        <div className="flex max-w-2xl flex-col items-start gap-4">
          <p>
            {sent
              ? "Roald couldn't prepare, and the invite was sent without it. He reads the website when they start, and asks without a question bank."
              : "Roald couldn't prepare. Try again, or send the invite anyway: he then reads the website when they start, and asks without a question bank."}
          </p>
          <FailedActions
            accepted={invite.accepted}
            sent={sent}
            userId={userId}
          />
        </div>
      ) : null}
      {invite.opening && invite.questionBank ? (
        <>
          <ReviewForm
            accepted={invite.accepted}
            locked={invite.interviewId !== null}
            opening={invite.opening}
            questionBank={invite.questionBank}
            sent={sent}
            userId={userId}
          />
          <Section id="website" title="What the website says">
            <p className="max-w-3xl whitespace-pre-wrap">
              {invite.websiteSummary ??
                "Roald couldn't read the website. His opening message says so."}
            </p>
          </Section>
          <Section id="findings" title="What the web search found">
            {invite.findings.length === 0 ? (
              <p className="text-muted-foreground">Nothing useful.</p>
            ) : (
              <ul className="flex max-w-3xl list-disc flex-col gap-2 pl-5">
                {invite.findings.map(({ finding, url }) => (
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
        </>
      ) : null}
    </OpsShell>
  );
};

export default InvitePage;
