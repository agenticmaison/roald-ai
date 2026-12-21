"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { THEME_STORAGE_KEY } from "@repo/design-system/lib/theme";
import { MoonIcon, SunIcon } from "lucide-react";
import { useTranslations } from "next-intl";

export const ThemeToggle = () => {
  const t = useTranslations("common");
  const label = t("themeToggle");

  const toggle = () => {
    const nextDark = document.documentElement.classList.toggle("dark");
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextDark ? "dark" : "light");
    } catch {
      // Ignore storage failures in restricted contexts.
    }
  };

  return (
    <Button
      aria-label={label}
      onClick={toggle}
      size="icon"
      title={label}
      type="button"
      variant="ghost"
    >
      <MoonIcon aria-hidden="true" className="dark:hidden" />
      <SunIcon aria-hidden="true" className="hidden dark:block" />
    </Button>
  );
};
