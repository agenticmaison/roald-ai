"use client";

import { Button } from "@repo/design-system/components/ui/button";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { type FormState, requestPasswordReset } from "@/app/actions/auth";
import { FormField, FormMessage } from "@/components/form-field";

const initial: FormState = { status: "idle" };

export const ForgotPasswordForm = () => {
  const t = useTranslations("auth");
  const [state, action, pending] = useActionState(
    requestPasswordReset,
    initial
  );
  const emailError = state.errors?.email;

  if (state.status === "sent") {
    return (
      <div className="flex flex-col gap-6">
        <FormMessage>{t("forgot.sent")}</FormMessage>
        <Link className="underline underline-offset-4" href="/sign-in">
          {t("forgot.back")}
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-6" noValidate>
      <p className="text-lg">{t("forgot.intro")}</p>
      {state.errors?.form ? (
        <FormMessage tone="error">{t(state.errors.form)}</FormMessage>
      ) : null}
      <FormField
        autoComplete="email"
        defaultValue={state.values?.email}
        error={emailError ? t(`errors.${emailError}`) : undefined}
        label={t("fields.email")}
        name="email"
        required
        type="email"
      />
      <Button className="self-start" disabled={pending} type="submit">
        {t("forgot.submit")}
      </Button>
      <Link className="underline underline-offset-4" href="/sign-in">
        {t("forgot.back")}
      </Link>
    </form>
  );
};
