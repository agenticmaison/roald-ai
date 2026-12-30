import { requireSession } from "@repo/auth/session";
import { joiningStore } from "@repo/interview/server";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { InterestForm } from "./interest-form";

export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.joining.interest");
  const meta = await getTranslations("app.meta");
  return createMetadata({
    title: t("title"),
    description: meta("description"),
  });
};

const InterestPage = async () => {
  const session = await requireSession();
  const store = joiningStore();
  const [step, details] = await Promise.all([
    store.step(session.user.id),
    store.getCallDetails(session.user.id),
  ]);
  if (step !== "interest" || !details) {
    redirect("/");
  }
  const t = await getTranslations("app.joining.interest");

  return (
    <AuthShell invert lead={t("lead")} title={t("title")}>
      <InterestForm details={details} />
    </AuthShell>
  );
};

export default InterestPage;
