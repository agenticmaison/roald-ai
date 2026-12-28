"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useTranslations } from "next-intl";
import { askForCall, enterCode } from "@/app/actions/joining";
import { FORM } from "@/components/auth-shell";
import { FormField } from "@/components/form-field";
import { useFormAction } from "@/lib/use-form-action";

export const CodeForm = () => {
  const t = useTranslations("app.joining.code");
  const [state, onSubmit, pending] = useFormAction(enterCode, {
    status: "idle",
  });
  const problem = state.errors?.code;

  return (
    <>
      <form className={FORM} noValidate onSubmit={onSubmit}>
        <FormField
          autoCapitalize="characters"
          autoComplete="off"
          className="h-17 font-semibold text-[1.625rem] lg:text-[1.875rem]"
          error={problem ? t(problem) : undefined}
          label={t("label")}
          name="code"
          required
          spellCheck={false}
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
      <form
        action={askForCall}
        className="mt-9 flex flex-col gap-4 border-border border-t pt-6 lg:mt-12 lg:gap-5 lg:pt-8.5"
      >
        <p className="text-balance lg:text-[1.25rem]">{t("noCode")}</p>
        <Button size="lg" type="submit" variant="outline">
          {t("without")}
        </Button>
      </form>
    </>
  );
};
