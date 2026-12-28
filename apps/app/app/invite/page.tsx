import { inviteEmail } from "@repo/auth/invites";
import { getPool } from "@repo/database";
import { Button } from "@repo/design-system/components/ui/button";
import { createMetadata } from "@repo/seo/metadata";
import { keys as synthesisKeys } from "@repo/synthesis/keys";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { InviteForm } from "./invite-form";

// Where the invitation email leads: set a password and go in. The link is
// used up by setting the password, not by opening it.
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("auth.invite");
  const meta = await getTranslations("app.meta");
  return createMetadata({
    title: t("title"),
    description: meta("description"),
  });
};

interface InvitePageProperties {
  readonly searchParams: Promise<{ token?: string | string[] }>;
}

const InvitePage = async ({ searchParams }: InvitePageProperties) => {
  const { token } = await searchParams;
  const t = await getTranslations("auth.invite");
  const email =
    typeof token === "string" ? await inviteEmail(getPool(), token) : null;

  if (!email) {
    return (
      <AuthShell invert title={t("invalidTitle")}>
        <p className="text-pretty text-[1.1875rem] lg:text-lg">
          {t("invalidBody", { email: synthesisKeys().CONTACT_EMAIL })}
        </p>
        <Button asChild className="mt-7.5 lg:mt-9" size="lg">
          <Link href="/sign-in">{t("signIn")}</Link>
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell lead={t("intro", { email })} title={t("title")}>
      <InviteForm email={email} token={token as string} />
    </AuthShell>
  );
};

export default InvitePage;
