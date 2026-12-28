import { requireSession } from "@repo/auth/session";
import { interviewStore } from "@repo/interview/server";
import { createMetadata } from "@repo/seo/metadata";
import { synthesisStore } from "@repo/synthesis/server";
import { isSent } from "@repo/synthesis/view";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { givenAnswers } from "@/lib/answers";
import { ReviewStory } from "../review-story";

// After the interview: we review the answers, and Sean sends the proposals.
// Until then the page says nothing about how far they are. Never cached.
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.reviewing");
  return createMetadata({ title: t("metaTitle"), description: t("body") });
};

const ReviewPage = async () => {
  const session = await requireSession();
  // Looked up by the signed-in user, so it is always theirs.
  const interview = await interviewStore().getInterviewForUser(session.user.id);
  if (!interview) {
    redirect("/");
  }
  if (interview.status !== "complete") {
    redirect("/interview");
  }
  const [rounds, messages] = await Promise.all([
    synthesisStore().listSyntheses(interview.id),
    interviewStore().listMessages(interview.id),
  ]);
  if (rounds.some(isSent)) {
    redirect("/proposals");
  }

  return (
    <main className="swap-mode flex-1">
      <ReviewStory answers={givenAnswers(messages)} />
    </main>
  );
};

export default ReviewPage;
