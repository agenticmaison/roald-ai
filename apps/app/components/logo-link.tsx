"use client";

import { Wordmark } from "@repo/design-system/components/wordmark";
import { type Locale, sitePaths } from "@repo/internationalization";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale } from "next-intl";

// The pages a visitor can reach without signing in.
const SIGNED_OUT = [
  "/sign-in",
  "/forgot-password",
  "/reset-password",
  "/invite",
];

// Before signing in the wordmark leads back to the public site, in the same
// language. After that it leads to the app's home.
export const LogoLink = ({ siteUrl }: { readonly siteUrl: string }) => {
  const locale = useLocale() as Locale;
  const href = SIGNED_OUT.includes(usePathname())
    ? new URL(sitePaths[locale], siteUrl).href
    : "/";

  return (
    <Link className="inline-flex min-h-11 items-center" href={href}>
      <Wordmark className="text-3xl sm:text-4xl" />
    </Link>
  );
};
