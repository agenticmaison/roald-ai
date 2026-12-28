"use client";

import { LANGUAGE_NAME } from "@repo/design-system/components/language-menu";
import { MoonIcon, SunIcon } from "@repo/design-system/components/theme-toggle";
import { setTheme } from "@repo/design-system/lib/theme";
import { type Locale, locales } from "@repo/internationalization";
import { useLocale, useTranslations } from "next-intl";
import { type KeyboardEvent, type ReactNode, useRef, useState } from "react";
import { signOut } from "@/app/actions/auth";

// Two choices side by side. The one in use is filled.
const Choice = ({
  children,
  current,
  lang,
  onSelect,
}: {
  readonly children: ReactNode;
  readonly current: boolean;
  readonly lang?: string;
  readonly onSelect: () => void;
}) => (
  <button
    aria-pressed={current}
    className="flex h-13.5 items-center justify-center gap-2.5 border-border not-first:border-l aria-pressed:bg-foreground aria-pressed:font-bold aria-pressed:text-background"
    lang={lang}
    onClick={onSelect}
    type="button"
  >
    {children}
  </button>
);

const Choices = ({
  children,
  label,
}: {
  readonly children: ReactNode;
  readonly label: string;
}) => (
  <fieldset className="mb-5.5">
    <legend className="mb-2.5 text-muted-foreground">{label}</legend>
    <div className="grid grid-cols-2 border border-border">{children}</div>
  </fieldset>
);

const Sheet = ({
  onChangeLocale,
  signedOut,
}: {
  readonly onChangeLocale?: (locale: Locale) => void;
  readonly signedOut: boolean;
}) => {
  const t = useTranslations();
  const locale = useLocale();
  // Only drawn after a tap, so the page's mode can be read here.
  const [dark, setDark] = useState(() =>
    document.documentElement.classList.contains("dark")
  );
  const pick = (theme: "light" | "dark") => {
    setTheme(theme);
    setDark(theme === "dark");
  };

  return (
    <div
      className="absolute inset-x-0 top-full border-border border-b bg-background px-5 pt-5.5 pb-3.5"
      id="phone-menu"
    >
      {onChangeLocale ? (
        <Choices label={t("common.language.label")}>
          {locales.map((option) => (
            <Choice
              current={option === locale}
              key={option}
              lang={option}
              onSelect={() => onChangeLocale(option)}
            >
              {t(`common.language.${LANGUAGE_NAME[option]}`)}
            </Choice>
          ))}
        </Choices>
      ) : null}
      <Choices label={t("common.theme.label")}>
        <Choice current={!dark} onSelect={() => pick("light")}>
          <SunIcon />
          {t("common.theme.light")}
        </Choice>
        <Choice current={dark} onSelect={() => pick("dark")}>
          <MoonIcon />
          {t("common.theme.dark")}
        </Choice>
      </Choices>
      {signedOut ? null : (
        <form action={signOut}>
          <button
            className="flex h-14 w-full items-center border-border border-t"
            type="submit"
          >
            {t("app.home.signOut")}
          </button>
        </form>
      )}
    </div>
  );
};

export const PhoneMenu = (properties: {
  readonly onChangeLocale?: (locale: Locale) => void;
  readonly signedOut: boolean;
}) => {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const closeOnEscape = (event: KeyboardEvent) => {
    if (open && event.key === "Escape") {
      setOpen(false);
      button.current?.focus();
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only listens for Escape from the controls inside it
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: same
    <div className="lg:hidden" onKeyDown={closeOnEscape}>
      <button
        aria-controls="phone-menu"
        aria-expanded={open}
        aria-label={t("menu")}
        className="group -mr-2.5 grid size-11 place-items-center"
        onClick={() => setOpen(!open)}
        ref={button}
        type="button"
      >
        <svg
          aria-hidden="true"
          className="[&>path]:origin-center [&>path]:transition-transform [&>path]:duration-250 [&>path]:[transform-box:fill-box]"
          height="18"
          viewBox="0 0 24 18"
          width="24"
        >
          <path
            className="group-aria-expanded:translate-y-[7px] group-aria-expanded:rotate-45"
            d="M1 2H23"
            stroke="currentColor"
            strokeWidth="2.2"
          />
          <path
            className="group-aria-expanded:scale-x-0"
            d="M1 9H23"
            stroke="currentColor"
            strokeWidth="2.2"
          />
          <path
            className="group-aria-expanded:-translate-y-[7px] group-aria-expanded:-rotate-45"
            d="M1 16H23"
            stroke="currentColor"
            strokeWidth="2.2"
          />
        </svg>
      </button>
      {open ? <Sheet {...properties} /> : null}
    </div>
  );
};
