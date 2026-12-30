"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { cn } from "@repo/design-system/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { type FormState, requestPasswordReset } from "@/app/actions/auth";
import { AuthShell, TEXT_LINK } from "@/components/auth-shell";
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
      <AuthShell invert title={t("forgot.sentTitle")}>
        <output className="block text-pretty text-[1.1875rem] lg:text-lg">
          {t("forgot.sent")}
        </output>
        <Button asChild className="mt-7.5 lg:mt-9" size="lg">
          <Link href="/sign-in">{t("forgot.back")}</Link>
        </Button>
        <p className="mt-3.5 lg:mt-5.5 lg:text-[1.1875rem]">
          {t("forgot.nothing")} {/* A full load, so the form starts again. */}
          <a className={TEXT_LINK} href="/forgot-password">
            {t("forgot.again")}
          </a>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell lead={t("forgot.intro")} title={t("forgot.title")}>
      <form
        action={action}
        className="flex flex-col gap-5.5 lg:gap-6.5"
        noValidate
      >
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
        <Button
          className="mt-1.5 lg:mt-2.5"
          disabled={pending}
          size="lg"
          type="submit"
        >
          {t("forgot.submit")}
        </Button>
        <Link
          className={cn(TEXT_LINK, "-mt-1.5 self-start lg:text-[1.1875rem]")}
          href="/sign-in"
        >
          {t("forgot.back")}
        </Link>
      </form>
    </AuthShell>
  );
};
