"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { type StartState, startInterview } from "@/app/actions/interview";

const initial: StartState = { status: "idle" };

// "Start the interview". The page itself says so when another account has
// already used this business's free interview; `taken` here means it happened
// since the page was drawn.
export const StartInterviewForm = () => {
  const t = useTranslations("app");
  const [state, action, pending] = useActionState(startInterview, initial);

  return (
    <form
      action={action}
      className="mt-7 flex flex-col-reverse gap-3 lg:flex-row lg:items-center lg:gap-8"
    >
      <Button disabled={pending} size="lg" type="submit">
        {t("preparing.start")}
      </Button>
      {state.status === "idle" ? (
        <p aria-live="polite">{t("preparing.ready")}</p>
      ) : (
        <p className="text-destructive" role="alert">
          {t(state.status === "taken" ? "home.takenTitle" : "home.startError")}
        </p>
      )}
    </form>
  );
};
