import { logOps, requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import { dueAt, momentOf } from "@repo/ops/when";
import { proposalsStore } from "@repo/proposals/server";
import { notFound, redirect } from "next/navigation";
import { opsMetadata } from "@/components/ops/ui";
import { titleOf } from "@/lib/person";
import { Editor } from "./editor";
import { OnlyYou } from "./only-you";

// Where Sean checks and edits a draft, then sends it. Operator only; never
// cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Check the three builds");

const CheckPage = async ({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}) => {
  const operator = await requireOperator();
  const { id } = await params;
  const person = await opsStore().person(id);
  if (!person?.interviewId) {
    notFound();
  }
  const proposals = await proposalsStore().get(person.interviewId);
  if (!proposals || proposals.sentAt) {
    redirect(`/ops/people/${id}`);
  }
  logOps(operator, "view", { page: "proposals", subject_user_id: id });
  const now = new Date();
  const deadline = dueAt(person.finishedAt ?? now);

  return (
    <Editor
      business={titleOf(person)}
      customer={person.contactName ?? person.email}
      due={momentOf(deadline, now)}
      interviewId={person.interviewId}
      late={deadline < now}
      personId={id}
      shown={proposals.shown}
      version={proposals.version}
    >
      <OnlyYou notes={proposals.notes} />
    </Editor>
  );
};

export default CheckPage;
