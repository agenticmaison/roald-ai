"use client";

import { AmSeal } from "@repo/design-system/components/am-seal";
import {
  LANGUAGE_NAME,
  LanguageMenu,
} from "@repo/design-system/components/language-menu";
import { type Locale, locales, sitePaths } from "@repo/internationalization";
import { useLocale, useTranslations } from "next-intl";
import { type KeyboardEvent, useRef, useState } from "react";

// A whole new page, because the words inside the model are drawn once.
const changeLocale = (locale: Locale) =>
  window.location.assign(sitePaths[locale]);

const PHONE_LINK =
  "flex h-14 items-center border-border border-b px-(--gutter) text-[1.25rem] last:border-b-0";

// On a phone everything but the seal goes behind the menu button.
const PhoneMenu = ({ signInUrl }: { readonly signInUrl: string }) => {
  const t = useTranslations();
  const current = useLocale();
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
        aria-label={t("common.menu")}
        className="-mr-2.5 grid size-11 place-items-center"
        onClick={() => setOpen(!open)}
        ref={button}
        type="button"
      >
        <svg aria-hidden="true" height="18" viewBox="0 0 24 18" width="24">
          <path
            d={open ? "M3 1 21 17M21 1 3 17" : "M1 2H23M1 9H23M1 16H23"}
            stroke="currentColor"
            strokeWidth="2.2"
          />
        </svg>
      </button>
      {open ? (
        <div
          className="absolute inset-x-0 top-full border-border border-b bg-background"
          id="phone-menu"
        >
          {locales
            .filter((locale) => locale !== current)
            .map((locale) => (
              <a
                className={PHONE_LINK}
                href={sitePaths[locale]}
                key={locale}
                lang={locale}
              >
                {t(`common.language.${LANGUAGE_NAME[locale]}`)}
              </a>
            ))}
          <a className={PHONE_LINK} href={signInUrl}>
            {t("web.nav.signIn")}
          </a>
        </div>
      ) : null}
    </div>
  );
};

/** The same bar as in apps/app, so moving between the two is seamless. */
export const Navbar = ({ signInUrl }: { readonly signInUrl: string }) => {
  const t = useTranslations();

  return (
    <header
      className="fixed inset-x-0 top-0 z-30 h-(--navbar-height) border-border border-b bg-background"
      data-house="navbar"
    >
      <div className="flex h-full items-center justify-between px-(--gutter)">
        <a
          aria-label={t("web.nav.top")}
          className="[&>svg]:size-11 lg:[&>svg]:size-13"
          href="#top"
        >
          <AmSeal />
        </a>
        <div className="hidden items-center gap-16 lg:flex">
          <LanguageMenu onSelect={changeLocale} />
          <a
            className="inline-flex min-h-11 items-center decoration-2 underline-offset-6 hover:underline"
            href={signInUrl}
          >
            {t("web.nav.signIn")}
          </a>
        </div>
        <PhoneMenu signInUrl={signInUrl} />
      </div>
    </header>
  );
};
