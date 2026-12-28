"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { cn } from "@repo/design-system/lib/utils";
import { type Locale, sitePaths } from "@repo/internationalization";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { type FormState, signIn } from "@/app/actions/auth";
import { TEXT_LINK } from "@/components/auth-shell";
import { FormField, FormMessage } from "@/components/form-field";

const initial: FormState = { status: "idle" };

export const SignInForm = ({
  passwordChanged,
  siteUrl,
}: {
  readonly passwordChanged: boolean;
  readonly siteUrl: string;
}) => {
  const t = useTranslations("auth");
  const locale = useLocale() as Locale;
  const [state, action, pending] = useActionState(signIn, initial);
  const error = (field: string) => {
    const key = state.errors?.[field];
    return key ? t(`errors.${key}`) : undefined;
  };

  return (
    <form
      action={action}
      className="flex flex-col gap-5.5 lg:gap-6.5"
      noValidate
    >
      {passwordChanged && state.status === "idle" ? (
        <FormMessage>{t("signIn.passwordChanged")}</FormMessage>
      ) : null}
      {state.errors?.form ? (
        <FormMessage tone="error">{t(state.errors.form)}</FormMessage>
      ) : null}
      <FormField
        autoComplete="email"
        defaultValue={state.values?.email}
        error={error("email")}
        label={t("fields.email")}
        name="email"
        required
        type="email"
      />
      <FormField
        autoComplete="current-password"
        error={error("password")}
        label={t("fields.password")}
        name="password"
        required
        type="password"
      />
      <Link
        className={cn(TEXT_LINK, "-my-3.5 self-start lg:-mt-4.5 lg:-mb-3")}
        href="/forgot-password"
      >
        {t("signIn.forgot")}
      </Link>
      <Button
        className="mt-1.5 lg:mt-2.5"
        disabled={pending}
        size="lg"
        type="submit"
      >
        {t("signIn.submit")}
      </Button>
      <p className="lg:text-[1.1875rem]">
        {t("signIn.noAccount")}{" "}
        <Link
          className={TEXT_LINK}
          href={new URL(sitePaths[locale], siteUrl).href}
        >
          {t("signIn.waitlistLink")}
        </Link>
      </p>
    </form>
  );
};
