import { Button } from "@repo/design-system/components/ui/button";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { TEXT_LINK } from "@/components/auth-shell";
import { ProgressRing } from "@/components/progress-ring";
import { Story, StoryItem } from "@/components/story";
import { myProposals } from "@/lib/my-proposals";
import { BookedAt } from "./booked-at";

// Right after they book, or change the time. Signed-in, never cached.
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.proposals");
  return createMetadata({ title: t("booked"), description: t("callMore") });
};

const BookedPage = async () => {
  const { call, timeZone } = await myProposals();
  if (!call || call.startsAt < new Date()) {
    redirect("/proposals");
  }
  const t = await getTranslations("app.proposals");
  const steps = ["email", "call", ...(call.saved ? ["saved"] : [])];
  return (
    <main className="swap-mode flex-1">
      <Story
        lead={<BookedAt call={call} timeZone={timeZone} />}
        list={steps.map((step, index) => (
          <StoryItem key={step} number={index + 1}>
            {t(`bookedSteps.${step}`)}
          </StoryItem>
        ))}
        ring={
          <ProgressRing className="size-74" label={t("booked")} lit={100} />
        }
        title={t("booked")}
      >
        <div className="mt-6.5 flex flex-col items-start gap-2 lg:mt-7 lg:flex-row lg:items-center lg:gap-8">
          <Button asChild className="max-lg:w-full" size="lg">
            <Link href="/proposals">{t("seeProposals")}</Link>
          </Button>
          <Link
            className={TEXT_LINK}
            href={`/proposals/book?change=${encodeURIComponent(call.bookingUid)}`}
          >
            {t("changeTime")}
          </Link>
        </div>
      </Story>
    </main>
  );
};

export default BookedPage;
