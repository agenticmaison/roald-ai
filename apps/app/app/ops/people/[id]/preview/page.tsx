import { requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import { OFFER_HOURS } from "@repo/proposals/content";
import { proposalsStore } from "@repo/proposals/server";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { opsMetadata } from "@/components/ops/ui";
import { ProposalsView } from "@/components/proposals/view";

// What the customer sees, in their language, or will see once the draft is
// sent. Operator only; never cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Their page");

const PreviewPage = async ({
  params,
}: {
  readonly params: Promise<{ id: string }>;
}) => {
  await requireOperator();
  const person = await opsStore().person((await params).id);
  const store = proposalsStore();
  const [proposals, sent] = person?.interviewId
    ? await Promise.all([
        store.get(person.interviewId),
        store.sent(person.interviewId),
      ])
    : [];
  if (!(person && proposals)) {
    notFound();
  }
  const { locale } = person;
  const { app } = await getMessages({ locale });
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{ app: { proposals: app.proposals } }}
    >
      <ProposalsView
        book={null}
        call={sent?.call}
        locale={locale}
        offerEndsAt={
          proposals.offerEndsAt ??
          new Date(Date.now() + OFFER_HOURS * 3_600_000)
        }
        shown={proposals.shown}
        timeZone={null}
      />
    </NextIntlClientProvider>
  );
};

export default PreviewPage;
