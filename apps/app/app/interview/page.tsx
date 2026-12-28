import { getBusinessForOwner } from "@repo/auth/businesses";
import { requireSession } from "@repo/auth/session";
import { interviewState } from "@repo/interview/routes";
import { interviewModel, interviewStore } from "@repo/interview/server";
import { RECAP_GAP_MS, updateRecord } from "@repo/interview/turn";
import { createMetadata } from "@repo/seo/metadata";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getTranslations } from "next-intl/server";
import { InterviewChat } from "./interview-chat";

// Signed-in, never cached (engineering conventions).
export const dynamic = "force-dynamic";
// A background record update may run in after() (120 s timeout + one retry + DB save).
export const maxDuration = 300;

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("app.interview");
  return createMetadata({ title: t("metaTitle"), description: t("metaTitle") });
};

const InterviewPage = async () => {
  const session = await requireSession();
  const store = interviewStore();
  // Looked up by the signed-in user, so it is always theirs.
  const interview = await store.getInterviewForUser(session.user.id);
  if (!interview) {
    redirect("/");
  }
  if (interview.status === "complete") {
    redirect("/interview/done");
  }
  const business = await getBusinessForOwner(session.user.id);
  const t = await getTranslations("app.interview");
  const state = await interviewState(interview, store);

  // A record update that failed earlier is retried when the user comes back.
  if (!(state.recordCurrent || state.replying)) {
    after(updateRecord(interview.id, { store, model: interviewModel }));
  }

  const last = state.messages.at(-1);
  const recapDue =
    interview.status === "in_progress" &&
    last?.role === "roald" &&
    Date.now() - interview.lastActiveAt.getTime() > RECAP_GAP_MS;

  return (
    <main className="flex h-[calc(100dvh-var(--navbar-height))] w-full flex-col overflow-hidden">
      <div className="shrink-0 border-border border-b">
        <div className="mx-auto flex w-full max-w-3xl items-baseline justify-between gap-4 px-5 py-3 sm:px-8">
          <h1 className="text-foreground text-sm">
            {business?.name ?? t("title")}
          </h1>
          <p className="hidden text-muted-foreground text-xs sm:block">
            {t("savedNote")}
          </p>
        </div>
      </div>
      <InterviewChat initial={state} recapDue={recapDue} />
    </main>
  );
};

export default InterviewPage;
