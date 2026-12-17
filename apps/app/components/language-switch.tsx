import { Button } from "@repo/design-system/components/ui/button";
import { getLocale, getTranslations } from "next-intl/server";
import { setLocale } from "@/app/actions/locale";

const OPTIONS = [
  { locale: "en", key: "en" },
  { locale: "zh-Hant", key: "zhHant" },
] as const;

// EN / 繁, on every page (rendered by the root layout).
export const LanguageSwitch = async () => {
  const current = await getLocale();
  const t = await getTranslations("common.language");

  return (
    <form action={setLocale} aria-label={t("label")} className="flex">
      {OPTIONS.map(({ locale, key }) => (
        <Button
          aria-pressed={current === locale}
          className="aria-pressed:underline aria-pressed:decoration-2 aria-pressed:underline-offset-4"
          key={locale}
          lang={locale}
          name="locale"
          size="icon"
          type="submit"
          value={locale}
          variant="ghost"
        >
          {t(key)}
        </Button>
      ))}
    </form>
  );
};
