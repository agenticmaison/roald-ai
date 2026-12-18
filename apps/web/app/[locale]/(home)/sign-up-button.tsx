"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useLocale, useTranslations } from "next-intl";
import type { MouseEvent } from "react";

const CLICKED_KEY = "roald-sign-up-clicked";
const MIDDLE_BUTTON = 1;

// True once per browser, so the count can tell people from clicks.
const isFirstClick = (): boolean => {
  try {
    if (localStorage.getItem(CLICKED_KEY)) {
      return false;
    }
    localStorage.setItem(CLICKED_KEY, "1");
    return true;
  } catch {
    // Storage is blocked: count the click, not a person.
    return false;
  }
};

/**
 * One button for signing up and logging in. Counts the click in the
 * background (/api/clicks, shown on /ops), then the link works as usual.
 */
export const SignUpButton = ({ href }: { readonly href: string }) => {
  const t = useTranslations("web.nav");
  const locale = useLocale();

  const count = () => {
    navigator.sendBeacon(
      "/api/clicks",
      JSON.stringify({ first: isFirstClick(), locale })
    );
  };

  return (
    <Button
      asChild
      className="h-11 px-4 max-[359px]:px-2 max-[359px]:text-sm sm:px-5"
    >
      <a
        href={href}
        onAuxClick={(event: MouseEvent) => {
          if (event.button === MIDDLE_BUTTON) {
            count();
          }
        }}
        onClick={count}
      >
        {t("signUp")}
      </a>
    </Button>
  );
};
