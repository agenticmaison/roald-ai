import { Wordmark } from "@repo/design-system/components/wordmark";
import { isLocale } from "@repo/internationalization";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

interface HomeProps {
  readonly params: Promise<{ locale: string }>;
}

export const generateMetadata = async ({
  params,
}: HomeProps): Promise<Metadata> => {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "web.meta" });

  return createMetadata({ title: t("title"), description: t("description") });
};

// Placeholder. The public page is built in its own task.
const Home = async ({ params }: HomeProps) => {
  const { locale } = await params;
  if (isLocale(locale)) {
    setRequestLocale(locale);
  }
  const t = await getTranslations("common");

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-6 px-6">
      <h1>
        <Wordmark size="xl" />
      </h1>
      <p className="text-lg">{t("tagline")}</p>
    </main>
  );
};

export default Home;
