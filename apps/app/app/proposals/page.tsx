import { requireSession } from "@repo/auth/session";
import { interviewStore } from "@repo/interview/server";
import { createMetadata } from "@repo/seo/metadata";
import { keys as synthesisKeys } from "@repo/synthesis/keys";
import { synthesisStore } from "@repo/synthesis/server";
import { isSent, launchOfferOpen, optionsPageData } from "@repo/synthesis/view";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { OptionsView } from "../options/options-view";

// The proposals page (screen 4): proposals list on the left, selected build on
// the right, and a docked resizable chat panel on desktop when chatting with
// Roald. Signed-in, never cached.
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.options");
  return createMetadata({ title: t("metaTitle"), description: t("intro") });
};

const ProposalsPage = async () => {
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
  // The last round Sean sent stays visible while a newer one is written and
  // checked.
  const rounds = await store.listSyntheses(interview.id);
  const synthesis = rounds.filter(isSent).at(-1);
  const latest = rounds.at(-1);
  const pendingSynthesis =
    latest && !isSent(latest) && latest.status !== "failed" ? latest : null;
  if (!synthesis) {
    redirect("/interview/done");
  }
  const [options, choice, feedback] = await Promise.all([
    store.listOptions(synthesis.id),
    store.getChoice(interview.id),
    store.listFeedback(interview.id),
  ]);
  const data = optionsPageData({
    synthesis,
    pendingSynthesis,
    options,
    choice,
    feedback,
    launchOffer: launchOfferOpen(),
    contactEmail: synthesisKeys().CONTACT_EMAIL,
  });
  const t = await getTranslations("app.options");
  const heading =
    data.rescope && data.options.length !== 3
      ? t("titleFewer", { count: data.options.length })
      : t("title");

  return <OptionsView data={data} heading={heading} />;
};

export default ProposalsPage;
