"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { type Locale, sitePaths } from "@repo/internationalization";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useActionState } from "react";
import { type FormState, signIn } from "@/app/actions/auth";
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
    <form action={action} className="flex flex-col gap-6" noValidate>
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
      <Button className="self-start" disabled={pending} type="submit">
        {t("signIn.submit")}
      </Button>
      <div className="flex flex-col gap-2">
        <Link className="underline underline-offset-4" href="/forgot-password">
          {t("signIn.forgot")}
        </Link>
        <p>
          {t("signIn.noAccount")}{" "}
          <Link
            className="underline underline-offset-4"
            href={new URL(sitePaths[locale], siteUrl).href}
          >
            {t("signIn.waitlistLink")}
          </Link>
        </p>
      </div>
    </form>
  );
};
