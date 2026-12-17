import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { Button } from "@repo/design-system/components/ui/button";
import { Wordmark } from "@repo/design-system/components/wordmark";
import { isLocale } from "@repo/internationalization";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { env } from "@/env";
import { InviteForm } from "./invite-form";
import { LanguageSwitch } from "./language-switch";

interface HomeProps {
  readonly params: Promise<{ locale: string }>;
}

const paths = { en: "/", "zh-Hant": "/zh-Hant" } as const;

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
      canonical: paths[locale],
      languages: { ...paths, "x-default": paths.en },
    },
    openGraph: { locale: locale === "en" ? "en_HK" : "zh_HK" },
  });
};

const steps = [
  "interview",
  "options",
  "deposit",
  "files",
  "review",
  "balance",
  "build",
  "trial",
  "live",
] as const;

const facts = ["chat", "length", "language", "resume"] as const;

const Section = ({
  id,
  title,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly children: ReactNode;
}) => (
  <section
    aria-labelledby={`${id}-title`}
    className="grid gap-6 border-foreground border-t pt-6 lg:grid-cols-12 lg:gap-10"
    id={id}
  >
    <DisplayHeading
      as="h2"
      className="lg:col-span-4"
      id={`${id}-title`}
      size="section"
    >
      {title}
    </DisplayHeading>
    <div className="flex flex-col gap-6 lg:col-span-8">{children}</div>
  </section>
);

const Home = async ({ params }: HomeProps) => {
  const { locale } = await params;
  if (!isLocale(locale)) {
    notFound();
  }
  setRequestLocale(locale);
  const t = await getTranslations("web");
  const contactEmail = env.CONTACT_EMAIL;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col px-5 sm:px-8">
      <header className="flex items-center justify-between gap-6 py-5">
        <Wordmark size="md" />
        <LanguageSwitch />
      </header>

      <main className="flex flex-col gap-16 pt-10 pb-20 sm:gap-24 sm:pt-16">
        <section aria-labelledby="hero-title" className="flex flex-col gap-8">
          <DisplayHeading className="max-w-5xl" id="hero-title">
            {t("hero.title")}
          </DisplayHeading>
          <p className="max-w-2xl text-xl">
            {t.rich("hero.intro", {
              roald: (chunks) => (
                <span className="font-medium text-accent">{chunks}</span>
              ),
            })}
          </p>
          <div className="flex flex-col gap-2">
            <h2 className="label-caps text-muted-foreground">
              {t("hero.factsLabel")}
            </h2>
            <ul className="flex flex-wrap gap-x-6 gap-y-1">
              {facts.map((fact) => (
                <li className="label-caps" key={fact}>
                  {t(`hero.facts.${fact}`)}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <Button asChild>
              <a href="#invite">{t("hero.cta")}</a>
            </Button>
          </div>
        </section>

        <Section id="steps" title={t("steps.title")}>
          <ol className="grid gap-x-8 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
            {steps.map((step, index) => (
              <li
                className="flex flex-col gap-2 border-border border-t pt-4"
                key={step}
              >
                <span className="label-caps text-muted-foreground tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3 className="font-semibold text-lg">
                  {t(`steps.${step}.title`)}
                </h3>
                <p>{t(`steps.${step}.body`)}</p>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="price" title={t("price.title")}>
          <p className="label-caps">{t("price.label")}</p>
          <div className="flex flex-col gap-1">
            <p className="label-caps text-muted-foreground">
              {t("price.upTo")}
            </p>
            <DisplayHeading as="p" size="figure">
              {t("price.figure")}
            </DisplayHeading>
          </div>
          <p className="max-w-prose">{t("price.body")}</p>
          <p className="max-w-prose text-muted-foreground">{t("price.note")}</p>
        </Section>

        <Section id="invite" title={t("invite.title")}>
          <p className="max-w-prose">{t("invite.body")}</p>
          <InviteForm />
        </Section>

        <Section id="contact" title={t("contact.title")}>
          <p className="max-w-prose">{t("contact.body")}</p>
          <p>
            <a
              className="inline-flex min-h-11 items-center break-all text-xl underline decoration-1 underline-offset-4 hover:decoration-2 sm:text-2xl"
              href={`mailto:${contactEmail}`}
            >
              {contactEmail}
            </a>
          </p>
        </Section>
      </main>
    </div>
  );
};

export default Home;
