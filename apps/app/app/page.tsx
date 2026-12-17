import { Wordmark } from "@repo/design-system/components/wordmark";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

// Signed-in pages are always rendered fresh (engineering conventions).
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.meta");
  return createMetadata({ title: t("title"), description: t("description") });
};

// Placeholder. Sign-in and the session check arrive with the auth task.
const Home = async () => {
  const t = await getTranslations();

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-6 px-6">
      <h1>
        <Wordmark size="xl" />
      </h1>
      <p className="text-lg">{t("app.home.placeholder")}</p>
    </main>
  );
};

export default Home;
