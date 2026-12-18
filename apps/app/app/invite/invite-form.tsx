"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { acceptInvite, type FormState } from "@/app/actions/auth";
import { FormField, FormMessage } from "@/components/form-field";

const initial: FormState = { status: "idle" };

export const InviteForm = ({
  email,
  token,
}: {
  readonly email: string;
  readonly token: string;
}) => {
  const t = useTranslations("auth");
  const [state, action, pending] = useActionState(acceptInvite, initial);
  const passwordError = state.errors?.password;

  return (
    <form action={action} className="flex flex-col gap-6" noValidate>
      <p className="break-words text-lg">{t("invite.intro", { email })}</p>
      {state.errors?.form ? (
        <FormMessage tone="error">{t(state.errors.form)}</FormMessage>
      ) : null}
      <input name="token" type="hidden" value={token} />
      {/* So a password manager saves the address with the password. */}
      <input
        autoComplete="username"
        className="hidden"
        name="email"
        readOnly
        type="email"
        value={email}
      />
      <FormField
        autoComplete="new-password"
        error={passwordError ? t(`errors.${passwordError}`) : undefined}
        hint={t("fields.passwordHint")}
        label={t("fields.password")}
        minLength={8}
        name="password"
        required
        type="password"
      />
      <Button className="self-start" disabled={pending} type="submit">
        {t("invite.submit")}
      </Button>
    </form>
  );
};
