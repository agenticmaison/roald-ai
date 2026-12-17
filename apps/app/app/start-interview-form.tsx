"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { type StartState, startInterview } from "@/app/actions/interview";

const initial: StartState = { status: "idle" };

interface StartInterviewFormProperties {
  readonly host: string;
  readonly taken: boolean;
}

// The home page's "Start the interview" button. When another account has
// already used this business's free interview, it says so instead.
export const StartInterviewForm = ({
  host,
  taken,
}: StartInterviewFormProperties) => {
  const t = useTranslations("app.home");
  const [state, action, pending] = useActionState(startInterview, initial);

  if (taken || state.status === "taken") {
    return (
      <div className="flex flex-col gap-2 border border-foreground p-4">
        <p className="font-medium">{t("takenTitle")}</p>
        <p className="text-muted-foreground">{t("takenBody", { host })}</p>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-3">
      <Button className="self-start" disabled={pending} size="lg" type="submit">
        {pending ? t("starting") : t("start")}
      </Button>
      <p className="text-muted-foreground">{t("startNote")}</p>
      {state.status === "error" ? (
        <p className="text-foreground" role="alert">
          {t("startError")}
        </p>
      ) : null}
    </form>
  );
};
