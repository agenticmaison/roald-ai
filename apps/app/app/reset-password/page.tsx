import { Button } from "@repo/design-system/components/ui/button";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { FormMessage } from "@/components/form-field";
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

  return (
    <AuthShell title={t("title")}>
      {token && !error ? (
        <ResetPasswordForm token={token} />
      ) : (
        <>
          <FormMessage tone="error">{t("invalid")}</FormMessage>
          <Button asChild className="self-start">
            <Link href="/forgot-password">{t("requestNew")}</Link>
          </Button>
        </>
      )}
    </AuthShell>
  );
};

export default ResetPasswordPage;
