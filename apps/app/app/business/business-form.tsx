"use client";

import { ROLES, STAFF_COUNTS } from "@repo/auth/schema";
import { Button } from "@repo/design-system/components/ui/button";
import { Checkbox } from "@repo/design-system/components/ui/checkbox";
import { cn } from "@repo/design-system/lib/utils";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { saveBusiness } from "@/app/actions/joining";
import { FORM } from "@/components/auth-shell";
import { FormField, SelectField } from "@/components/form-field";
import { useFormAction } from "@/lib/use-form-action";

/** So that we can give them deadlines in their own time. */
const writeTimeZone = (input: HTMLInputElement | null) => {
  if (input) {
    input.value = Intl.DateTimeFormat().resolvedOptions().timeZone;
  }
};

export const BusinessForm = () => {
  const t = useTranslations("app.joining.business");
  const errors = useTranslations("auth.errors");
  const [noWebsite, setNoWebsite] = useState(false);
  const [state, onSubmit, pending] = useFormAction(saveBusiness, {
    status: "idle",
  });
  const error = (field: string) => {
    const key = state.errors?.[field];
    if (key === "taken") {
      return t("taken");
    }
    return key ? errors(key) : undefined;
  };

  return (
    <form className={cn(FORM, "gap-3.5")} noValidate onSubmit={onSubmit}>
      <input name="timeZone" ref={writeTimeZone} type="hidden" />
      <FormField
        autoComplete="organization"
        error={error("businessName")}
        label={t("name")}
        name="businessName"
        required
      />
      <div className="-mb-2 flex flex-col gap-1 lg:-mb-3.5">
        {noWebsite ? (
          <FormField
            error={error("description")}
            key="description"
            label={t("description")}
            maxLength={500}
            name="description"
            placeholder={t("descriptionPlaceholder")}
            required
          />
        ) : (
          <FormField
            autoCapitalize="none"
            autoComplete="url"
            error={error("website")}
            inputMode="url"
            key="website"
            label={t("website")}
            name="website"
            placeholder={t("websitePlaceholder")}
            required
          />
        )}
        <label
          className="flex min-h-11 cursor-pointer items-center gap-3 self-start"
          htmlFor="no-website"
        >
          <Checkbox
            checked={noWebsite}
            id="no-website"
            name="noWebsite"
            onCheckedChange={(checked) => setNoWebsite(checked === true)}
          />
          {t("noWebsite")}
        </label>
      </div>
      <SelectField
        error={error("role")}
        label={t("role")}
        name="role"
        options={ROLES.map((role) => [role, t(`roles.${role}`)])}
        placeholder={t("chooseRole")}
      />
      <SelectField
        error={error("staffCount")}
        label={t("staffCount")}
        name="staffCount"
        options={STAFF_COUNTS.map((size) => [size, t(`sizes.${size}`)])}
        placeholder={t("chooseSize")}
      />
      <Button
        className="mt-1.5 lg:mt-2.5"
        disabled={pending}
        size="lg"
        type="submit"
      >
        {t("submit")}
      </Button>
    </form>
  );
};
