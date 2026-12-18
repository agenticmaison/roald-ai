import "./styles.css";
import { DesignSystemProvider } from "@repo/design-system";
import { fonts } from "@repo/design-system/lib/fonts";
import { cn } from "@repo/design-system/lib/utils";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import type { ReactNode } from "react";
import { LanguageSwitch } from "@/components/language-switch";
import { LogoLink } from "@/components/logo-link";
import { PAGE_WIDTH } from "@/components/page";
import { env } from "@/env";

interface RootLayoutProperties {
  readonly children: ReactNode;
}

const RootLayout = async ({ children }: RootLayoutProperties) => {
  const locale = await getLocale();
  // The public site's copy (`web`) stays out of the app's client bundle.
  const { web: _web, ...messages } = await getMessages();

  return (
    <html className={fonts} lang={locale}>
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
                <LogoLink siteUrl={env.NEXT_PUBLIC_WEB_URL} />
                <LanguageSwitch />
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
