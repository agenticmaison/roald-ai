import { requireSession } from "@repo/auth/session";
import type { Locale } from "@repo/internationalization";
import { interviewStore } from "@repo/interview/server";
import { proposalsStore } from "@repo/proposals/server";
import { createMetadata } from "@repo/seo/metadata";
import { keys as synthesisKeys } from "@repo/synthesis/keys";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ProposalsView } from "@/components/proposals/view";

// The three proposals, once Sean has sent them. Signed-in, never cached.
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.proposals");
  return createMetadata({ title: t("metaTitle"), description: t("title") });
};

const ProposalsPage = async () => {
  const session = await requireSession();
  // Looked up by the signed-in user, so it is always theirs.
  const interview = await interviewStore().getInterviewForUser(session.user.id);
  if (!interview) {
    redirect("/");
  }
  const proposals = await proposalsStore().sent(interview.id);
  if (!proposals) {
    redirect(
      interview.status === "complete" ? "/interview/done" : "/interview"
    );
  }
  return (
    <ProposalsView
      {...proposals}
      book={`mailto:${synthesisKeys().CONTACT_EMAIL}`}
      locale={(await getLocale()) as Locale}
    />
  );
};

export default ProposalsPage;
