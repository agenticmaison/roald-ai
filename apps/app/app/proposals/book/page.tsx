import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { cn } from "@repo/design-system/lib/utils";
import { booking, keys } from "@repo/proposals/keys";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { TEXT_LINK } from "@/components/auth-shell";
import { PAGE_WIDTH } from "@/components/page";
import { myProposals } from "@/lib/my-proposals";
import { BookBy } from "./book-by";
import { Calendar } from "./calendar";

// Choosing a time for the call, or another one, on Cal.com's calendar.
// Signed-in, never cached.
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.proposals");
  return createMetadata({ title: t("book"), description: t("endedMore") });
};

const BookPage = async ({
  searchParams,
}: {
  readonly searchParams: Promise<{ change?: string | string[] }>;
}) => {
  const [{ call, interviewId, offerEndsAt, timeZone, user }, { change }] =
    await Promise.all([myProposals(), searchParams]);
  const { link } = booking() ?? {};
  if (!link) {
    redirect("/proposals");
  }
  // The booking we know now isn't the one they came to change, so it's done.
  if (call && call.bookingUid !== change) {
    redirect("/proposals/booked");
  }
  const t = await getTranslations("app.proposals");
  const open = new Date() < offerEndsAt;
  const about = call
    ? t(call.saved ? "changeKeeps" : "changeMore")
    : t("endedMore");

  return (
    <main className="on-table flex-1 pb-10 lg:pb-14">
      <div className="on-dark">
        <div
          className={cn(
            PAGE_WIDTH,
            "flex items-start justify-between gap-8 pt-5 pb-5.5 lg:min-h-47 lg:pt-8"
          )}
        >
          <div>
            <DisplayHeading className="text-[2.5625rem]/[1.06] lg:text-[4rem]/[1.05] lg:tracking-[-0.04em]">
              {t(call ? "changeTime" : "book")}
            </DisplayHeading>
            <p className="mt-2.5 text-pretty text-muted-foreground lg:mt-3.5 lg:text-[1.3125rem]/[1.4]">
              {open && !call ? (
                <BookBy endsAt={offerEndsAt} timeZone={timeZone} />
              ) : (
                about
              )}
            </p>
          </div>
          <Link
            className={cn(TEXT_LINK, "mt-2.5 hidden shrink-0 lg:inline-flex")}
            href="/proposals"
          >
            {t("back")}
          </Link>
        </div>
      </div>
      <div className={cn(PAGE_WIDTH, "pt-5 lg:pt-10")}>
        <Calendar
          contact={keys().CONTACT_EMAIL}
          email={user.email}
          interviewId={interviewId}
          link={
            call ? `reschedule/${encodeURIComponent(call.bookingUid)}` : link
          }
          name={user.name}
        />
      </div>
    </main>
  );
};

export default BookPage;
