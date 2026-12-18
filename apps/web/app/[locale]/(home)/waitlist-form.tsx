"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { Input } from "@repo/design-system/components/ui/input";
import { Label } from "@repo/design-system/components/ui/label";
import { useLocale, useTranslations } from "next-intl";
import {
  type ComponentProps,
  useActionState,
  useEffect,
  useId,
  useRef,
} from "react";
import type { DetailsState, JoinState } from "@/lib/waitlist";
import { joinWaitlist, saveDetails } from "./actions";

const notJoined: JoinState = { status: "idle", email: "" };
const notSaved: DetailsState = { status: "idle" };

// The hero's one action: an email field and "Join waitlist". After joining,
// the same spot asks for a few optional details.
export const WaitlistForm = () => {
  const t = useTranslations("web.waitlist");
  const locale = useLocale();
  const [state, action, pending] = useActionState(joinWaitlist, notJoined);
  const inputId = useId();
  const messageId = useId();
  const privacyId = useId();

  if (state.status === "joined") {
    return <Joined email={state.email} />;
  }

  const problem =
    state.status === "invalid" || state.status === "error"
      ? t(state.status)
      : null;

  return (
    <form action={action} className="flex max-w-xl flex-col gap-3">
      <input name="locale" type="hidden" value={locale} />
      <Label className="sr-only" htmlFor={inputId}>
        {t("label")}
      </Label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          aria-describedby={problem ? `${messageId} ${privacyId}` : privacyId}
          aria-invalid={state.status === "invalid" ? true : undefined}
          autoComplete="email"
          className="h-12 sm:flex-1"
          defaultValue={state.email}
          id={inputId}
          inputMode="email"
          maxLength={254}
          name="email"
          placeholder={t("placeholder")}
          required
          spellCheck={false}
          type="email"
        />
        <Button disabled={pending} type="submit">
          {pending ? t("pending") : t("submit")}
        </Button>
      </div>
      <p aria-live="polite" className="font-medium text-accent" id={messageId}>
        {problem}
      </p>
      <p className="text-muted-foreground text-sm" id={privacyId}>
        {t("privacy")}
      </p>
    </form>
  );
};

const Joined = ({ email }: { readonly email: string }) => {
  const t = useTranslations("web.waitlist");
  const [state, action, pending] = useActionState(saveDetails, notSaved);
  const thanks = useRef<HTMLOutputElement>(null);
  const saved = state.status === "saved";

  // Runs when the thank-you appears, and again when it changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `saved` is the trigger.
  useEffect(() => {
    thanks.current?.focus();
  }, [saved]);

  return (
    <div className="flex max-w-xl flex-col gap-8">
      <output
        className="flex flex-col gap-2 border-foreground border-l-2 py-1 pl-5"
        ref={thanks}
        tabIndex={-1}
      >
        <p className="font-semibold text-xl">{t("joinedTitle")}</p>
        <p>{t(saved ? "savedBody" : "joinedBody")}</p>
      </output>
      {saved ? null : (
        <form action={action} className="flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            <h2 className="font-semibold text-lg">{t("detailsTitle")}</h2>
            <p className="text-muted-foreground text-sm">{t("detailsBody")}</p>
          </div>
          <input name="email" type="hidden" value={email} />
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
      )}
    </div>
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
