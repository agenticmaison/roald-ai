import { requireSession } from "@repo/auth/session";
import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { interviewStore } from "@repo/interview/server";
import { createMetadata } from "@repo/seo/metadata";
import { keys as synthesisKeys } from "@repo/synthesis/keys";
import { synthesisStore } from "@repo/synthesis/server";
import { launchOfferOpen, optionsPageData } from "@repo/synthesis/view";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Page } from "@/components/page";
import { OptionsView } from "./options-view";

// The options page (screen 4): three options on the left, the selected
// option's scope on the right (below on a phone). Roald's pick is selected
// when the page loads. Signed-in, never cached.
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.options");
  return createMetadata({ title: t("metaTitle"), description: t("intro") });
};

const OptionsPage = async () => {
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
  const synthesis = await store.latestSynthesis(interview.id);
  if (synthesis?.status !== "complete") {
    // Still working (or failed): the waiting page says which.
    redirect("/interview/done");
  }
  const [options, choice, feedback] = await Promise.all([
    store.listOptions(synthesis.id),
    store.getChoice(interview.id),
    store.listFeedback(interview.id),
  ]);
  const data = optionsPageData({
    synthesis,
    options,
    choice,
    feedback,
    launchOffer: launchOfferOpen(),
    contactEmail: synthesisKeys().CONTACT_EMAIL,
  });
  const t = await getTranslations("app.options");

  return (
    <Page className="gap-8 pt-6 pb-16">
      <div className="flex flex-col gap-3">
        <span className="label-caps">
          {data.round > 1 ? t("labelRound", { round: data.round }) : t("label")}
        </span>
        <DisplayHeading>
          {data.rescope && data.options.length !== 3
            ? t("titleFewer", { count: data.options.length })
            : t("title")}
        </DisplayHeading>
        <p className="max-w-prose text-muted-foreground">{t("intro")}</p>
      </div>
      <OptionsView data={data} />
    </Page>
  );
};

export default OptionsPage;
