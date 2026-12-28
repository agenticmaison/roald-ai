import { getBusinessForOwner } from "@repo/auth/businesses";
import { requireSession } from "@repo/auth/session";
import { interviewStore } from "@repo/interview/server";
import { createMetadata } from "@repo/seo/metadata";
import {
  paymentDetailsFromEnv,
  keys as synthesisKeys,
} from "@repo/synthesis/keys";
import { synthesisStore } from "@repo/synthesis/server";
import {
  DEPOSIT_HKD,
  invoiceNumberOf,
  launchOfferOpen,
  toOptionView,
} from "@repo/synthesis/view";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DepositView } from "./deposit-view";

// The deposit invoice & transfer instructions page. Signed-in, never cached.
export const dynamic = "force-dynamic";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.deposit");
  return createMetadata({
    title: t("metaTitle"),
    description: t("metaDescription"),
  });
};

const DepositPage = async () => {
  const session = await requireSession();
  const interview = await interviewStore().getInterviewForUser(session.user.id);
  if (!interview) {
    redirect("/");
  }
  if (interview.status !== "complete") {
    redirect("/interview");
  }

  const store = synthesisStore();
  const choice = await store.getChoice(interview.id);
  if (!choice) {
    redirect("/proposals");
  }

  const [optionRecord, business] = await Promise.all([
    store.getOption(choice.optionId),
    getBusinessForOwner(session.user.id),
  ]);
  if (!optionRecord) {
    redirect("/proposals");
  }

  const option = toOptionView(optionRecord);
  const launchOffer = launchOfferOpen();
  const buildPriceHkd = launchOffer ? option.launchPrice : option.originalPrice;

  return (
    <DepositView
      buildPriceHkd={buildPriceHkd}
      businessName={business?.name ?? interview.websiteHost ?? ""}
      chosenAt={choice.chosenAt.toISOString()}
      contactEmail={synthesisKeys().CONTACT_EMAIL}
      deliveryDate={option.scope.deliveryDate}
      depositHkd={DEPOSIT_HKD}
      depositPayerPhone={choice.depositPayerPhone}
      depositReferenceNote={choice.depositReferenceNote}
      depositReportedAt={choice.depositReportedAt?.toISOString() ?? null}
      includedMonths={option.includedMonths}
      invoiceNumber={invoiceNumberOf(choice.id)}
      paid={choice.paidAt !== null}
      payment={paymentDetailsFromEnv()}
      proposalName={option.name}
      trialDays={option.scope.trial.days}
      userEmail={session.user.email}
    />
  );
};

export default DepositPage;
