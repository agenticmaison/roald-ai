"use client";

import { LanguageMenu } from "@repo/design-system/components/language-menu";
import { Button } from "@repo/design-system/components/ui/button";
import { Wordmark } from "@repo/design-system/components/wordmark";
import { useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";

const links = [
  { href: "/#steps", key: "steps" },
  { href: "/#contact", key: "contact" },
] as const;

// The orange bar, always in reach: who this is, where to go on the page, the
// language, and Sign in. Phones drop the page links. The bar in apps/app has
// the same height, width and wordmark, so moving between the two is seamless.
export const Navbar = ({ signInUrl }: { readonly signInUrl: string }) => {
  const t = useTranslations("web.nav");
  const router = useRouter();
  const pathname = usePathname();

  return (
    <header className="brand-bar sticky top-0 z-40">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-1 px-5 py-2 sm:px-8">
        <div className="flex items-center gap-8">
          <Link className="inline-flex min-h-11 items-center" href="/">
            <Wordmark className="text-3xl sm:text-4xl" />
          </Link>
          <nav aria-label={t("label")} className="hidden md:block">
            <ul className="flex items-center gap-6">
              {links.map((link) => (
                <li key={link.key}>
                  <Link
                    className="inline-flex min-h-11 items-center font-medium underline-offset-4 hover:underline"
                    href={link.href}
                  >
                    {t(link.key)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          <LanguageMenu
            onSelect={(locale) => router.replace(pathname, { locale })}
          />
          <Button asChild className="h-11 px-4 sm:px-5">
            <a href={signInUrl}>{t("signIn")}</a>
          </Button>
        </div>
      </div>
    </header>
  );
};
