"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { Input } from "@repo/design-system/components/ui/input";
import { Label } from "@repo/design-system/components/ui/label";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import type { InviteState } from "@/lib/invite";
import { requestInvite } from "./actions";

const initialState: InviteState = { status: "idle" };

export const InviteForm = () => {
  const t = useTranslations("web.invite");
  const locale = useLocale();
  const [state, action, pending] = useActionState(requestInvite, initialState);
  const [email, setEmail] = useState("");
  const thanks = useRef<HTMLOutputElement>(null);
  const inputId = useId();
  const messageId = useId();
  const privacyId = useId();

  useEffect(() => {
    if (state.status === "success") {
      thanks.current?.focus();
    }
  }, [state.status]);

  if (state.status === "success") {
    return (
      <output
        className="flex flex-col gap-2 border-foreground border-l-2 py-1 pl-5"
        ref={thanks}
        tabIndex={-1}
      >
        <p className="font-semibold text-xl">{t("successTitle")}</p>
        <p>{t("successBody")}</p>
      </output>
    );
  }

  const problem =
    state.status === "invalid" || state.status === "error"
      ? t(state.status)
      : null;

  return (
    <form action={action} className="flex max-w-xl flex-col gap-3">
      <input name="locale" type="hidden" value={locale} />
      <Label htmlFor={inputId}>{t("label")}</Label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          aria-describedby={problem ? `${messageId} ${privacyId}` : privacyId}
          aria-invalid={state.status === "invalid" ? true : undefined}
          autoComplete="email"
          className="h-12 sm:flex-1"
          id={inputId}
          inputMode="email"
          maxLength={254}
          name="email"
          onChange={(event) => setEmail(event.target.value)}
          required
          spellCheck={false}
          type="email"
          value={email}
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
