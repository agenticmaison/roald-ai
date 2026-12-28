import { getSession } from "@repo/auth/session";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { env } from "@/env";
import { SignInForm } from "./sign-in-form";

export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("auth.signIn");
  const meta = await getTranslations("app.meta");
  return createMetadata({
    title: t("title"),
    description: meta("description"),
  });
};

interface SignInPageProperties {
  readonly searchParams: Promise<{ reset?: string }>;
}

const SignInPage = async ({ searchParams }: SignInPageProperties) => {
  const session = await getSession();
  if (session?.user.emailVerified) {
    redirect("/");
  }
  const { reset } = await searchParams;
  const t = await getTranslations("auth.signIn");

  return (
    <AuthShell lead={t("lead")} title={t("title")}>
      <SignInForm
        passwordChanged={reset === "1"}
        siteUrl={env.NEXT_PUBLIC_WEB_URL}
      />
    </AuthShell>
  );
};

export default SignInPage;
