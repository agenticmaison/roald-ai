import "server-only";
import { requireSession } from "@repo/auth/session";
import { interviewStore } from "@repo/interview/server";
import { proposalsStore } from "@repo/proposals/server";
import { redirect } from "next/navigation";

/**
 * The signed-in customer's proposals and call, or away to the step they are
 * on. Looked up by the session's user, so they are always theirs.
 */
export const myProposals = async () => {
  const { user } = await requireSession();
  const interview = await interviewStore().getInterviewForUser(user.id);
  if (!interview) {
    redirect("/");
  }
  const proposals = await proposalsStore().sent(interview.id);
  if (!proposals) {
    redirect(
      interview.status === "complete" ? "/interview/done" : "/interview"
    );
  }
  return { ...proposals, interviewId: interview.id, user };
};
