"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@repo/design-system/components/ui/dropdown-menu";
import { type Locale, locales } from "@repo/internationalization";
import { useLocale, useTranslations } from "next-intl";

export const LANGUAGE_NAME = { en: "enName", "zh-Hant": "zhHantName" } as const;

// Shows the language the page is in. Opens a menu with both. Always in the
// navbar's dark colours, also while the menu is outside it in the page.
export const LanguageMenu = ({
  onSelect,
}: {
  readonly onSelect: (locale: Locale) => void;
}) => {
  const t = useTranslations("common.language");
  const current = useLocale() as Locale;
  const name = t(LANGUAGE_NAME[current]);

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        aria-label={`${t("label")}: ${name}`}
        className="group inline-flex min-h-11 items-center gap-2.5"
      >
        {name}
        <svg
          aria-hidden="true"
          className="transition-transform duration-200 group-data-[state=open]:rotate-180"
          height="8"
          viewBox="0 0 12 8"
          width="12"
        >
          <path
            d="M1 1.2 6 6.2 11 1.2"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        alignOffset={-20}
        className="on-dark w-54 bg-popover"
        sideOffset={12}
      >
        <DropdownMenuRadioGroup
          onValueChange={(value) => onSelect(value as Locale)}
          value={current}
        >
          {locales.map((locale) => (
            <DropdownMenuRadioItem
              className="h-14 cursor-pointer border-border not-first:border-t pr-5 pl-6.5 data-[state=checked]:font-bold data-[state=checked]:shadow-[inset_6px_0_0_var(--input)] [&>span]:hidden"
              key={locale}
              lang={locale}
              value={locale}
            >
              {t(LANGUAGE_NAME[locale])}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
