import { getBusinessForOwner } from "@repo/auth/businesses";
import { requireSession } from "@repo/auth/session";
import { joiningStore } from "@repo/interview/server";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { BusinessForm } from "./business-form";

// The kick after the response may prepare the questions in this function.
export const maxDuration = 300;
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.joining.business");
  const meta = await getTranslations("app.meta");
  return createMetadata({
    title: t("title"),
    description: meta("description"),
  });
};

const BusinessPage = async () => {
  const session = await requireSession();
  const [business, step] = await Promise.all([
    getBusinessForOwner(session.user.id),
    joiningStore().step(session.user.id),
  ]);
  if (business || step !== "business") {
    redirect("/");
  }
  const t = await getTranslations("app.joining.business");

  return (
    <AuthShell lead={t("lead")} title={t("title")}>
      <BusinessForm />
    </AuthShell>
  );
};

export default BusinessPage;
