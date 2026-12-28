import { DisplayHeading } from "@repo/design-system/public-site/display-heading";
import { isLocale } from "@repo/internationalization";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { env } from "@/env";
import { Link } from "@/i18n/navigation";
import { parseWaitlistId, WAITLIST_COOKIE } from "@/lib/waitlist";
import { Navbar } from "../(home)/navbar";
import { DetailsForm } from "./details-form";

export const dynamic = "force-dynamic";

interface WaitlistPageProps {
  readonly params: Promise<{ locale: string }>;
}

const TRAILING_SLASH = /\/$/;

export const generateMetadata = async ({
  params,
}: WaitlistPageProps): Promise<Metadata> => {
  const { locale } = await params;
  if (!isLocale(locale)) {
    return {};
  }
  const t = await getTranslations({ locale, namespace: "web.waitlist" });
  return createMetadata({
    title: t("joinedTitle"),
    description: t("joinedBody"),
    robots: { index: false, follow: false },
  });
};

const WaitlistJoinedPage = async ({ params }: WaitlistPageProps) => {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  setRequestLocale(locale);
  const t = await getTranslations("web.waitlist");
  const waitlistId = parseWaitlistId(
    (await cookies()).get(WAITLIST_COOKIE)?.value
  );
  const signInUrl = `${`${env.NEXT_PUBLIC_APP_URL}`.replace(TRAILING_SLASH, "")}/sign-in?locale=${locale}`;

  return (
    <>
      <Navbar signInUrl={signInUrl} />
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-5 pt-10 pb-20 sm:px-8 sm:pt-16">
        <section
          aria-labelledby="waitlist-title"
          className="flex flex-col gap-4"
        >
          <DisplayHeading className="max-w-4xl" id="waitlist-title">
            {t("joinedTitle")}
          </DisplayHeading>
          <p className="max-w-2xl text-xl">{t("joinedBody")}</p>
        </section>
        {waitlistId ? <DetailsForm waitlistId={waitlistId} /> : null}
        <p>
          <Link
            className="underline decoration-1 underline-offset-4 hover:decoration-2"
            href="/"
          >
            {t("backHome")}
          </Link>
        </p>
      </main>
    </>
  );
};

export default WaitlistJoinedPage;
