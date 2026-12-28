import { requireSession } from "@repo/auth/session";
import { joiningStore } from "@repo/interview/server";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { CodeForm } from "./code-form";

export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.joining.code");
  const meta = await getTranslations("app.meta");
  return createMetadata({
    title: t("title"),
    description: meta("description"),
  });
};

const CodePage = async () => {
  const session = await requireSession();
  if ((await joiningStore().step(session.user.id)) === "business") {
    redirect("/");
  }
  const t = await getTranslations("app.joining.code");

  return (
    <AuthShell lead={t("lead")} title={t("title")}>
      <CodeForm />
    </AuthShell>
  );
};

export default CodePage;
