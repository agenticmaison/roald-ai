import { ThemeToggle } from "@repo/design-system/components/theme-toggle";
import { Wordmark } from "@repo/design-system/components/wordmark";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { LanguageSwitch } from "./language-switch";
import { SignUpButton } from "./sign-up-button";

const links = [
  { href: "#steps", key: "steps" },
  { href: "#contact", key: "contact" },
] as const;

// The orange bar, always in reach: who this is, where to go on the page,
// language, light or dark, and the one way in. Phones drop the page links.
export const Navbar = ({ signUpUrl }: { readonly signUpUrl: string }) => {
  const t = useTranslations("web.nav");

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
                  <a
                    className="inline-flex min-h-11 items-center font-medium underline-offset-4 hover:underline"
                    href={link.href}
                  >
                    {t(link.key)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="flex items-center sm:gap-2">
          <LanguageSwitch />
          <ThemeToggle />
          <SignUpButton href={signUpUrl} />
        </div>
      </div>
    </header>
  );
};
