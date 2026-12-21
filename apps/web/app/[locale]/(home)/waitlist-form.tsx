"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { Input } from "@repo/design-system/components/ui/input";
import { Label } from "@repo/design-system/components/ui/label";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, useId } from "react";
import type { JoinState } from "@/lib/waitlist";
import { joinWaitlist } from "./actions";

const notJoined: JoinState = { status: "idle", email: "" };

// The hero's one action: an email field and "Join waitlist". Submitting
// redirects to /[locale]/waitlist.
export const WaitlistForm = () => {
  const t = useTranslations("web.waitlist");
  const locale = useLocale();
  const [state, action, pending] = useActionState(joinWaitlist, notJoined);
  const inputId = useId();
  const messageId = useId();
  const privacyId = useId();

  const problem =
    state.status === "invalid" || state.status === "error"
      ? t(state.status)
      : null;

  return (
    <form action={action} className="flex max-w-xl flex-col gap-3">
      <input name="locale" type="hidden" value={locale} />
      <Label className="sr-only" htmlFor={inputId}>
        {t("label")}
      </Label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          aria-describedby={problem ? `${messageId} ${privacyId}` : privacyId}
          aria-invalid={state.status === "invalid" ? true : undefined}
          autoComplete="email"
          className="h-12 sm:flex-1"
          defaultValue={state.email}
          id={inputId}
          inputMode="email"
          maxLength={254}
          name="email"
          placeholder={t("placeholder")}
          required
          spellCheck={false}
          type="email"
        />
        <Button disabled={pending} type="submit">
          {pending ? t("pending") : t("submit")}
        </Button>
      </div>
      <p aria-live="polite" className="font-medium text-accent" id={messageId}>
        {problem}
      </p>
      <p className="text-muted-foreground text-sm" id={privacyId}>
        {t("privacy")}
      </p>
    </form>
  );
};
