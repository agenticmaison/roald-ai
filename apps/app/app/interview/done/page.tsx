import { requireSession } from "@repo/auth/session";
import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { interviewStore } from "@repo/interview/server";
import { createMetadata } from "@repo/seo/metadata";
import { synthesisStore } from "@repo/synthesis/server";
import { isSent } from "@repo/synthesis/view";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Page } from "@/components/page";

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
  const rounds = await synthesisStore().listSyntheses(interview.id);
  if (rounds.some(isSent)) {
    redirect("/proposals");
  }
  const t = await getTranslations("app.reviewing");

  return (
    <Page className="gap-8 pt-7 pb-16 lg:pt-11" invert>
      <DisplayHeading className="max-w-5xl">{t("title")}</DisplayHeading>
      <p className="max-w-prose text-lg">{t("body")}</p>
      <p className="text-muted-foreground">{t("saved")}</p>
    </Page>
  );
};

export default ReviewPage;
