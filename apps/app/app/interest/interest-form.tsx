"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { cn } from "@repo/design-system/lib/utils";
import type { CallDetails } from "@repo/interview/joining";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { saveCallDetails } from "@/app/actions/joining";
import { FORM, TEXT_LINK } from "@/components/auth-shell";
import { FormField, FormMessage } from "@/components/form-field";
import { useFormAction } from "@/lib/use-form-action";

export const InterestForm = ({
  details,
}: {
  readonly details: CallDetails;
}) => {
  const t = useTranslations("app.joining.interest");
  const errors = useTranslations("auth.errors");
  const [state, onSubmit, pending] = useFormAction(saveCallDetails, {
    status: "idle",
  });
  const field = (name: keyof CallDetails) => {
    const key = state.errors?.[name];
    return {
      defaultValue: details[name] ?? undefined,
      error: key ? errors(key) : undefined,
      label: t(name),
      name,
    };
  };

  return (
    <form className={cn(FORM, "gap-3.5")} noValidate onSubmit={onSubmit}>
      <div className="flex flex-col gap-1 border-border border-t pt-4 lg:gap-2 lg:border-0 lg:pt-0">
        <h2 className="font-semibold text-lg tracking-tight lg:text-xl">
          {t("heading")}
        </h2>
        <p className="text-muted-foreground">{t("optional")}</p>
      </div>
      <FormField {...field("name")} autoComplete="name" />
      <FormField {...field("phone")} autoComplete="tel" type="tel" />
      <FormField {...field("website")} autoComplete="url" inputMode="url" />
      <Button
        className="mt-1.5 lg:mt-2.5"
        disabled={pending}
        size="lg"
        type="submit"
      >
        {t("save")}
      </Button>
      {state.status === "done" && !pending ? (
        <FormMessage>{t("saved")}</FormMessage>
      ) : null}
      <p className="lg:text-[1.1875rem]">
        {t("gotCode")}{" "}
        <Link className={TEXT_LINK} href="/code">
          {t("enter")}
        </Link>
      </p>
    </form>
  );
};
