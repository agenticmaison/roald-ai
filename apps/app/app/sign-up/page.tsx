import { getSession } from "@repo/auth/session";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { SignUpForm } from "./sign-up-form";

export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("auth.signUp");
  return createMetadata({ title: t("title"), description: t("intro") });
};

const SignUpPage = async () => {
  const session = await getSession();
  if (session?.user.emailVerified) {
    redirect("/");
  }
  const t = await getTranslations("auth.signUp");

  return (
    <AuthShell title={t("title")}>
      <SignUpForm />
    </AuthShell>
  );
};

export default SignUpPage;
