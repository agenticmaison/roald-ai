import type { Locale } from "@repo/internationalization";
import { booking, keys } from "@repo/proposals/keys";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ProposalsView } from "@/components/proposals/view";
import { myProposals } from "@/lib/my-proposals";

// The three proposals, once Sean has sent them. Signed-in, never cached.
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.proposals");
  return createMetadata({ title: t("metaTitle"), description: t("title") });
};

const ProposalsPage = async () => {
  const { interviewId: _id, user: _user, ...proposals } = await myProposals();
  return (
    <ProposalsView
      {...proposals}
      book={booking() ? "/proposals/book" : `mailto:${keys().CONTACT_EMAIL}`}
      locale={(await getLocale()) as Locale}
    />
  );
};

export default ProposalsPage;
