import { getBusinessForOwner } from "@repo/auth/businesses";
import { requireSession } from "@repo/auth/session";
import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { interviewStore, joiningStore } from "@repo/interview/server";
import { currentOperator } from "@repo/ops/access";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Preparing } from "@/app/preparing";
import { Page } from "@/components/page";

// Signed-in pages are always rendered fresh (engineering conventions).
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.meta");
  return createMetadata({ title: t("title"), description: t("description") });
};

// Sends people to where they are. The only page of its own is the wait for
// the first questions.
const Home = async () => {
  const session = await requireSession();
  const userId = session.user.id;
  const [business, interview] = await Promise.all([
    getBusinessForOwner(userId),
    interviewStore().getInterviewForUser(userId),
  ]);
  if (interview) {
    // It goes on to the proposals once they are sent.
    redirect(
      interview.status === "complete" ? "/interview/done" : "/interview"
    );
  }
  if (!business) {
    // An operator has no interview of their own to show here.
    redirect(
      (await currentOperator())
        ? "/ops"
        : `/${await joiningStore().step(userId)}`
    );
  }
  if (await interviewStore().isHostTakenByOther(business.websiteHost, userId)) {
    const t = await getTranslations("app.home");
    return (
      <Page className="gap-6 pt-7 pb-16 lg:pt-11" column="text" invert>
        <DisplayHeading>{t("takenTitle")}</DisplayHeading>
        <p>{t("takenBody", { host: business.websiteHost ?? "" })}</p>
      </Page>
    );
  }
  // A failed preparation is ours to fix, so they still see it as under way.
  const preparation = await joiningStore().preparation(userId);
  return (
    <main className="swap-mode flex-1">
      <Preparing
        hasWebsite={business.websiteHost !== null}
        step={
          preparation && preparation.status !== "ready"
            ? preparation.step
            : null
        }
      />
    </main>
  );
};

export default Home;
