import { AmSeal } from "@repo/design-system/components/am-seal";
import { cn } from "@repo/design-system/lib/utils";
import { isLocale, loadMessages, sitePaths } from "@repo/internationalization";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { env } from "@/env";
import { Clients } from "./clients";
import { Examples } from "./examples";
import { House } from "./house";
import { Navbar } from "./navbar";
import { SignUpForm } from "./sign-up-form";
import { PinnedRing, Steps } from "./steps";
import waitingRobot from "./stills/waiting-robot.webp";
import { SECTION_TITLE, TITLE } from "./type";

interface HomeProps {
  readonly params: Promise<{ locale: string }>;
}

export const generateMetadata = async ({
  params,
}: HomeProps): Promise<Metadata> => {
  const { locale } = await params;
  if (!isLocale(locale)) {
    return {};
  }
  const t = await getTranslations({ locale, namespace: "web.meta" });

  return createMetadata({
    title: t("title"),
    description: t("description"),
    alternates: {
      canonical: sitePaths[locale],
      languages: { ...sitePaths, "x-default": sitePaths.en },
    },
  });
};

const TRAILING_SLASH = /\/$/;
// A plain string, not new URL(): CI builds without env values.
const appUrl = (path: string) =>
  `${`${env.NEXT_PUBLIC_APP_URL}`.replace(TRAILING_SLASH, "")}${path}`;

const Home = async ({ params }: HomeProps) => {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  setRequestLocale(locale);
  const { common, web } = await loadMessages(locale);
  const contactEmail = env.CONTACT_EMAIL;
  // The app has no language in its URLs: its proxy reads this one and drops it.
  const signInUrl = `${appUrl("/sign-in")}?locale=${locale}`;
  const signUp = { action: appUrl("/create-account"), locale };

  return (
    <>
      <Navbar signInUrl={signInUrl} />
      <House words={web.house} />
      <main
        className="relative z-1 font-normal huge:text-[1.4375rem]/[1.42] text-[1.125rem]/[1.42] wide:text-[1.25rem]/[1.42] zh:leading-[1.65] [&_p]:text-pretty"
        id="top"
      >
        <section
          className="relative mt-(--navbar-height) wide:block flex min-h-(--view) wide:min-h-0 flex-col bg-background wide:moving:bg-transparent px-(--gutter) pt-6.5 wide:pt-[clamp(28px,6vh,64px)] wide:pb-[clamp(44px,7vh,68px)]"
          data-house="hero"
        >
          <h1
            className={cn(
              TITLE,
              // In Chinese it breaks at its space, so its size has to fit it.
              "relative max-w-[8.6em] zh:max-w-[9em] zh:break-keep wide:zh:text-[clamp(3.5rem,5.3vw,5.75rem)]/[1.2] zh:text-[min(2.875rem,calc((100vw-2*var(--gutter))/8.1))]/[1.2] waiting:opacity-0"
            )}
            data-house="title"
          >
            {web.hero.title}
          </h1>
          <p
            className="mt-4.5 wide:mt-6.5 max-w-[27em] medium:max-w-[22em] waiting:opacity-0"
            data-house="hero-lead"
          >
            {web.hero.lead}
          </p>
          <SignUpForm {...signUp} className="waiting:opacity-0" place="hero" />
          <div
            className="wide:-translate-1/2 wide:absolute wide:top-(--hero-y,50%) wide:left-(--hero-x,73vw) wide:block flex wide:moving:hidden min-h-[280px] wide:min-h-0 wide:w-(--hero-size,32vw) flex-1 items-center justify-center py-5.5 wide:py-0 waiting:opacity-0 [&>svg]:h-auto [&>svg]:w-[min(74vw,37vh)] wide:[&>svg]:w-full [&>svg]:overflow-visible"
            data-house="hero-logo"
          >
            <AmSeal />
          </div>
        </section>
        <Clients title={web.clients.title} />
        <div
          className="relative bg-background moving:bg-transparent"
          data-house="flow"
        >
          <Examples words={web} />
          <Steps words={web} />
          <PinnedRing />
        </div>
        <section
          className="relative min-h-[max(var(--view),700px)] wide:min-h-(--view) overflow-hidden border-track border-t bg-background px-(--gutter) wide:py-[clamp(56px,11vh,120px)] pt-11"
          data-house="end"
          id="start"
        >
          <h2
            className={cn(
              SECTION_TITLE,
              "relative z-1 max-w-[8.4em] text-[2.75rem]/[1.03] wide:text-[clamp(3.25rem,5vw,5.375rem)]/[1.03]"
            )}
          >
            {web.end.title}
          </h2>
          <p className="relative z-1 mt-4.5 wide:mt-6 max-w-[21em]">
            {web.end.lead}
          </p>
          <SignUpForm
            {...signUp}
            className="relative z-1 medium:max-w-[min(440px,42vw)] wide:max-w-[min(480px,34vw)] wide:[&_button]:px-6.5"
            place="end"
          />
          <Image
            alt=""
            className="wide:absolute wide:top-0 wide:right-0 mt-6 wide:mt-0 moving:hidden h-auto wide:h-full medium:w-[54%] w-full wide:w-[62%] wide:object-contain wide:object-right mix-blend-lighten"
            sizes="(width <= 760px) 100vw, 62vw"
            src={waitingRobot}
          />
        </section>
      </main>
      <footer className="relative z-1 flex wide:flex-row flex-col justify-between gap-3 wide:gap-6 border-track border-t bg-background px-(--gutter) wide:py-8.5 pt-7 pb-9 huge:text-[1.25rem] text-[1.125rem] text-muted-foreground">
        <span>{common.brand}</span>
        <a
          className="text-foreground underline decoration-1 underline-offset-5"
          href={`mailto:${contactEmail}`}
        >
          {contactEmail}
        </a>
      </footer>
    </>
  );
};

export default Home;
