"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { signOut } from "@/app/actions/auth";

const HIDDEN_PATHS = [
  "/sign-in",
  "/forgot-password",
  "/reset-password",
  "/invite",
  "/dev/design",
];

export const NavbarSignOut = () => {
  const pathname = usePathname();
  const t = useTranslations("app.home");

  if (
    HIDDEN_PATHS.some(
      (path) => pathname === path || pathname.startsWith(`${path}/`)
    )
  ) {
    return null;
  }

  return (
    <form action={signOut}>
      <Button className="px-3 text-sm" type="submit" variant="ghost">
        {t("signOut")}
      </Button>
    </form>
  );
};
