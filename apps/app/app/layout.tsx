import "./styles.css";
import { DesignSystemProvider } from "@repo/design-system";
import { ThemeToggle } from "@repo/design-system/components/theme-toggle";
import { Wordmark } from "@repo/design-system/components/wordmark";
import { fonts } from "@repo/design-system/lib/fonts";
import { cn } from "@repo/design-system/lib/utils";
import Link from "next/link";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import type { ReactNode } from "react";
import { LanguageSwitch } from "@/components/language-switch";
import { PAGE_WIDTH } from "@/components/page";

interface RootLayoutProperties {
  readonly children: ReactNode;
}

const RootLayout = async ({ children }: RootLayoutProperties) => {
  const locale = await getLocale();
  // The public site's copy (`web`) stays out of the app's client bundle.
  const { web: _web, ...messages } = await getMessages();

  return (
    <html className={fonts} lang={locale} suppressHydrationWarning>
      <body>
        <NextIntlClientProvider messages={messages}>
          <DesignSystemProvider>
            <header className="brand-bar mb-6">
              <div
                className={cn(
                  PAGE_WIDTH,
                  "flex items-center justify-between gap-4 py-2"
                )}
              >
                <Link href="/">
                  <Wordmark size="sm" />
                </Link>
                <div className="flex items-center gap-1">
                  <LanguageSwitch />
                  <ThemeToggle />
                </div>
              </div>
            </header>
            {children}
          </DesignSystemProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
};

export default RootLayout;
