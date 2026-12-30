import { getSession } from "@repo/auth/session";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { CreateAccountForm } from "./create-account-form";

export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("auth.signUp");
  const meta = await getTranslations("app.meta");
  return createMetadata({
    title: t("title"),
    description: meta("description"),
  });
};

const CreateAccountPage = async () => {
  const session = await getSession();
  if (session?.user.emailVerified) {
    redirect("/");
  }
  const t = await getTranslations("auth.signUp");

  return (
    <AuthShell lead={t("lead")} title={t("title")}>
      <CreateAccountForm />
    </AuthShell>
  );
};

export default CreateAccountPage;
