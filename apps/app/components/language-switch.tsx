"use client";

import { LanguageMenu } from "@repo/design-system/components/language-menu";
import { startTransition } from "react";
import { setLocale } from "@/app/actions/locale";

// On every page (rendered by the root layout).
export const LanguageSwitch = () => (
  <LanguageMenu
    onSelect={(locale) => startTransition(() => setLocale(locale))}
  />
);
