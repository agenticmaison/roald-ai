import { requireSession } from "@repo/auth/session";
import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { interviewStore } from "@repo/interview/server";
import { createMetadata } from "@repo/seo/metadata";
import { keys as synthesisKeys } from "@repo/synthesis/keys";
import { synthesisStore } from "@repo/synthesis/server";
import { statusView } from "@repo/synthesis/view";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Page } from "@/components/page";
import { WaitingSteps } from "./waiting-steps";

// The waiting page (screen 3): the steps Roald is working through, with the
// current one marked. The user can leave; they get an email when it's done.
// Signed-in, never cached.
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.waiting");
  return createMetadata({ title: t("metaTitle"), description: t("body") });
};

const WaitingPage = async () => {
  const session = await requireSession();
  // Looked up by the signed-in user, so it is always theirs.
  const interview = await interviewStore().getInterviewForUser(session.user.id);
  if (!interview) {
    redirect("/");
  }
  if (interview.status !== "complete") {
    redirect("/interview");
  }
  const store = synthesisStore();
  // Round 1 is created here if its job hasn't started yet, so there is
  // always a round to follow. Idempotent.
  const synthesis =
    (await store.latestSynthesis(interview.id)) ??
    (await store.ensureFirstRound(interview.id));
  if (synthesis.status === "complete") {
    redirect("/options");
  }
  const t = await getTranslations("app.waiting");

  return (
    <Page className="gap-8 pt-6 pb-16" column="text">
      <div className="flex flex-col gap-3">
        <span className="label-caps text-accent">
          {synthesis.round > 1
            ? t("labelRound", { round: synthesis.round })
            : t("label")}
        </span>
        <DisplayHeading>{t("title")}</DisplayHeading>
      </div>
      <WaitingSteps
        contactEmail={synthesisKeys().CONTACT_EMAIL}
        initial={statusView(synthesis)}
        synthesisId={synthesis.id}
      />
    </Page>
  );
};

export default WaitingPage;
