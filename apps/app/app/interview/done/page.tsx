import { requireSession } from "@repo/auth/session";
import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { interviewStore } from "@repo/interview/server";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

// Placeholder: the synthesis task builds the real waiting page.
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.interview.done");
  return createMetadata({ title: t("title"), description: t("body") });
};

const DonePage = async () => {
  const session = await requireSession();
  const interview = await interviewStore().getInterviewForUser(session.user.id);
  if (!interview) {
    redirect("/");
  }
  if (interview.status !== "complete") {
    redirect("/interview");
  }
  const t = await getTranslations("app.interview.done");

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 pt-6 pb-16">
      <span className="label-caps text-accent">{t("label")}</span>
      <DisplayHeading>{t("title")}</DisplayHeading>
      <p className="max-w-prose text-lg">{t("body")}</p>
    </main>
  );
};

export default DonePage;
