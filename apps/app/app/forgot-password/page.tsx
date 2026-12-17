import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { ForgotPasswordForm } from "./forgot-password-form";

export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("auth.forgot");
  return createMetadata({ title: t("title"), description: t("intro") });
};

const ForgotPasswordPage = async () => {
  const t = await getTranslations("auth.forgot");

  return (
    <AuthShell title={t("title")}>
      <ForgotPasswordForm />
    </AuthShell>
  );
};

export default ForgotPasswordPage;
