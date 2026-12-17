import { getSession } from "@repo/auth/session";
import { Button } from "@repo/design-system/components/ui/button";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { ResendForm } from "@/components/resend-form";

export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("auth.verify");
  return createMetadata({ title: t("title"), description: t("checkBody") });
};

interface VerifyEmailPageProperties {
  // Better Auth adds ?error=INVALID_TOKEN (or TOKEN_EXPIRED, ...) when a link fails.
  readonly searchParams: Promise<{ error?: string }>;
}

// Where the email link lands (through /api/auth/verify-email), and where
// requireSession sends a signed-in user whose address isn't confirmed.
const VerifyEmailPage = async ({ searchParams }: VerifyEmailPageProperties) => {
  const { error } = await searchParams;
  const session = await getSession();
  const t = await getTranslations("auth.verify");

  if (session?.user.emailVerified && !error) {
    return (
      <AuthShell title={t("verifiedTitle")}>
        <p className="text-lg">{t("verifiedBody")}</p>
        <Button asChild className="self-start">
          <Link href="/">{t("continue")}</Link>
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={error ? t("failedTitle") : t("title")}>
      <p className="text-lg">{error ? t("failedBody") : t("checkBody")}</p>
      <ResendForm email={session?.user.email} label={t("resendSubmit")} />
      <Link className="underline underline-offset-4" href="/sign-in">
        {t("backToSignIn")}
      </Link>
    </AuthShell>
  );
};

export default VerifyEmailPage;
