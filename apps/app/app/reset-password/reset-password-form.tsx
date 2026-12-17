"use client";

import { Button } from "@repo/design-system/components/ui/button";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { type FormState, resetPassword } from "@/app/actions/auth";
import { FormField, FormMessage } from "@/components/form-field";

const initial: FormState = { status: "idle" };

export const ResetPasswordForm = ({ token }: { readonly token: string }) => {
  const t = useTranslations("auth");
  const [state, action, pending] = useActionState(resetPassword, initial);
  const passwordError = state.errors?.newPassword;

  return (
    <form action={action} className="flex flex-col gap-6" noValidate>
      {state.errors?.form ? (
        <>
          <FormMessage tone="error">{t(state.errors.form)}</FormMessage>
          <Link
            className="underline underline-offset-4"
            href="/forgot-password"
          >
            {t("reset.requestNew")}
          </Link>
        </>
      ) : null}
      <input name="token" type="hidden" value={token} />
      <FormField
        autoComplete="new-password"
        error={passwordError ? t(`errors.${passwordError}`) : undefined}
        hint={t("fields.passwordHint")}
        label={t("fields.newPassword")}
        minLength={8}
        name="newPassword"
        required
        type="password"
      />
      <Button className="self-start" disabled={pending} type="submit">
        {t("reset.submit")}
      </Button>
    </form>
  );
};
