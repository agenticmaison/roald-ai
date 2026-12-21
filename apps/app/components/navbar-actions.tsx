"use client";

import { ThemeToggle } from "@repo/design-system/components/theme-toggle";
import { Button } from "@repo/design-system/components/ui/button";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { signOut } from "@/app/actions/auth";

const SIGNED_OUT_PATHS = [
  "/sign-in",
  "/forgot-password",
  "/reset-password",
  "/invite",
];

const matches = (pathname: string, paths: readonly string[]) =>
  paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));

export const NavbarActions = () => {
  const pathname = usePathname();
  const t = useTranslations("app.home");

  if (matches(pathname, SIGNED_OUT_PATHS)) {
    return null;
  }

  const hideSignOut = matches(pathname, ["/dev/design"]);

  return (
    <div className="flex items-center gap-1">
      <ThemeToggle />
      {hideSignOut ? null : (
        <form action={signOut}>
          <Button className="px-3 text-sm" type="submit" variant="ghost">
            {t("signOut")}
          </Button>
        </form>
      )}
    </div>
  );
};
