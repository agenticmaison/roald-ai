"use client";

import type { Locale } from "@repo/internationalization";
import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

const options = [
  { locale: "en", short: "en", name: "enName" },
  { locale: "zh-Hant", short: "zhHant", name: "zhHantName" },
] as const satisfies readonly {
  locale: Locale;
  short: string;
  name: string;
}[];

// EN / 繁. Keeps the visitor on the same page in the other language. Phones
// show only the language to switch to.
export const LanguageSwitch = () => {
  const t = useTranslations("web.language");
  const current = useLocale();
  const pathname = usePathname();

  return (
    <nav aria-label={t("label")}>
      <ul className="flex items-center">
        {options.map((option, index) => (
          <li
            className={
              current === option.locale
                ? "hidden items-center sm:flex"
                : "flex items-center"
            }
            key={option.locale}
          >
            {index > 0 && (
              <span
                aria-hidden="true"
                className="hidden px-1 text-muted-foreground sm:inline"
              >
                /
              </span>
            )}
            <Link
              aria-current={current === option.locale ? "true" : undefined}
              aria-label={t(option.name)}
              className="label-caps inline-flex size-11 items-center justify-center text-muted-foreground underline-offset-4 hover:text-foreground hover:underline aria-[current=true]:text-foreground aria-[current=true]:underline"
              href={pathname}
              hrefLang={option.locale}
              lang={option.locale}
              locale={option.locale}
            >
              {t(option.short)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
};
