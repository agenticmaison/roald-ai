import { currentOperator, logOps, opsNotFound } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import { download } from "@/lib/download";
import { titleOf } from "@/lib/person";
import { transcriptOf } from "@/lib/transcript";

// Someone's interview as a text file. Operator only.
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
  if (!person || person.messages.length === 0) {
    return opsNotFound();
  }
  logOps(operator, "transcript_download", { subject_user_id: id });
  return download(transcriptOf(person), `${titleOf(person)} interview`, "txt");
};
