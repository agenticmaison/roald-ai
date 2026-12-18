"use client";

import { Button } from "@repo/design-system/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@repo/design-system/components/ui/dropdown-menu";
import { type Locale, locales } from "@repo/internationalization";
import { ChevronDownIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

const KEYS = {
  en: { short: "en", name: "enName" },
  "zh-Hant": { short: "zhHant", name: "zhHantName" },
} as const;

// Shows only the language the page is in. Opens a menu with both.
export const LanguageMenu = ({
  onSelect,
}: {
  readonly onSelect: (locale: Locale) => void;
}) => {
  const t = useTranslations("common.language");
  const current = useLocale() as Locale;

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label={`${t("label")}: ${t(KEYS[current].name)}`}
          className="label-caps gap-1 px-3"
          type="button"
          variant="ghost"
        >
          {t(KEYS[current].short)}
          <ChevronDownIcon aria-hidden="true" className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          onValueChange={(value) => onSelect(value as Locale)}
          value={current}
        >
          {locales.map((locale) => (
            <DropdownMenuRadioItem key={locale} lang={locale} value={locale}>
              {t(KEYS[locale].name)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
