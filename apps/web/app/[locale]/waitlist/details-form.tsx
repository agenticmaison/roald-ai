"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { Input } from "@repo/design-system/components/ui/input";
import { Label } from "@repo/design-system/components/ui/label";
import { useTranslations } from "next-intl";
import { type ComponentProps, useActionState, useId } from "react";
import type { DetailsState } from "@/lib/waitlist";
import { saveDetails } from "../(home)/actions";

const notSaved: DetailsState = { status: "idle" };

export const DetailsForm = ({
  waitlistId,
}: {
  readonly waitlistId: string;
}) => {
  const t = useTranslations("web.waitlist");
  const [state, action, pending] = useActionState(saveDetails, notSaved);

  if (state.status === "saved") {
    return (
      <p aria-live="polite" className="max-w-xl text-lg">
        {t("savedBody")}
      </p>
    );
  }

  return (
    <form action={action} className="flex max-w-xl flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold text-lg">{t("detailsTitle")}</h2>
        <p className="text-muted-foreground text-sm">{t("detailsBody")}</p>
      </div>
      <input name="waitlistId" type="hidden" value={waitlistId} />
      <Field
        autoComplete="name"
        defaultValue={state.values?.name}
        label={t("name")}
        maxLength={200}
        name="name"
      />
      <Field
        autoComplete="tel"
        defaultValue={state.values?.phone}
        label={t("phone")}
        maxLength={50}
        name="phone"
        type="tel"
      />
      <Field
        autoComplete="url"
        defaultValue={state.values?.website}
        inputMode="url"
        label={t("website")}
        maxLength={2048}
        name="website"
        placeholder={t("websiteHint")}
      />
      <Button className="self-start" disabled={pending} type="submit">
        {pending ? t("saving") : t("save")}
      </Button>
      <p aria-live="polite" className="font-medium text-accent">
        {state.status === "error" ? t("error") : null}
      </p>
    </form>
  );
};

const Field = ({
  label,
  ...properties
}: ComponentProps<typeof Input> & { readonly label: string }) => {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...properties} />
    </div>
  );
};
