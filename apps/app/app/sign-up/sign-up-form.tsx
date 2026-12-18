"use client";

import { ROLES, STAFF_COUNTS } from "@repo/auth/sign-up-schema";
import { Button } from "@repo/design-system/components/ui/button";
import { Label } from "@repo/design-system/components/ui/label";
import {
  RadioGroup,
  RadioGroupItem,
} from "@repo/design-system/components/ui/radio-group";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { type SignUpState, signUp } from "@/app/actions/auth";
import { FieldError, FormField, FormMessage } from "@/components/form-field";
import { ResendForm } from "@/components/resend-form";

const STAFF_KEYS = {
  "1-5": "s1_5",
  "6-20": "s6_20",
  "21-50": "s21_50",
  "51-200": "s51_200",
  "200+": "s200plus",
} as const;

const initial: SignUpState = { status: "idle" };

interface ChoiceProperties {
  readonly defaultValue?: string;
  readonly error?: string;
  readonly label: string;
  readonly name: string;
  readonly onValueChange?: (value: string) => void;
  readonly options: readonly { label: string; value: string }[];
}

const Choice = ({
  defaultValue,
  error,
  label,
  name,
  onValueChange,
  options,
}: ChoiceProperties) => (
  <fieldset className="flex flex-col gap-3">
    <legend className="label-caps mb-3">{label}</legend>
    <RadioGroup
      aria-invalid={error ? true : undefined}
      className="flex flex-wrap gap-x-6 gap-y-4"
      defaultValue={defaultValue || undefined}
      name={name}
      onValueChange={onValueChange}
    >
      {options.map((option) => {
        const id = `field-${name}-${option.value}`;
        return (
          <div className="flex items-center gap-3" key={option.value}>
            <RadioGroupItem id={id} value={option.value} />
            <Label
              className="font-sans text-base normal-case tracking-normal"
              htmlFor={id}
            >
              {option.label}
            </Label>
          </div>
        );
      })}
    </RadioGroup>
    <FieldError message={error} />
  </fieldset>
);

export const SignUpForm = () => {
  const t = useTranslations("auth");
  const [state, action, pending] = useActionState(signUp, initial);
  const values = state.values ?? {};
  const [role, setRole] = useState(values.role ?? "");
  const error = (field: string) => {
    const key = state.errors?.[field];
    return key ? t(`errors.${key}`) : undefined;
  };

  if (state.status === "sent" && state.email) {
    return (
      <div className="flex flex-col gap-6">
        <h2 className="font-display text-3xl uppercase">
          {t("signUp.sentTitle")}
        </h2>
        <p className="text-lg">{t("signUp.sentBody")}</p>
        <ResendForm email={state.email} label={t("signUp.resend")} />
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-6" noValidate>
      {/* First, because the public site's one button leads here for both. */}
      <p>
        {t("signUp.haveAccount")}{" "}
        <Link
          className="font-medium underline underline-offset-4"
          href="/sign-in"
        >
          {t("signUp.signInLink")}
        </Link>
      </p>
      <p className="text-lg">{t("signUp.intro")}</p>
      {state.errors?.form ? (
        <FormMessage tone="error">{t(state.errors.form)}</FormMessage>
      ) : null}
      <FormField
        autoComplete="email"
        defaultValue={values.email}
        error={error("email")}
        label={t("fields.email")}
        name="email"
        required
        type="email"
      />
      <FormField
        autoComplete="new-password"
        error={error("password")}
        hint={t("fields.passwordHint")}
        label={t("fields.password")}
        minLength={8}
        name="password"
        required
        type="password"
      />
      <FormField
        autoComplete="organization"
        defaultValue={values.businessName}
        error={error("businessName")}
        label={t("fields.businessName")}
        name="businessName"
        required
      />
      <FormField
        autoComplete="url"
        defaultValue={values.website}
        error={error("website")}
        hint={t("fields.websiteHint")}
        inputMode="url"
        label={t("fields.website")}
        name="website"
        required
      />
      <Choice
        defaultValue={values.staffCount}
        error={error("staffCount")}
        label={t("fields.staffCount")}
        name="staffCount"
        options={STAFF_COUNTS.map((value) => ({
          value,
          label: t(`staff.${STAFF_KEYS[value]}`),
        }))}
      />
      <Choice
        defaultValue={values.role}
        error={error("role")}
        label={t("fields.role")}
        name="role"
        onValueChange={setRole}
        options={ROLES.map((value) => ({ value, label: t(`roles.${value}`) }))}
      />
      {role === "other" ? (
        <FormField
          defaultValue={values.roleOther}
          error={error("roleOther")}
          label={t("fields.roleOther")}
          maxLength={100}
          name="roleOther"
          required
        />
      ) : null}
      <Button className="self-start" disabled={pending} type="submit">
        {t("signUp.submit")}
      </Button>
    </form>
  );
};
