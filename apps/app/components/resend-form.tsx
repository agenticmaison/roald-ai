"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { type FormState, resendVerification } from "@/app/actions/auth";
import { FormField, FormMessage } from "@/components/form-field";

const initial: FormState = { status: "idle" };

interface ResendFormProperties {
  /** Known address (just signed up or signed in): sent as a hidden field. */
  readonly email?: string;
  readonly label: string;
}

// Sends the verification link again. Always answers the same way, so it
// doesn't reveal whether an address has an account.
export const ResendForm = ({ email, label }: ResendFormProperties) => {
  const t = useTranslations("auth");
  const [state, action, pending] = useActionState(resendVerification, initial);
  const emailError = state.errors?.email;

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.status === "sent" ? (
        <FormMessage>{t("verify.resent")}</FormMessage>
      ) : null}
      {email ? (
        <input name="email" type="hidden" value={email} />
      ) : (
        <FormField
          autoComplete="email"
          defaultValue={state.values?.email}
          error={emailError ? t(`errors.${emailError}`) : undefined}
          label={t("fields.email")}
          name="email"
          required
          type="email"
        />
      )}
      <Button
        className="self-start"
        disabled={pending}
        type="submit"
        variant={email ? "outline" : "default"}
      >
        {label}
      </Button>
    </form>
  );
};
