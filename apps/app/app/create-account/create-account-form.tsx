"use client";

import { Button } from "@repo/design-system/components/ui/button";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { createAccount } from "@/app/actions/joining";
import { FORM, TEXT_LINK } from "@/components/auth-shell";
import { FormField, FormMessage } from "@/components/form-field";
import { useFormAction } from "@/lib/use-form-action";

// The public site sends the address someone typed there, after the #.
const useEmailFromSite = () => {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const { hash, pathname } = window.location;
    const email = new URLSearchParams(hash.slice(1)).get("email");
    if (email && input.current) {
      input.current.value = email;
      window.history.replaceState(null, "", pathname);
    }
  }, []);
  return input;
};

export const CreateAccountForm = () => {
  const t = useTranslations("auth");
  const email = useEmailFromSite();
  const [state, onSubmit, pending] = useFormAction(createAccount, {
    status: "idle",
  });
  const error = (field: string) => {
    const key = state.errors?.[field];
    return key ? t(`errors.${key}`) : undefined;
  };

  return (
    <form className={FORM} noValidate onSubmit={onSubmit}>
      {state.errors?.form ? (
        <FormMessage tone="error">{error("form") as string}</FormMessage>
      ) : null}
      <FormField
        autoComplete="email"
        error={error("email")}
        label={t("fields.email")}
        name="email"
        placeholder={t("signUp.emailPlaceholder")}
        ref={email}
        required
        type="email"
      />
      <FormField
        autoComplete="new-password"
        error={error("password")}
        hint={t("fields.passwordHint")}
        label={t("fields.password")}
        name="password"
        required
        type="password"
      />
      <Button
        className="mt-1.5 lg:mt-2.5"
        disabled={pending}
        size="lg"
        type="submit"
      >
        {t("signUp.submit")}
      </Button>
      <p className="lg:text-[1.1875rem]">
        {t("signUp.haveAccount")}{" "}
        <Link className={TEXT_LINK} href="/sign-in">
          {t("signUp.signIn")}
        </Link>
      </p>
    </form>
  );
};
