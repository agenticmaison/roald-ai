"use client";

import { AmSeal } from "@repo/design-system/components/am-seal";
import { LanguageMenu } from "@repo/design-system/components/language-menu";
import { ThemeToggle } from "@repo/design-system/components/theme-toggle";
import { cn } from "@repo/design-system/lib/utils";
import { type Locale, sitePaths } from "@repo/internationalization";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { startTransition } from "react";
import { signOut } from "@/app/actions/auth";
import { setLocale } from "@/app/actions/locale";
import { PAGE_WIDTH } from "@/components/page";
import { PhoneMenu } from "@/components/phone-menu";
import { Steps, stepOf } from "@/components/steps";

const changeLocale = (locale: Locale) =>
  startTransition(() => setLocale(locale));

const isUnder = (pathname: string, paths: readonly string[]) =>
  paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));

// The pages a visitor can reach without signing in.
const SIGNED_OUT = [
  "/sign-in",
  "/create-account",
  "/forgot-password",
  "/reset-password",
  "/invite",
  "/dev",
];

// The operator screens are English only.
const ENGLISH_ONLY = ["/ops", "/dev"];

// On every page, black in both modes. On a phone everything but the seal goes
// behind the menu button.
export const Navbar = ({ siteUrl }: { readonly siteUrl: string }) => {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const signedOut = isUnder(pathname, SIGNED_OUT);
  const step = stepOf(pathname);
  const onChangeLocale = isUnder(pathname, ENGLISH_ONLY)
    ? undefined
    : changeLocale;

  return (
    <header className="on-dark sticky top-0 z-30 h-(--navbar-height) shrink-0 border-border border-b print:hidden">
      <div
        className={cn(
          PAGE_WIDTH,
          "flex h-17 items-center justify-between lg:h-full"
        )}
      >
        {/* Before signing in the seal leads back to the public site, in the
            same language. After that it leads to the app's home. */}
        <Link
          aria-label={t("common.brand")}
          className="[&>svg]:size-11 lg:[&>svg]:size-13"
          href={signedOut ? new URL(sitePaths[locale], siteUrl).href : "/"}
        >
          <AmSeal />
        </Link>
        {step < 0 ? null : <Steps current={step} />}
        <div className="hidden items-center gap-6 lg:ml-auto lg:flex">
          {onChangeLocale ? <LanguageMenu onSelect={onChangeLocale} /> : null}
          <ThemeToggle />
          {signedOut ? null : (
            <form action={signOut}>
              <button
                className="min-h-11 decoration-2 underline-offset-6 hover:underline"
                type="submit"
              >
                {t("app.home.signOut")}
              </button>
            </form>
          )}
        </div>
        <PhoneMenu
          key={pathname}
          onChangeLocale={onChangeLocale}
          signedOut={signedOut}
        />
      </div>
    </header>
  );
};
