import { getBusinessForOwner } from "@repo/auth/businesses";
import { requireSession } from "@repo/auth/session";
import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { Button } from "@repo/design-system/components/ui/button";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { signOut } from "@/app/actions/auth";

// Signed-in pages are always rendered fresh (engineering conventions).
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.meta");
  return createMetadata({ title: t("title"), description: t("description") });
};

const Home = async () => {
  const session = await requireSession();
  const business = await getBusinessForOwner(session.user.id);
  const t = await getTranslations("app.home");

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-6 pt-6 pb-16">
      <div className="flex flex-col gap-3">
        <p className="label-caps">{t("business")}</p>
        <DisplayHeading>{business?.name ?? t("title")}</DisplayHeading>
      </div>
      <div className="flex flex-col gap-3">
        {/* The interview task wires this button. */}
        <Button className="self-start" disabled size="lg" type="button">
          {t("start")}
        </Button>
        <p className="text-muted-foreground">{t("startNote")}</p>
      </div>
      <form action={signOut}>
        <Button type="submit" variant="outline">
          {t("signOut")}
        </Button>
      </form>
    </main>
  );
};

export default Home;
