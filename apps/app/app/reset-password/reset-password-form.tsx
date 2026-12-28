"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { cn } from "@repo/design-system/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { type FormState, resetPassword } from "@/app/actions/auth";
import { TEXT_LINK } from "@/components/auth-shell";
import { FormField, FormMessage } from "@/components/form-field";

const initial: FormState = { status: "idle" };

export const ResetPasswordForm = ({ token }: { readonly token: string }) => {
  const t = useTranslations("auth");
  const [state, action, pending] = useActionState(resetPassword, initial);
  const passwordError = state.errors?.newPassword;

  return (
    <form
      action={action}
      className="flex flex-col gap-5.5 lg:gap-6.5"
      noValidate
    >
      {state.errors?.form ? (
        <>
          <FormMessage tone="error">{t(state.errors.form)}</FormMessage>
          <Link className={cn(TEXT_LINK, "self-start")} href="/forgot-password">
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
      <Button
        className="mt-1.5 lg:mt-2.5"
        disabled={pending}
        size="lg"
        type="submit"
      >
        {t("reset.submit")}
      </Button>
    </form>
  );
};
