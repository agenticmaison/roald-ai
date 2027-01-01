"use client";

import { cn } from "@repo/design-system/lib/utils";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";

/**
 * Takes an email address to "Create your account" in apps/app, which fills it
 * in. It goes after the #, so it never reaches a server's logs.
 */
export const SignUpForm = ({
  action,
  className,
  locale,
  place,
}: {
  readonly action: string;
  readonly className?: string;
  readonly locale: string;
  /** Which part of the page it is in, for the model. */
  readonly place: "end" | "hero";
}) => {
  const t = useTranslations("web.signUp");
  const id = useId();
  const [isWrong, setIsWrong] = useState(false);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = event.currentTarget.querySelector("input[type=email]");
    if (!(input instanceof HTMLInputElement)) {
      return;
    }
    const email = input.value.trim();
    if (!(email && input.validity.valid)) {
      setIsWrong(true);
      input.focus();
      return;
    }
    const query = new URLSearchParams({ locale });
    const fragment = new URLSearchParams({ email });
    window.location.assign(`${action}?${query}#${fragment}`);
  };

  return (
    <form
      action={action}
      className={cn(
        "mt-5.5 wide:mt-8.5 huge:max-w-[620px] medium:max-w-[470px] wide:max-w-[540px]",
        className
      )}
      data-house={`${place}-form`}
      noValidate
      onSubmit={onSubmit}
    >
      {/* Without JavaScript the form still leads to the right page. */}
      <input name="locale" type="hidden" value={locale} />
      <div className="flex h-15 huge:h-19 wide:h-17 border-2 border-input bg-background focus-within:outline-3 focus-within:outline-ring focus-within:outline-offset-3">
        <label className="sr-only" htmlFor={`${id}-email`}>
          {t("email")}
        </label>
        <input
          aria-describedby={`${id}-note`}
          aria-invalid={isWrong || undefined}
          autoComplete="email"
          className="min-w-0 flex-1 bg-transparent px-4 wide:px-5.5 huge:text-[1.5rem] text-[1.125rem] wide:text-[1.3125rem] outline-none placeholder:text-muted-foreground"
          id={`${id}-email`}
          inputMode="email"
          onInput={() => setIsWrong(false)}
          placeholder={t("email")}
          type="email"
        />
        <button
          className="whitespace-nowrap bg-primary medium:px-6 px-5 wide:px-8.5 font-bold huge:text-[1.5rem] text-[1.125rem] text-primary-foreground wide:text-[1.3125rem] tracking-[-0.01em] hover:bg-[color-mix(in_srgb,var(--primary)_86%,#fff)] focus-visible:outline-background focus-visible:-outline-offset-7"
          type="submit"
        >
          {t("submit")}
        </button>
      </div>
      <p
        aria-live="polite"
        className={cn(
          "mt-2.5 wide:mt-3.5 huge:text-[1.25rem]/[1.4] text-[1rem]/[1.4] wide:text-[1.0625rem]/[1.4] zh:leading-[1.6]",
          isWrong ? "text-destructive" : "text-muted-foreground"
        )}
        data-house={`${place}-note`}
        id={`${id}-note`}
      >
        {isWrong ? t("error") : t("note")}
      </p>
    </form>
  );
};
