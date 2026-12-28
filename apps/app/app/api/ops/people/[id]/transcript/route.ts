import { currentOperator, logOps, opsNotFound } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import { transcriptName, transcriptOf } from "@/lib/transcript";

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
  return new Response(transcriptOf(person), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${transcriptName(person)}"`,
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
};
