import { Button } from "@repo/design-system/components/ui/button";
import { cn } from "@repo/design-system/lib/utils";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AuthShell, TEXT_LINK } from "@/components/auth-shell";
import { ResetPasswordForm } from "./reset-password-form";

export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("auth.reset");
  return createMetadata({ title: t("title"), description: t("title") });
};

interface ResetPasswordPageProperties {
  // Better Auth redirects here with ?token=... or ?error=INVALID_TOKEN.
  readonly searchParams: Promise<{ error?: string; token?: string }>;
}

const ResetPasswordPage = async ({
  searchParams,
}: ResetPasswordPageProperties) => {
  const { error, token } = await searchParams;
  const t = await getTranslations("auth.reset");

  if (!token || error) {
    const signIn = await getTranslations("auth.forgot");
    return (
      <AuthShell invert title={t("invalidTitle")}>
        <p className="text-pretty text-[1.1875rem] lg:text-lg">
          {t("invalid")}
        </p>
        <Button asChild className="mt-7.5 lg:mt-9" size="lg">
          <Link href="/forgot-password">{t("requestNew")}</Link>
        </Button>
        <Link
          className={cn(TEXT_LINK, "mt-3.5 self-start lg:mt-5.5")}
          href="/sign-in"
        >
          {signIn("back")}
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell lead={t("lead")} title={t("title")}>
      <ResetPasswordForm token={token} />
    </AuthShell>
  );
};

export default ResetPasswordPage;
