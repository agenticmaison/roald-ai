import { requireSession } from "@repo/auth/session";
import { interviewStore } from "@repo/interview/server";
import { createMetadata } from "@repo/seo/metadata";
import { keys as synthesisKeys } from "@repo/synthesis/keys";
import { synthesisStore } from "@repo/synthesis/server";
import { launchOfferOpen, optionsPageData } from "@repo/synthesis/view";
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
  const latest = await store.latestSynthesis(interview.id);
  let synthesis = latest?.status === "complete" ? latest : null;
  const pendingSynthesis =
    latest && (latest.status === "queued" || latest.status === "running")
      ? latest
      : null;
  if (!synthesis && pendingSynthesis) {
    // Keep the previous completed round visible while a revision runs.
    const all = await store.listSyntheses(interview.id);
    synthesis = [...all].reverse().find((s) => s.status === "complete") ?? null;
  }
  if (!synthesis) {
    // No completed round yet (or failed): the waiting page says which.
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
