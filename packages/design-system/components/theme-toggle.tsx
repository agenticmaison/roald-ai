"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { MoonIcon, SunIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";

// Switches between light and dark: a moon in light, a sun in dark. CSS picks
// the icon, so the server's HTML is right whatever theme the visitor has.
export const ThemeToggle = () => {
  const t = useTranslations("common");
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <Button
      aria-label={t("themeToggle")}
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      size="icon"
      title={t("themeToggle")}
      type="button"
      variant="ghost"
    >
      <MoonIcon aria-hidden="true" className="dark:hidden" />
      <SunIcon aria-hidden="true" className="hidden dark:block" />
    </Button>
  );
};
