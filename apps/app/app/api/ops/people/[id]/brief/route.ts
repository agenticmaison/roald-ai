import { currentOperator, logOps, opsNotFound } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import { briefOf } from "@repo/proposals/brief";
import { proposalsStore } from "@repo/proposals/server";
import { givenAnswers } from "@/lib/answers";
import { download } from "@/lib/download";
import { titleOf } from "@/lib/person";

// The file Sean works on in Claude or Codex to make someone's proposals.
// Operator only.
export const dynamic = "force-dynamic";

export const GET = async (
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> => {
  const operator = await currentOperator();
  if (!operator) {
    return opsNotFound();
  }
  const { id } = await params;
  const person = await opsStore().person(id);
  const known = person?.interviewId
    ? await proposalsStore().findings(person.interviewId)
    : null;
  if (!(person && known)) {
    return opsNotFound();
  }
  logOps(operator, "brief_download", { subject_user_id: id });
  return download(
    briefOf(known, givenAnswers(person.messages)),
    `${titleOf(person)} proposals`,
    "md"
  );
};
