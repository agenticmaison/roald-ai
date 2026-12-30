import { getSession } from "@repo/auth/session";
import { pendingSignUpEmail } from "@repo/auth/sign-up";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { ConfirmForm } from "./confirm-form";

export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("auth.confirm");
  const meta = await getTranslations("app.meta");
  return createMetadata({
    title: t("title"),
    description: meta("description"),
  });
};

const ConfirmPage = async () => {
  const [session, email] = await Promise.all([
    getSession(),
    pendingSignUpEmail(),
  ]);
  if (session?.user.emailVerified) {
    redirect("/");
  }
  if (!email) {
    redirect("/create-account");
  }
  const t = await getTranslations("auth.confirm");

  return (
    <AuthShell lead={t("lead", { email })} title={t("title")}>
      <ConfirmForm />
    </AuthShell>
  );
};

export default ConfirmPage;
