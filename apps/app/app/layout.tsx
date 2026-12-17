import "./styles.css";
import { DesignSystemProvider } from "@repo/design-system";
import { Wordmark } from "@repo/design-system/components/wordmark";
import { fonts } from "@repo/design-system/lib/fonts";
import Link from "next/link";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { LanguageSwitch } from "@/components/language-switch";

interface RootLayoutProperties {
  readonly children: ReactNode;
}

const RootLayout = async ({ children }: RootLayoutProperties) => {
  const locale = await getLocale();

  return (
    <html className={fonts} lang={locale} suppressHydrationWarning>
      <body>
        <NextIntlClientProvider>
          <DesignSystemProvider>
            <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-6 py-4">
              <Link href="/">
                <Wordmark size="sm" />
              </Link>
              <LanguageSwitch />
            </header>
            {children}
          </DesignSystemProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
};

export default RootLayout;
