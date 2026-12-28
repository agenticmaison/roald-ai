import { requireSession } from "@repo/auth/session";
import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { interviewStore } from "@repo/interview/server";
import { createMetadata } from "@repo/seo/metadata";
import { synthesisStore } from "@repo/synthesis/server";
import { isSent, roundsView } from "@repo/synthesis/view";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Page } from "@/components/page";
import { RescopeChat } from "./rescope-chat";

// "Not right? Tell Roald": the user says what's wrong, Roald asks one
// follow-up, the answer starts the next round. Signed-in, never cached.
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.rescope");
  return createMetadata({ title: t("metaTitle"), description: t("intro") });
};

const RescopePage = async () => {
  const session = await requireSession();
  // Looked up by the signed-in user, so it is always theirs.
  const interview = await interviewStore().getInterviewForUser(session.user.id);
  if (!interview) {
    redirect("/");
  }
  const store = synthesisStore();
  const synthesis = await store.latestSynthesis(interview.id);
  if (!(synthesis && isSent(synthesis))) {
    redirect("/interview/done");
  }
  const feedback = await store.listFeedback(interview.id);
  if (!roundsView(feedback).canAsk) {
    redirect("/options");
  }
  const open = feedback.find((f) => f.afterRound === synthesis.round);
  const t = await getTranslations("app.rescope");

  return (
    <Page className="gap-8 pt-6 pb-16" column="text">
      <div className="flex flex-col gap-3">
        <span className="label-caps">{t("label")}</span>
        <DisplayHeading>{t("title")}</DisplayHeading>
        <p className="max-w-prose text-muted-foreground">{t("intro")}</p>
      </div>
      <RescopeChat
        initial={
          open
            ? { whatIsWrong: open.whatIsWrong, followUp: open.followUp }
            : null
        }
      />
    </Page>
  );
};

export default RescopePage;
