import { isApproved } from "@repo/auth/approval";
import { getSession } from "@repo/auth/session";
import { Button } from "@repo/design-system/components/ui/button";
import { createMetadata } from "@repo/seo/metadata";
import { keys as synthesisKeys } from "@repo/synthesis/keys";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { signOut } from "@/app/actions/auth";
import { AuthShell } from "@/components/auth-shell";

// Where requireSession sends a verified user whose account an operator
// hasn't approved yet (/ops/sign-ups). Signed-in, never cached.
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("auth.pending");
  return createMetadata({ title: t("title"), description: t("body") });
};

const PendingPage = async () => {
  const session = await getSession();
  if (!session) {
    redirect("/sign-in");
  }
  if (!session.user.emailVerified) {
    redirect("/verify-email");
  }
  if (await isApproved(session.user.id)) {
    redirect("/");
  }
  const t = await getTranslations("auth.pending");

  return (
    <AuthShell title={t("title")}>
      <p className="text-lg">{t("body")}</p>
      <p>{t("contact", { email: synthesisKeys().CONTACT_EMAIL })}</p>
      <form action={signOut}>
        <Button type="submit" variant="outline">
          {t("signOut")}
        </Button>
      </form>
    </AuthShell>
  );
};

export default PendingPage;
