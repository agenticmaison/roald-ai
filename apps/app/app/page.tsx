import { getBusinessForOwner } from "@repo/auth/businesses";
import { requireSession } from "@repo/auth/session";
import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { Button } from "@repo/design-system/components/ui/button";
import { interviewStore } from "@repo/interview/server";
import { currentOperator } from "@repo/ops/access";
import { type FormatLocale, formatHkd } from "@repo/scope/format";
import { createMetadata } from "@repo/seo/metadata";
import { synthesisStore } from "@repo/synthesis/server";
import { DEPOSIT_HKD } from "@repo/synthesis/view";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { signOut } from "@/app/actions/auth";
import { StartInterviewForm } from "@/app/start-interview-form";
import { Page } from "@/components/page";

// Signed-in pages are always rendered fresh (engineering conventions).
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.meta");
  return createMetadata({ title: t("title"), description: t("description") });
};

const resolveCompletedCta = async (
  interviewId: string,
  locale: FormatLocale,
  t: Awaited<ReturnType<typeof getTranslations<"app.home">>>
) => {
  const synth = synthesisStore();
  const [allSyntheses, choice] = await Promise.all([
    synth.listSyntheses(interviewId),
    synth.getChoice(interviewId),
  ]);
  const chosenOption = choice ? await synth.getOption(choice.optionId) : null;
  if (choice && chosenOption) {
    const deposit = formatHkd(DEPOSIT_HKD, locale);
    let note = t("depositChosenNote", {
      name: chosenOption.scope.name,
      deposit,
    });
    if (choice.paidAt) {
      note = t("depositPaidNote", { name: chosenOption.scope.name, deposit });
    } else if (choice.depositReportedAt) {
      note = t("depositReportedNote", {
        name: chosenOption.scope.name,
        deposit,
      });
    }
    return {
      primaryHref: "/proposals/deposit",
      primaryLabel: t("viewDeposit"),
      statusNote: note,
      secondaryProposalsLink: true,
    };
  }
  if (allSyntheses.some((s) => s.status === "complete")) {
    return {
      primaryHref: "/proposals",
      primaryLabel: t("viewProposals"),
      statusNote: t("proposalsReadyNote"),
      secondaryProposalsLink: false,
    };
  }
  return {
    primaryHref: "/interview/done",
    primaryLabel: t("seeProgress"),
    statusNote: t("completeNote"),
    secondaryProposalsLink: false,
  };
};

const Home = async () => {
  const session = await requireSession();
  const business = await getBusinessForOwner(session.user.id);
  // An operator has no interview of their own to show here.
  if (!business && (await currentOperator())) {
    redirect("/ops");
  }
  const [t, locale] = await Promise.all([
    getTranslations("app.home"),
    getLocale(),
  ]);
  const store = interviewStore();
  const interview = await store.getInterviewForUser(session.user.id);
  const taken =
    !interview && business
      ? await store.isHostTakenByOther(business.websiteHost, session.user.id)
      : false;

  const cta =
    interview?.status === "complete"
      ? await resolveCompletedCta(interview.id, locale as FormatLocale, t)
      : {
          primaryHref: "/interview",
          primaryLabel: t("continue"),
          statusNote: t("continueNote"),
          secondaryProposalsLink: false,
        };

  return (
    <Page className="gap-10 pt-6 pb-16" column="text">
      <div className="flex flex-col gap-3">
        <p className="label-caps">{t("business")}</p>
        <DisplayHeading>{business?.name ?? t("title")}</DisplayHeading>
      </div>
      {interview ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href={cta.primaryHref}>{cta.primaryLabel}</Link>
            </Button>
            {cta.secondaryProposalsLink ? (
              <Button asChild size="lg" variant="outline">
                <Link href="/proposals">{t("viewProposals")}</Link>
              </Button>
            ) : null}
          </div>
          <p className="text-muted-foreground">{cta.statusNote}</p>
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
