import { getBusinessForOwner } from "@repo/auth/businesses";
import { requireSession } from "@repo/auth/session";
import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { Button } from "@repo/design-system/components/ui/button";
import { interviewStore } from "@repo/interview/server";
import { currentOperator } from "@repo/ops/access";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { signOut } from "@/app/actions/auth";
import { StartInterviewForm } from "@/app/start-interview-form";
import { Page } from "@/components/page";

// Signed-in pages are always rendered fresh (engineering conventions).
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.meta");
  return createMetadata({ title: t("title"), description: t("description") });
};

const Home = async () => {
  const session = await requireSession();
  const business = await getBusinessForOwner(session.user.id);
  // An operator has no interview of their own to show here.
  if (!business && (await currentOperator())) {
    redirect("/ops");
  }
  const t = await getTranslations("app.home");
  const store = interviewStore();
  const interview = await store.getInterviewForUser(session.user.id);
  const taken =
    !interview && business
      ? await store.isHostTakenByOther(business.websiteHost, session.user.id)
      : false;

  return (
    <Page className="gap-10 pt-6 pb-16" column="text">
      <div className="flex flex-col gap-3">
        <p className="label-caps">{t("business")}</p>
        <DisplayHeading>{business?.name ?? t("title")}</DisplayHeading>
      </div>
      {interview ? (
        <div className="flex flex-col gap-3">
          <Button asChild className="self-start" size="lg">
            <Link
              href={
                interview.status === "complete"
                  ? "/interview/done"
                  : "/interview"
              }
            >
              {interview.status === "complete"
                ? t("seeProgress")
                : t("continue")}
            </Link>
          </Button>
          <p className="text-muted-foreground">
            {interview.status === "complete"
              ? t("completeNote")
              : t("continueNote")}
          </p>
        </div>
      ) : (
        <StartInterviewForm host={business?.websiteHost ?? ""} taken={taken} />
      )}
      <form action={signOut}>
        <Button type="submit" variant="outline">
          {t("signOut")}
        </Button>
      </form>
    </Page>
  );
};

export default Home;
