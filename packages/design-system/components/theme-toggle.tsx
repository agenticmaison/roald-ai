"use client";

import { setTheme } from "@repo/design-system/lib/theme";
import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

export const SunIcon = (properties: ComponentProps<"svg">) => (
  <svg
    aria-hidden="true"
    height="24"
    viewBox="-12 -12 24 24"
    width="24"
    {...properties}
  >
    <circle fill="none" r="4.6" stroke="currentColor" strokeWidth="2" />
    <path
      d="M7.6 0L10.8 0M5.37 5.37L7.64 7.64M0 7.6L0 10.8M-5.37 5.37L-7.64 7.64M-7.6 0L-10.8 0M-5.37 -5.37L-7.64 -7.64M0 -7.6L0 -10.8M5.37 -5.37L7.64 -7.64"
      stroke="currentColor"
      strokeWidth="2"
    />
  </svg>
);

export const MoonIcon = (properties: ComponentProps<"svg">) => (
  <svg
    aria-hidden="true"
    height="24"
    viewBox="-12 -12 24 24"
    width="24"
    {...properties}
  >
    <path
      d="M8.9 3.2A9.4 9.4 0 1 1 -3.2 -8.9A7.6 7.6 0 0 0 8.9 3.2Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    />
  </svg>
);

// Shows the mode the page is in and names the one it switches to. Both are in
// the HTML and CSS picks one, because the server can't know the mode.
export const ThemeToggle = () => {
  const t = useTranslations("common.theme");

  return (
    <button
      className="inline-flex size-11 items-center justify-center"
      onClick={() =>
        setTheme(
          document.documentElement.classList.contains("dark") ? "light" : "dark"
        )
      }
      type="button"
    >
      <span className="dark:hidden">
        <MoonIcon />
        <span className="sr-only">{t("toDark")}</span>
      </span>
      <span className="hidden dark:inline">
        <SunIcon />
        <span className="sr-only">{t("toLight")}</span>
      </span>
    </button>
  );
};
